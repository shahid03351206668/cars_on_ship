import { useState, useMemo } from "react"
import CarImage from "@/components/ui/CarImage"
import { useNavigate } from "react-router-dom"
import { useMoney, useOfferMoney } from "@/lib/useMoney"
// import { Clock } from "lucide-react"
import { AlertTriangle, X } from "lucide-react"
import DataTable, { type ColumnDef } from "../../components/ui/Datatable"
import { useOffersByStatus } from "../../api/useoffer"
import type { OfferWithAd } from "../../api/useoffer"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { cancelOffer } from "../../hooks/useVehicles"
import toast from "react-hot-toast"
import { getOrCreateChatRoom } from "../../api/useChat"

type TabType = "all" | "active" | "cancelled" | "expired" | "accepted"

const getStatusBadge = (status: string) => {
  switch (status) {
    case "active":
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-green-100 text-green-700 text-xs font-medium">
          <div className="w-2 h-2 rounded-full bg-green-500" />
          Active
        </span>
      )
    case "cancelled":
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-xs font-medium">
          <div className="w-2 h-2 rounded-full bg-gray-400" />
          Cancelled
        </span>
      )
    case "expired":
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-red-100 text-red-700 text-xs font-medium">
          <div className="w-2 h-2 rounded-full bg-red-500" />
          Expired
        </span>
      )
    case "accepted":
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-medium">
          <div className="w-2 h-2 rounded-full bg-blue-500" />
          Accepted
        </span>
      )
    case "rejected":
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-red-100 text-red-700 text-xs font-medium">
          <div className="w-2 h-2 rounded-full bg-red-500" />
          Rejected
        </span>
      )
    case "on hold":
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-medium">
          <div className="w-2 h-2 rounded-full bg-amber-500" />
          On Hold
        </span>
      )
    default:
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-xs font-medium">
          Unknown
        </span>
      )
  }
}

