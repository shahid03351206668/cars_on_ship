import { useEffect, useMemo, useState } from "react"
import CarImage from "@/components/ui/CarImage"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useMoney, useOfferMoney } from "@/lib/useMoney"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import {
  ChevronDown,
  ChevronUp,
  Calendar,
  Clock,
  MessageCircle,
  AlertTriangle,
  X,
  Check,
} from "lucide-react"
import {
  useSellerOfferAds,
  useOffersForAd,
  acceptOffer,
  rejectOffer,
  markAdSold,
  type SellerOfferAd,
  type AdOffer,
} from "../../api/useoffer"
import { getOrCreateChatRoomForOffer } from "../../api/useChat"
import { BASE_URL } from "../../api/vehicles"
import { formatInUserTimezone, SYSTEM_TIMEZONE } from "../../lib/timezone"

// ─── Tabs ───────────────────────────────────────────────────────
// "Disable" was in the original mockup but there's no such field on the
// Ad doctype yet — scoped out until one exists (see conversation).
type TabType = "all" | "active" | "sold"

const TABS: { label: string; value: TabType }[] = [
  { label: "All", value: "all" },
  { label: "Active Offers", value: "active" },
  { label: "Sold", value: "sold" },
]

// Shared column template so the header bar and every ad row line up.
// Proportional (fr) rather than one column eating 100% of the leftover
// space — matches the Figma reference, where every column grows a bit as
// the table widens, with Make/Model just getting a larger share (2fr)
// since it's the only genuinely variable-length text. Photo and the
// chevron stay fixed px since they're icon-sized regardless of width.
const GRID_COLS = "grid-cols-[90px_2fr_1fr_1.2fr_1fr_1.2fr_1.2fr_1.2fr_36px]"

// ─── Formatting helpers ────────────────────────────────────────

function toAbsoluteImage(path: string | null | undefined): string | null {
  if (!path) return null
  return path.startsWith("http") ? path : `${BASE_URL}${path}`
}

// offer.creation comes back as a naive "YYYY-MM-DD HH:mm:ss" string in the
// site's system timezone (Europe/London) — not UTC, not the viewer's own
// zone. Parsing it directly with `new Date(iso)` makes the browser assume
// it's already in ITS OWN local zone, which is wrong for anyone outside
// the UK. formatInUserTimezone (lib/timezone.ts) resolves the true instant
// first, then formats it in the time zone of the seller's device (same as
// the chat pages) — same fix as
// api/notifications.ts's formatNotificationTime.
function formatDate(iso: string, timeZone: string) {
  return formatInUserTimezone(iso, timeZone, { day: "numeric", month: "numeric", year: "numeric" })
}

function formatTime(iso: string, timeZone: string) {
  return formatInUserTimezone(iso, timeZone, { hour: "numeric", minute: "2-digit", hour12: true })
    .replace(" ", "")
    .toLowerCase()
}

function avatarFallback(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2)
}

// ─── Buyer avatar (image, falling back to initials) ────────────
// function BuyerAvatar({ src, name }: { src: string | null; name: string }) {
//   const [imgError, setImgError] = useState(false)
//   const url = toAbsoluteImage(src)

//   if (url && !imgError) {
//     return (
//       <img
//         src={url}
//         alt={name}
//         className="flex-shrink-0 object-cover w-9 h-9 rounded-full"
//         onError={() => setImgError(true)}
//       />
//     )
//   }
//   return (
//     <div className="flex items-center justify-center flex-shrink-0 text-xs font-semibold text-gray-600 bg-gray-200 rounded-full w-9 h-9">
//       {avatarFallback(name || "?")}
//     </div>
//   )
// }
function BuyerAvatar({
  src,
  name,
  className = "w-9 h-9 rounded-full",
}: {
  src: string | null
  name: string
  className?: string
}) {
  const [imgError, setImgError] = useState(false)
  const url = toAbsoluteImage(src)

  if (url && !imgError) {
    return (
      <img
        src={url}
        alt={name}
        className={`flex-shrink-0 object-cover ${className}`}
        onError={() => setImgError(true)}
      />
    )
  }

  return (
    <div
      className={`flex items-center justify-center flex-shrink-0 text-xs font-semibold text-gray-600 bg-[#E8E8E8] ${className}`}
    >
      {avatarFallback(name || "?")}
    </div>
  )
}

// ─── Ad status badge (Active / Completed) ──────────────────────
function AdStatusBadge({ sold }: { sold: number }) {
  if (sold === 1) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F9EC] text-[#1AA251] text-xs font-medium w-fit">
        <span className="w-1.5 h-1.5 rounded-full bg-[#1AA251]" />
        Completed
      </span>
    )
  }
  return (
    // <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E7F9F6] text-[#00B3A0] text-xs font-medium w-fit">
    //   <span className="w-1.5 h-1.5 rounded-full bg-[#00B3A0]" />
    //   Active
    // </span>
    <span className="inline-flex w-[80px] h-[25px] items-center justify-center gap-1.5 rounded-[23px] bg-[#00C8B3]/10 text-[#00B3A0] text-xs font-medium">
      <span className="w-1.5 h-1.5 rounded-full bg-[#00B3A0]" />
      Active
    </span>
  )
}

// ─── Mark-as-sold confirmation dialog ───────────────────────────
// Same shape/behaviour as CancelOfferDialog in BuyerMyOffer.tsx — a
// styled replacement for window.confirm().
function MarkSoldDialog({
  open,
  adLabel,
  isSaving,
  onConfirm,
  onClose,
}: {
  open: boolean
  adLabel: string
  isSaving: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[400px] bg-white rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute z-10 flex items-center justify-center w-8 h-8 text-gray-400 rounded-full top-3 right-3 hover:bg-gray-100 hover:text-gray-600 transition-colors"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center gap-4 px-6 pt-8 pb-6 text-center">
          <div className="flex items-center justify-center w-12 h-12 rounded-full bg-green-50">
            <AlertTriangle className="w-6 h-6 text-green-600" />
          </div>

          <div>
            <h3 className="text-base font-semibold text-gray-900">Mark this ad as sold?</h3>
            <p className="mt-1.5 text-sm text-gray-500">
              <span className="font-medium text-gray-700">{adLabel}</span> will be marked as{" "}
              <span className="font-medium text-gray-700">Completed</span>. This action cannot be
              undone.
            </p>
          </div>

          <div className="flex w-full gap-3 mt-2">
            <button
              onClick={onClose}
              disabled={isSaving}
              className="flex-1 h-10 text-sm font-medium text-gray-700 transition-colors bg-gray-100 rounded-xl hover:bg-gray-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              disabled={isSaving}
              className="flex-1 h-10 text-sm font-semibold text-white transition-colors bg-[#212123] rounded-xl hover:bg-black disabled:opacity-60"
            >
              {isSaving ? "Saving…" : "Yes, mark as sold"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Offer action cell: Message / Reject / Offer Accept ────────
function OfferActions({
  offer,
  adSold,
  onMessage,
  onReject,
  onAccept,
  isMessaging,
  isRejecting,
  isAccepting,
}: {
  offer: AdOffer
  adSold: boolean
  onMessage: () => void
  onReject: () => void
  onAccept: () => void
  isMessaging: boolean
  isRejecting: boolean
  isAccepting: boolean
}) {
  // Once the ad itself is sold, offers on it are moot — Reject/Offer
  // Accept get disabled even if an individual offer's own status is
  // still technically Active/On Hold.
  const isActionable = !adSold && (offer.status === "Active" || offer.status === "On Hold")
  const isRejected = offer.status === "Rejected"
  const isAccepted = offer.status === "Accepted"

  // return (
  //   <div className="flex flex-wrap items-center gap-2">
  //     <button
  //       onClick={onMessage}
  //       disabled={isMessaging}
  //       className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-full hover:bg-gray-50 transition-colors disabled:opacity-50 whitespace-nowrap"
  //     >
  //       <MessageCircle className="w-3.5 h-3.5" />
  //       {isMessaging ? "Opening…" : "Message"}
  //     </button>

  //     {isRejected ? (
  //       <span
  //         className="px-4 py-2 text-xs font-semibold text-white rounded-full whitespace-nowrap"
  //         style={{ backgroundColor: "#FF383C" }}
  //       >
  //         Rejected
  //       </span>
  //     ) : (
  //       <button
  //         onClick={onReject}
  //         disabled={!isActionable || isRejecting}
  //         className="px-4 py-2 text-xs font-medium bg-white border rounded-full transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
  //         style={{ borderColor: "#FF383C", color: "#FF383C" }}
  //       >
  //         {isRejecting ? "Rejecting…" : "Reject"}
  //       </button>
  //     )}

  //     {isAccepted ? (
  //       <span
  //         className="px-4 py-2 text-xs font-semibold text-white rounded-full whitespace-nowrap"
  //         style={{ backgroundColor: "#34C759" }}
  //       >
  //         Accepted
  //       </span>
  //     ) : (
  //       <button
  //         onClick={onAccept}
  //         disabled={!isActionable || isAccepting}
  //         className="px-4 py-2 text-xs font-medium bg-white border rounded-full transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
  //         style={{ borderColor: "#34C759", color: "#34C759" }}
  //       >
  //         {isAccepting ? "Accepting…" : "Offer Accept"}
  //       </button>
  //     )}
  //   </div>
  return (
  <div className="flex items-center gap-2">
    {/* Message */}
    <button
      onClick={onMessage}
      disabled={isMessaging}
      className="inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      style={{
        width: "101.52px",
        height: "29.33px",
        padding: 0,
        backgroundColor: "#FFFFFF",
        border: "1px solid #E8E8E8",
        borderRadius: "9.02px",
        fontFamily: "Fira Sans, sans-serif",
        fontSize: "12px",
        fontWeight: 500,
        lineHeight: "100%",
        color: "#333333",
      }}
    >
      <MessageCircle
        className="w-3.5 h-3.5"
        strokeWidth={2}
      />
      {isMessaging ? "Opening…" : "Message"}
    </button>

    {/* Reject */}
    {isRejected ? (
      <span
        className="inline-flex items-center justify-center shrink-0"
        style={{
          width: "85.73px",
          height: "29.33px",
          // backgroundColor: "#FF383C",
          border: "1px solid #FF383C",
          borderRadius: "9.02px",
          fontFamily: "Fira Sans, sans-serif",
          fontSize: "12px",
          fontWeight: 500,
          lineHeight: "100%",
          color: "#FF383C",
        }}
      >
        Rejected
      </span>
    ) : (
      <button
        onClick={onReject}
        disabled={!isActionable || isRejecting}
        className="inline-flex items-center justify-center shrink-0 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          width: "85.73px",
          height: "29.33px",
          padding: 0,
          backgroundColor: "#FF383C",
          border: "1px solid #FF383C",
          borderRadius: "9.02px",
          fontFamily: "Fira Sans, sans-serif",
          fontSize: "12px",
          fontWeight: 500,
          lineHeight: "100%",
          color: "#FFFFFF",
        }}
      >
        {isRejecting ? "Rejecting…" : "Reject"}
      </button>
    )}

    {/* Offer Accept */}
    {isAccepted ? (
      <span
        className="inline-flex items-center justify-center shrink-0"
        style={{
          width: "103.77px",
          height: "29.33px",
          backgroundColor: "#E8E8E8",
          border: "1px solid #E8E8E8",
          // backgroundColor: "#34C759",
          // border: "1px solid #34C759",
          borderRadius: "9.02px",
          fontFamily: "Fira Sans, sans-serif",
          fontSize: "12px",
          fontWeight: 500,
          lineHeight: "100%",
          color: "#656565",
        }}
      >
        Accepted
      </span>
    ) : (
      <button
        onClick={onAccept}
        disabled={!isActionable || isAccepting}
        className="inline-flex items-center justify-center shrink-0 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          width: "103.77px",
          height: "29.33px",
          padding: 0,
          backgroundColor: "#FFFFFF",
          border: "1px solid #34C759",
          borderRadius: "9.02px",
          fontFamily: "Fira Sans, sans-serif",
          fontSize: "12px",
          fontWeight: 500,
          lineHeight: "100%",
          color: "#34C759",
        }}
      >
        {isAccepting ? "Accepting…" : "Offer Accept"}
      </button>
      )}
    </div>
  
  )
}