// ─── Cancel Confirmation Dialog ──────────────────────────────────
// Replaces the browser's native window.confirm() — which can't be
// styled, feels jarring, and looks out of place next to the rest of the
// app's design. This renders inline (no portal needed since the page
// itself doesn't scroll the whole viewport away) and is fully keyboard-
// and click-outside dismissible, same UX guarantees window.confirm gave
// for free.
function CancelOfferDialog({
  open,
  offerLabel,
  isCancelling,
  onConfirm,
  onClose,
}: {
  open: boolean
  offerLabel: string
  isCancelling: boolean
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
          <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-50">
            <AlertTriangle className="w-6 h-6 text-red-500" />
          </div>

          <div>
            <h3 className="text-base font-semibold text-gray-900">Cancel this offer?</h3>
            <p className="mt-1.5 text-sm text-gray-500">
              Your offer on <span className="font-medium text-gray-700">{offerLabel}</span> will
              be cancelled. This action cannot be undone.
            </p>
          </div>

          <div className="flex w-full gap-3 mt-2">
            <button
              onClick={onClose}
              disabled={isCancelling}
              className="flex-1 h-10 text-sm font-medium text-gray-700 transition-colors bg-gray-100 rounded-xl hover:bg-gray-200 disabled:opacity-50"
            >
              Keep offer
            </button>
            <button
              onClick={onConfirm}
              disabled={isCancelling}
              className="flex-1 h-10 text-sm font-semibold text-white transition-colors bg-red-500 rounded-xl hover:bg-red-600 disabled:opacity-60"
            >
              {isCancelling ? "Cancelling…" : "Yes, cancel"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function BuyerMyOffers() {
  const offerMoney = useOfferMoney()
  const money = useMoney()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<TabType>("all")
  const [openingChat, setOpeningChat] = useState<string | null>(null)
  const [pendingCancelOffer, setPendingCancelOffer] = useState<(OfferWithAd & { id: string }) | null>(null)
  const queryClient = useQueryClient()

  const { data: offers = [], isLoading, error } = useOffersByStatus(activeTab)

  const formattedOffers = useMemo(() => {
    return offers.map((offer) => ({
      ...offer,
      id: offer.name,
    })) as (OfferWithAd & { id: string })[]
  }, [offers])

  const { mutate: cancelOfferMutation, isPending: isCancelling } = useMutation({
    mutationFn: cancelOffer,
    onSuccess: () => {
      toast.success("Offer cancelled successfully")
      queryClient.invalidateQueries({ queryKey: ["myOffers"] })
      queryClient.invalidateQueries({ queryKey: ["myOffers", activeTab] })
      setPendingCancelOffer(null)
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to cancel offer")
    },
  })

  // Opens the custom dialog instead of window.confirm — the actual
  // cancel call now happens in handleConfirmCancel once the person taps
  // "Yes, cancel" inside CancelOfferDialog.
  const handleCancelOffer = (offer: OfferWithAd & { id: string }) => {
    setPendingCancelOffer(offer)
  }

  const handleConfirmCancel = () => {
    if (!pendingCancelOffer) return
    cancelOfferMutation(pendingCancelOffer.id)
  }

  // Navigate to messages page, creating/finding the chat room first
  const handleMessageSeller = async (offer: OfferWithAd & { id: string }) => {
    setOpeningChat(offer.id)
    try {
      // getOrCreateChatRoom returns the room_id (deterministic hash of ad + buyer)
      const roomId = await getOrCreateChatRoom(offer.ad, offer.importerName)
      navigate(
        `/buyer/messages?room=${roomId}&ad=${offer.ad}&seller=${encodeURIComponent(offer.importerName)}`
      )
    } catch (err: any) {
      toast.error(err?.message || "Could not open chat")
    } finally {
      setOpeningChat(null)
    }
  }

  const OFFER_COLUMNS: ColumnDef<OfferWithAd & { id: string }>[] = [
    {
      key: "image",
      label: "Photo",
      render: (row: OfferWithAd & { id: string }) => (
        <div className="flex items-center justify-center w-20 overflow-hidden rounded-lg h-14 bg-gray-200 border border-gray-100">
          <CarImage src={row.image} alt={`${row.make} ${row.model}`} className="object-cover w-full h-full" iconClassName="h-7 w-10" />
        </div>
      ),
    },
    {
      key: "make",
      label: "Make",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs text-black">{row.make}</span>
      ),
    },
    {
      key: "model",
      label: "Model",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs  text-black">{row.model}</span>
      ),
    },
    {
      key: "year",
      label: "Year",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs text-black">{row.year}</span>
      ),
    },
    {
      key: "chassisNo",
      label: "Chassis No",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs text-black uppercase tracking-tight">
          {row.chassisNo}
        </span>
      ),
    },
    {
      key: "importerName",
      label: "Importer Name",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs text-black">{row.importerName}</span>
      ),
    },
    {
      key: "eta",
      label: "ETA",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs text-black">{row.eta}</span>
      ),
    },
    {
      key: "amount",
      label: "Your Offer",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs font-bold text-[#FC7844]">
          {offerMoney(row) ?? "—"}
        </span>
      ),
    },
    {
      key: "price",
      label: "Listed Price",
      render: (row: OfferWithAd & { id: string }) => (
        <span className="text-xs font-semibold text-black">
          {money(row.price, row.ad_currency || "PKR") ?? "—"}
        </span>
      ),
    },
    {
      key: "dealStatus",
      label: "Status",
      render: (row: OfferWithAd & { id: string }) =>
        getStatusBadge(row.dealStatus),
    },
  ]

  // Action / Message Seller columns only make sense for offers you can
  // still act on. Once an offer is Cancelled, there's nothing left to
  // cancel and no reason to message the seller about it from this row —
  // so on the Cancelled tab, `actions` is left undefined entirely and
  // DataTable renders without those two columns at all.
  const tableActions =
    activeTab === "cancelled"
      ? undefined
      : [
          {
            key: "actions",
            label: "Action",
            actions: [
              {
                label: "Cancel",
                onClick: (offer: OfferWithAd & { id: string }) => handleCancelOffer(offer),
                className: "bg-[#FC7844] text-white hover:bg-[#E66A36]",
                // Only an Active offer can actually be cancelled — matters
                // now that "All Offers" (and "Accepted"/"Expired") can show
                // rows in other statuses in the same table.
                hidden: (offer: OfferWithAd & { id: string }) => offer.dealStatus !== "active",
              },
            ],
          },
          {
            key: "messageSeller",
            label: "Message Seller",
            actions: [
              {
                label: openingChat !== null ? "Opening..." : "Message",
                onClick: (offer: OfferWithAd & { id: string }) => handleMessageSeller(offer),
                className: "bg-[#00C8B3] text-white hover:bg-[#00B3A0]",
                // Ad.system_chat — per-ad toggle, not a profile setting.
                // Hides the Message button just for offers on ads where
                // the seller didn't enable chat.
                hidden: (offer: OfferWithAd & { id: string }) => offer.system_chat !== 1,
              },
            ],
          },
        ]

  return (
    <div className="flex h-full bg-gray-50">
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden bg-[#F4F4F4]">
        
        <div className="bg-[#F4F4F4]">
          <div className="max-w-none mx-auto py-2">
            {/* Tabs: text-[18px]/px-6 py-3 was fixed at every screen size,
                so three tabs side by side overflowed on a narrow phone.
                Scaled down at the base (mobile) size and stepped back up
                at sm+ (tablet/desktop, where the original sizing fit
                fine). overflow-x-auto + flex-nowrap is a safety net for
                anything even narrower than a typical phone, so the tabs
                scroll horizontally instead of wrapping/breaking layout. */}
            <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[
                { label: "All Offers", value: "all" as const, textColor: "text-[#212123]" },
                { label: "Active Offers", value: "active" as const, textColor: "text-[#00B3A0]" },
                { label: "Canceled", value: "cancelled" as const, textColor: "text-[#F1764F]" },
                { label: "Expired", value: "expired" as const, textColor: "text-[#ED3258]" },
                { label: "Accepted", value: "accepted" as const, textColor: "text-[#2563EB]" },
              ].map((tab) => (
                <button
                  key={tab.value}
                  onClick={() => setActiveTab(tab.value)}
                  className={`shrink-0 whitespace-nowrap px-3 py-2 sm:px-6 sm:py-3 rounded-[10px] font-medium text-sm sm:text-[18px] transition-all ${
                    activeTab === tab.value
                      ? "bg-[#00B3A0] text-white"
                      : `bg-white ${tab.textColor}`
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex-1 pb-6 overflow-y-auto">
          <div className="overflow-hidden bg-[#F4F4F4] shadow-sm rounded-xl min-h-[400px]">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3">
                <div className="w-8 h-8 border-4 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-gray-400">Loading your offers...</p>
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3">
                <p className="text-sm font-medium text-red-600">
                  Error loading offers
                </p>
                <p className="text-xs text-gray-400">{error.message}</p>
              </div>
            ) : formattedOffers.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 gap-4">
                <div className="text-[36px]">📋</div>
                <div className="text-center">
                  <p className="text-sm font-medium text-gray-600">
                    {activeTab === "all" ? "You don't have any offers yet" : `No ${activeTab} offers yet`}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    Browse cars and make an offer to get started
                  </p>
                </div>
                <button
                  onClick={() => navigate("/buyer")}
                  className="mt-2 px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 text-sm font-medium transition-colors"
                >
                  Browse Cars
                </button>
              </div>
            ) : (
              <DataTable
                columns={OFFER_COLUMNS}
                data={formattedOffers}
                defaultPageSize={10}
                onRowClick={(offer) => navigate(`/buyer/car/${offer.ad}`)}
                actions={tableActions}
              />
            )}
          </div>
        </div>
      </div>

      <CancelOfferDialog
        open={pendingCancelOffer !== null}
        offerLabel={
          pendingCancelOffer ? `${pendingCancelOffer.make} ${pendingCancelOffer.model}` : ""
        }
        isCancelling={isCancelling}
        onConfirm={handleConfirmCancel}
        onClose={() => setPendingCancelOffer(null)}
      />
    </div>
  )
}