// ─── Expandable offers sub-table for one Ad ─────────────────────
function OffersSubTable({ adName, adSold }: { adName: string; adSold: number }) {
  const offerMoney = useOfferMoney()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: offers = [], isLoading } = useOffersForAd(adName)
  const [messagingId, setMessagingId] = useState<string | null>(null)
  // Show offer date/time in the time zone of the device the seller is using, same as the chat timestamps.
  const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || SYSTEM_TIMEZONE

  // Priority = rank by creation time ascending — the offer placed first
  // gets 01. Rows are displayed newest first.
  const { sortedOffers, priorityByOffer } = useMemo(() => {
    const ranked = [...offers].sort(
      (a, b) => new Date(a.creation).getTime() - new Date(b.creation).getTime()
    )
    const map = new Map<string, number>()
    ranked.forEach((o, i) => map.set(o.name, i + 1))
    // Newest offer on top (the priority numbers still count from the first offer made).
    return { sortedOffers: [...ranked].reverse(), priorityByOffer: map }
  }, [offers])

  const acceptMutation = useMutation({
    mutationFn: acceptOffer,
    onSuccess: () => {
      toast.success("Offer accepted")
      queryClient.invalidateQueries({ queryKey: ["offersForAd", adName] })
    },
    onError: (e: any) => toast.error(e?.message || "Failed to accept offer"),
  })

  const rejectMutation = useMutation({
    mutationFn: rejectOffer,
    onSuccess: () => {
      toast.success("Offer rejected")
      queryClient.invalidateQueries({ queryKey: ["offersForAd", adName] })
    },
    onError: (e: any) => toast.error(e?.message || "Failed to reject offer"),
  })

  const handleMessage = async (offerId: string) => {
    setMessagingId(offerId)
    try {
      const roomId = await getOrCreateChatRoomForOffer(offerId)
      navigate(`/seller/messages?room=${roomId}`)
    } catch (err: any) {
      toast.error(err?.message || "Could not open chat")
    } finally {
      setMessagingId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="w-6 h-6 border-2 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (offers.length === 0) {
    return <div className="py-8 text-sm text-center text-gray-400">No offers yet.</div>
  }

  return (
    <div className="p-6 bg-white">    
      <div className="w-full overflow-x-auto rounded-[12px] bg-white border border-[#E8E8E8]">
        <table className="w-full text-left border-collapse min-w-[800px]">
          <thead>
            <tr className="bg-[#ECEEF0] h-[48px] border-b border-[#E8E8E8]">
              <th className="px-6 py-3 text-xs font-semibold text-[#212123]">Buyer</th>
              <th className="px-6 py-3 text-xs font-semibold text-[#212123]">Offer Price</th>
              <th className="px-6 py-3 text-xs font-semibold text-[#212123]">Priority</th>
              <th className="px-6 py-3 text-xs font-semibold text-[#212123]">Date and Time</th>
              <th className="px-6 py-3 text-xs font-semibold text-[#212123]">Phone</th>
              <th className="px-6 py-3 text-xs font-semibold text-[#212123]">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E8E8]">
            {sortedOffers.map((offer) => (
              <tr key={offer.name} className="h-[68px] hover:bg-gray-50/50 transition-colors">
                <td className="px-6 py-3">
                  <div className="flex items-center gap-3">
                    <BuyerAvatar
                      src={offer.buyerAvatar}
                      name={offer.buyerName}
                      className="w-10 h-10 rounded-full object-cover flex-shrink-0"
                    />
                    <span className="text-sm font-medium text-[#212123] truncate max-w-[180px]">
                      {offer.buyerName}
                    </span>
                  </div>
                </td>

                <td className="px-6 py-3">
                  <span className="text-sm font-semibold text-[#FC7844]">
                    {offerMoney(offer) ?? "—"}
                  </span>
                </td>

                <td className="px-6 py-3">
                  <span className="text-sm text-[#212123]">
                    {String(priorityByOffer.get(offer.name) ?? 0).padStart(2, "0")}
                  </span>
                </td>

                <td className="px-6 py-3">
                  <div className="flex items-center gap-3 text-xs text-[#212123] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-gray-400" />
                      {formatDate(offer.creation, userTimeZone)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-gray-400" />
                      {formatTime(offer.creation, userTimeZone)}
                    </span>
                  </div>
                </td>

                <td className="px-6 py-3">
                  <span className="text-sm text-[#212123] whitespace-nowrap">
                    {offer.buyerPhone || "—"}
                  </span>
                </td>

                <td className="px-6 py-3">
                  <OfferActions
                    offer={offer}
                    adSold={adSold === 1}
                    onMessage={() => handleMessage(offer.name)}
                    onReject={() => rejectMutation.mutate(offer.name)}
                    onAccept={() => acceptMutation.mutate(offer.name)}
                    isMessaging={messagingId === offer.name}
                    isRejecting={rejectMutation.isPending && rejectMutation.variables === offer.name}
                    isAccepting={acceptMutation.isPending && acceptMutation.variables === offer.name}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}



// ─── One Ad row (collapsed header + expandable offers) ──────────
function AdRow({
  ad,
  expanded,
  onToggle,
  onMarkSold,
}: {
  ad: SellerOfferAd
  expanded: boolean
  onToggle: () => void
  onMarkSold: () => void
}) {
  const isSold = ad.sold === 1
  const navigate = useNavigate()
  const money = useMoney()
  // The date of the newest offer, in the time zone of the device the seller is using.
  const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || SYSTEM_TIMEZONE
  const formatPrice = (price: number | null | undefined) =>
    price != null ? money(price, ad.currency || "PKR") ?? "—" : "—"

  return (
    // <div className="overflow-hidden bg-white shadow-sm rounded-2xl">
    //   <div
    //     className={`grid ${GRID_COLS} items-center gap-4 px-4 py-4 cursor-pointer min-w-[900px]`}
    //     onClick={onToggle}
    //   >
    // <div
    // className={`w-[1302px] min-w-[1302px] overflow-hidden bg-white rounded-[14px] ${
    //       expanded ? "min-h-[461px]" : ""
    //     }`}
    //   >
    <div id={`offer-ad-${ad.name}`} className="w-full min-w-[1302px] overflow-hidden bg-white rounded-[14px]">
        <div
          className={`grid ${GRID_COLS} items-center gap-4 h-[84px] px-5 cursor-pointer ${
            expanded ? "border-b border-[#E8E8E8]" : ""
          }`}
          onClick={onToggle}
        >

        {/* Clicking the photo opens the ad itself (not the offers row). */}
        <div
          role="link"
          tabIndex={0}
          title="Open this ad"
          onClick={(e) => { e.stopPropagation(); navigate(`/seller/car/${ad.name}`) }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); navigate(`/seller/car/${ad.name}`) } }}
          className="w-[79px] h-[50px] rounded-lg overflow-hidden bg-gray-100 flex-shrink-0 cursor-pointer"
        >
          <CarImage
            src={ad.image ? toAbsoluteImage(ad.image) : null}
            alt={`${ad.make} ${ad.model}`}
            className="object-cover w-full h-full"
            iconClassName="h-7 w-10"
          />
        </div>

        {/* <span className="text-sm text-black truncate">
          {ad.make} {ad.model}
        </span>
        <span className="text-sm text-black">{ad.year}</span>
        <span className="text-sm font-semibold text-[#FC7844]">{formatPrice(ad.price)}</span>
        <span className="text-sm text-black">{ad.offer_count}</span> */}

        <span className="truncate font-['Fira_Sans'] text-[14px] leading-[14px] font-normal text-[#212123]">
          {ad.make} {ad.model}
        </span>

        <span className="font-['Fira_Sans'] text-[14px] leading-[14px] font-normal text-[#212123]">
          {ad.year}
        </span>

        <span className="font-['Fira_Sans'] text-[14px] leading-[14px] font-medium text-[#FC7844]">
          {formatPrice(ad.price)}
        </span>

        <span className="font-['Fira_Sans'] text-[14px] leading-[14px] font-medium text-[#212123]">
          {ad.offer_count}
        </span>

        <span className="whitespace-nowrap font-['Fira_Sans'] text-[14px] leading-[14px] font-normal text-[#212123]">
          {ad.last_offer ? formatDate(ad.last_offer, userTimeZone) : "—"}
        </span>

        <AdStatusBadge sold={ad.sold} />

        <div onClick={(e) => e.stopPropagation()}>
          {isSold ? (
            // <span
            //   className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-full whitespace-nowrap w-fit"
            //   style={{ backgroundColor: "#34C759" }}
            // >
            //   <Check className="w-3.5 h-3.5" />
            //   Sold
            // </span>
            <span
              className="inline-flex w-[112px] h-[33px] items-center justify-center gap-1.5 rounded-[8px] bg-[#34C759] font-['Fira_Sans'] text-[12px] leading-[12px] font-medium text-center text-white whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Sold
            </span>
          ) : (
            <button
              onClick={onMarkSold}
              className="w-[112px] h-[33px] inline-flex items-center justify-center rounded-[8px] bg-[#212123] font-['Fira_Sans'] text-[12px] leading-[12px] font-medium text-center text-white transition-colors hover:bg-black whitespace-nowrap"
            >
              Mark as Sold
            </button>
          )}
        </div>

        <button
          type="button"
          className="flex items-center justify-center text-gray-400"
          aria-label={expanded ? "Collapse offers" : "Expand offers"}
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && <OffersSubTable adName={ad.name} adSold={ad.sold} />}
    </div>
  )
}

// ─── Shared column header bar ────────────────────────────────────
// function TableHeader() {
//   return (
//     <div
//       className={`grid ${GRID_COLS} items-center gap-4 px-4 py-3 bg-white rounded-xl text-xs font-medium text-gray-500 min-w-[900px]`}
//     >
//       <span>Photo</span>
//       <span>Make and Model</span>
//       <span>Year</span>
//       <span>Price</span>
//       <span>Offers</span>
//       <span>Status</span>
//       <span>Action</span>
//       <span />
//     </div>
//   )
// }
function TableHeader() {
  return (
    <div
      className={`grid ${GRID_COLS} items-center gap-4 w-full min-w-[1302px] h-[55px] px-4 bg-white border border-[#D8D8D8] rounded-[10px] font-['Fira_Sans'] text-[16px] leading-[19px] font-medium text-[#212123]`}
    >
      <span>Photo</span>
      <span>Make and Model</span>
      <span>Year</span>
      <span>Price</span>
      <span>Offers</span>
      <span>Date</span>
      <span>Status</span>
      <span>Action</span>
      <span />
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────
export default function Offers() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabType>("all")
  // /seller/offers?ad=<name> (from an offer card in chat) opens that car's offers.
  const [searchParams] = useSearchParams()
  const targetAd = searchParams.get("ad")
  const [expandedAd, setExpandedAd] = useState<string | null>(targetAd)
  const [pendingSoldAd, setPendingSoldAd] = useState<SellerOfferAd | null>(null)

  const { data: ads = [], isLoading, error } = useSellerOfferAds()

  useEffect(() => {
    if (!targetAd || isLoading) return
    document.getElementById(`offer-ad-${targetAd}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [targetAd, isLoading, ads.length])

  // Ads with the newest offer first.
  const newestFirst = useMemo(
    () => [...ads].sort((a, b) => (b.last_offer ?? "").localeCompare(a.last_offer ?? "")),
    [ads]
  )

  const filteredAds = useMemo(() => {
    switch (activeTab) {
      case "active":
        return newestFirst.filter((a) => a.sold !== 1)
      case "sold":
        return newestFirst.filter((a) => a.sold === 1)
      default:
        return newestFirst
    }
  }, [newestFirst, activeTab])

  const soldMutation = useMutation({
    mutationFn: markAdSold,
    onSuccess: () => {
      toast.success("Ad marked as sold")
      queryClient.invalidateQueries({ queryKey: ["sellerOfferAds"] })
      setPendingSoldAd(null)
    },
    onError: (e: any) => toast.error(e?.message || "Failed to mark ad as sold"),
  })

  return (
    <div className="max-w-none mx-auto space-y-4">
      <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            // className={`shrink-0 whitespace-nowrap px-6 py-3 text-sm font-medium rounded-[10px] transition-colors ${
            //   activeTab === tab.value
            //     ? "bg-[#FC7844] text-white"
            //     : "bg-white text-black border border-gray-200"
            // }`}
            className={`shrink-0 h-[47px] flex items-center justify-center whitespace-nowrap text-sm font-medium rounded-[10px] transition-colors ${
              tab.value === "all"
                ? "w-[100px]"
                : tab.value === "active"
                  ? "w-[150px]"
                  : "w-[105px]"
            } ${
              activeTab === tab.value
                ? "bg-[#FC7844] text-white"
                : "bg-white text-black border border-gray-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
          <div className="w-6 h-6 border-2 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading offers…</span>
        </div>
      ) : error ? (
        <div className="flex items-center justify-center py-16 text-sm text-red-500">
          Failed to load offers. Please try again.
        </div>
      ) : filteredAds.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-sm text-gray-400">
          {activeTab === "all"
            ? "You don't have any offers yet."
            : activeTab === "sold"
              ? "No sold ads with offers yet."
              : "No active ads with offers."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="space-y-3">
            <TableHeader />
            {filteredAds.map((ad) => (
              <AdRow
                key={ad.name}
                ad={ad}
                expanded={expandedAd === ad.name}
                onToggle={() => setExpandedAd((cur) => (cur === ad.name ? null : ad.name))}
                onMarkSold={() => setPendingSoldAd(ad)}
              />
            ))}
          </div>
        </div>
      )}

      <MarkSoldDialog
        open={pendingSoldAd !== null}
        adLabel={pendingSoldAd ? `${pendingSoldAd.make} ${pendingSoldAd.model}` : ""}
        isSaving={soldMutation.isPending}
        onConfirm={() => pendingSoldAd && soldMutation.mutate(pendingSoldAd.name)}
        onClose={() => setPendingSoldAd(null)}
      />
    </div>
  )
}
