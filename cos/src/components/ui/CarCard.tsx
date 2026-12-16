// components/ui/CarCard.tsx
import CarImage from "@/components/ui/CarImage"
import { useState, useEffect } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import { Heart, MapPin, Car, Eye, Pencil, MessageCircleMore, BadgeCheck } from "lucide-react"
import type { AdLifecycleInfo } from "@/api/adLifecycle"
import { formatCount } from "@/lib/formatCount"
import { useMoney } from "@/lib/useMoney"
import type { Ad } from "../../api/vehicles"
import { BASE_URL } from "../../api/vehicles"
import { getOrCreateChatRoom } from "@/api/useChat"
import { useAdDetail,useMakes } from "@/hooks/useVehicles"
import toast from "react-hot-toast"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel"

// Mirrors the same "cos-auth" read used in api/vehicles.ts
// (getFavoriteAdsCount / getRequestedCarsCount) for getting the logged-in user.
function getCurrentUser(): string | undefined {
  const raw = localStorage.getItem("cos-auth")
  const parsed = raw ? JSON.parse(raw) : null
  const rawUser = parsed?.state?.user
  return typeof rawUser === "string" ? rawUser : rawUser?.name
}

export function CarCard({
  car,
  isFavorite,
  onFavoriteToggle,
  isLoading,
  showMessageButton = true,
  showEditButton = false,
  editPath,
  cardLinkPath,
  lifecycle,
}: {
  car: Ad
  isFavorite: boolean
  onFavoriteToggle: (e: React.MouseEvent) => void
  isLoading: boolean
  showMessageButton?: boolean
  showEditButton?: boolean
  editPath?: string
  cardLinkPath?: string
  /** Seller's "Expired" view: expiry sticker, listed/expires lines and the renew button. */
  lifecycle?: AdLifecycleInfo & { onRenew?: () => void; compact?: boolean }
}) {
  const navigate = useNavigate()
  // Inside the Buyer / Seller dashboards the card has no grey outline.
  const inDashboard = /^\/(buyer|seller)(\/|$)/.test(useLocation().pathname)
  const money = useMoney()
  const [api, setApi] = useState<CarouselApi>()
  const [current, setCurrent] = useState(0)
  const [openingChat, setOpeningChat] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const { data: detail } = useAdDetail(car.name)
  const views = Number(car.views ?? detail?.views ?? 0)

  // ── Make logo lookup ──────────────────────────────────────
  const { data: makes = [] } = useMakes()
  const makeInfo = makes.find((m) => m.name === car.make)
  const logoUrl =
    makeInfo?.logo && !logoFailed
      ? makeInfo.logo.startsWith("http")
        ? makeInfo.logo
        : `${BASE_URL}${makeInfo.logo}`
      : null

  // Don't let a seller message themselves about their own listing.
  const currentUser = getCurrentUser()
  const isOwnAd = !!currentUser && car.user === currentUser

  useEffect(() => {
    if (!api) return
    api.on("select", () => setCurrent(api.selectedScrollSnap()))
  }, [api])

  const isSold = car.sold === 1
  // A sold car is locked for visitors, but its own seller can still open and
  // manage it.
  const lockedBySold = isSold && !showEditButton && !isOwnAd

  const attachments = detail?.attachments ?? []
  const exterior = attachments.filter((a) => a.image_type?.toLowerCase() === "exterior" && a.image).map((a) => a.image)
  const interior = attachments.filter((a) => a.image_type?.toLowerCase() === "interior" && a.image).map((a) => a.image)
  let fallbackImages: string[] = []
  if (Array.isArray(car.images)) fallbackImages = car.images
  else if (car.images) fallbackImages = String(car.images).split(",").map((url: string) => url.trim()).filter(Boolean)
  // Photos the seller ticked "Show on card" come first, then the rest
  // (exterior, then interior); the card shows 3 photos at most.
  const chosen = attachments.filter((a) => a.show_on_card && a.image).map((a) => a.image)
  const rest = exterior.length + interior.length > 0 ? [...exterior, ...interior] : fallbackImages
  const allImages = [...chosen, ...rest.filter((url) => !chosen.includes(url))]

  const displayImages = allImages.slice(0, 3)
  // "+N More" overlay on the 3rd image — commented out below so the third
  // image renders plain like the first two. Uncomment both this and the
  // overlay block in the CarouselItem map to bring it back.
  // const hasMoreImages = allImages.length > 3

  const handleCardClick = () => {
    if (!lockedBySold) navigate(cardLinkPath ?? `/buyer/car/${car.name}`)
  }

  const handleMessageClick = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!car.user || !car.name || openingChat) return
    setOpeningChat(true)
    try {
      const roomId = await getOrCreateChatRoom(car.name, car.user)
      navigate(
        `/buyer/messages?room=${roomId}&ad=${car.name}&seller=${encodeURIComponent(car.user)}`
      )
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "Could not open chat")
    } finally {
      setOpeningChat(false)
    }
  }

  return (
    <div
      className={`relative overflow-hidden transition-shadow duration-200 bg-white border ${inDashboard ? "border-transparent" : "border-[#D8D8D8]"} rounded-[18px] group ${
        lockedBySold ? "cursor-not-allowed" : "cursor-pointer hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
      }`}
    >
      {/* ── Faded content wrapper — opacity lives here, NOT on the outer
          card, so the "Sold Out" sticker below (a sibling, rendered after
          this div) stays fully opaque on top of it. ── */}
      <div className={lockedBySold ? "opacity-60" : ""}>
      {/* ── Image area — stopPropagation here so arrows never trigger card navigate ── */}
      <div className="p-[9px]">
      <div
        className="relative group/carousel overflow-hidden rounded-[14px] bg-[#E8E8E8]"
        onClick={(e) => e.stopPropagation()}
      >
        {displayImages.length > 0 ? (
          <Carousel setApi={setApi} opts={{ loop: true }} className="w-full">
            <CarouselContent>
              {displayImages.map((src, index) => (
                <CarouselItem key={index} className="relative">
                  {/* Clicking the image itself navigates */}
                  <CarImage
                    src={src}
                    alt={`${car.make} ${car.model}`}
                    onClick={handleCardClick}
                    iconClassName="h-16 w-16"
                    className={`object-cover w-full aspect-[1.36] ${!lockedBySold ? "cursor-pointer" : ""}`}
                  />
                  {/* {hasMoreImages && index === 2 && (
                    <div
                      onClick={handleCardClick}
                      className="absolute inset-0 z-10 flex flex-col items-center justify-center cursor-pointer bg-black/50 hover:bg-black/40 transition-colors"
                    >
                      <span className="text-white font-bold text-sm">+{allImages.length - 2} More</span>
                    </div>
                  )} */}
                </CarouselItem>
              ))}
            </CarouselContent>

            {displayImages.length > 1 && (
              <>
                <CarouselPrevious
                  onClick={(e) => e.stopPropagation()}
                  className="absolute h-[30px] w-[30px] transition-opacity opacity-0 left-2 top-1/2 -translate-y-1/2 bg-white text-black shadow-sm ring-1 ring-black/5 hover:bg-white group-hover/carousel:opacity-100"
                />
                <CarouselNext
                  onClick={(e) => e.stopPropagation()}
                  className="absolute h-[30px] w-[30px] transition-opacity opacity-0 right-2 top-1/2 -translate-y-1/2 bg-white text-black shadow-sm ring-1 ring-black/5 hover:bg-white group-hover/carousel:opacity-100"
                />
              </>
            )}
          </Carousel>
        ) : (
          <div
            onClick={handleCardClick}
            className={`w-full aspect-[1.36] flex items-center justify-center ${!lockedBySold ? "cursor-pointer" : ""}`}
          >
            <Car className="w-16 h-16 text-gray-300" />
          </div>
        )}

        {/* Make logo — top left, straight on the grey (no badge box). Falls
            back to the make name when there's no logo. */}
        {car.make && (
          <div className="absolute top-2 left-2 z-[9] flex h-[30px] items-center rounded-[6px] bg-white shadow-sm ring-1 ring-black/5 px-2 pointer-events-none">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={car.make}
                className="h-[20px] max-w-[56px] object-contain"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <span className="text-[12px] font-semibold text-black">{car.make}</span>
            )}
          </div>
        )}

        {/* Top-right action buttons */}
        <div className="absolute top-2 right-2 z-[9] flex items-center gap-1.5">
          {showEditButton && lifecycle ? (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); navigate("/seller/messages") }}
                className="flex h-[30px] items-center gap-1.5 rounded-[6px] bg-white px-2.5 text-[11px] font-medium text-black shadow-sm hover:bg-gray-50"
              >
                <MessageCircleMore className="h-3 w-3 text-[#9BC53D]" strokeWidth={2.5} />
                Message
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); navigate(editPath ?? `/seller/addcar?edit=${encodeURIComponent(car.name)}`) }}
                className="flex h-[30px] items-center gap-1.5 rounded-[6px] bg-white px-2.5 text-[11px] font-medium text-black shadow-sm hover:bg-gray-50"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
            </>
          ) : showEditButton ? (
            /* Edit button — seller view, plain icon only */
            <button
              onClick={(e) => { e.stopPropagation(); navigate(editPath ?? `/seller/addcar?edit=${encodeURIComponent(car.name)}`) }}
              title="Edit listing"
            >
              <span className="flex h-[30px] items-center gap-1.5 rounded-[6px] bg-white px-2.5 text-[11px] font-medium text-black shadow-sm ring-1 ring-black/5">
                <Pencil className="h-3 w-3" />
                Edit
              </span>
            </button>
          ) : (
            /* Message + Favorite — buyer view */
            <>
              {showMessageButton && (
                <button
                  onClick={handleMessageClick}
                  disabled={openingChat || lockedBySold}
                  className={`flex items-center justify-center w-[30px] h-[30px] rounded-[6px] bg-white shadow-sm ring-1 ring-black/5 transition-all active:scale-90 ${
                    openingChat || lockedBySold
                      ? "opacity-50 cursor-not-allowed"
                      : "hover:bg-white"
                  }`}
                  title="Message seller"
                >
                  {openingChat ? (
                    <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <img
                      src={`${BASE_URL}/files/MessageIcon.png`}
                      alt="Message seller"
                      className="w-4 h-4 object-contain"
                    />
                  )}
                </button>
              )}
              <button
                onClick={(e) => { e.stopPropagation(); if (!isOwnAd) onFavoriteToggle(e) }}
                disabled={isLoading || isOwnAd}
                className={`flex items-center justify-center w-[30px] h-[30px] rounded-[6px] bg-white shadow-sm ring-1 ring-black/5 transition-all ${isOwnAd ? "" : "active:scale-90"} ${
                  isOwnAd
                    ? "cursor-default"
                    : isLoading ? "opacity-50 cursor-not-allowed" : "hover:bg-white"
                }`}
                title={isOwnAd ? "You can't favourite your own listing" : isFavorite ? "Remove from favourites" : "Save to favourites"}
              >
                <Heart
                  className={`w-[18px] h-[18px] transition-colors ${
                    isFavorite ? "fill-black text-black" : "text-black"
                  }`}
                />
              </button>
            </>
          )}
        </div>

        {/* View count — bottom left */}
        <div className="absolute bottom-2 left-2 z-[9] flex h-[30px] items-center gap-1.5 rounded-[6px] bg-white shadow-sm ring-1 ring-black/5 px-2 pointer-events-none">
          <Eye className="w-[14px] h-[14px] text-black" strokeWidth={2.5} />
          <span className="text-[12px] font-medium text-black">{formatCount(views)}</span>
        </div>

        {lifecycle && (
          <div className="pointer-events-none absolute left-1/2 top-[calc(50%+8px)] z-[12] -translate-x-1/2 -translate-y-1/2 -rotate-[15deg]">
            {lifecycle.kind === "expiring" ? (
              <div className="flex min-h-[62px] w-[198px] items-center justify-center rounded-[8px] bg-[#3D53A0] px-4 py-[5px] text-center text-[22px] font-medium leading-[26px] text-white shadow-[0_6px_16px_rgba(0,0,0,0.3)]">
                {lifecycle.daysLeft <= 0 ? (
                  "Expires today"
                ) : (
                  <span>
                    Expires in
                    <br />
                    {lifecycle.daysLeft} {lifecycle.daysLeft === 1 ? "day" : "days"}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex min-h-[58px] w-[198px] items-center justify-center rounded-[8px] bg-[#212123] py-2 text-center text-[34px] font-medium leading-[40px] text-white shadow-[0_6px_16px_rgba(0,0,0,0.3)]">
                Expired
              </div>
            )}
          </div>
        )}

        {/* Counter — bottom right */}
        {displayImages.length > 0 && (
          <span className="absolute bottom-2 right-2 z-[9] flex h-[30px] min-w-[39px] items-center justify-center rounded-[6px] bg-white shadow-sm ring-1 ring-black/5 px-2 text-[13px] font-medium text-black pointer-events-none">
            {current + 1}/{displayImages.length}
          </span>
        )}

        {/* Dot indicators — bottom center */}
        {displayImages.length > 1 && (
          <div className="absolute bottom-[14px] left-1/2 -translate-x-1/2 z-[9] flex items-center gap-[7px] rounded-full bg-black/40 backdrop-blur-sm px-2 py-1.5 pointer-events-none">
            {displayImages.map((_, i) => (
              <span
                key={i}
                className={`h-[7px] w-[7px] rounded-full transition-colors duration-200 ${
                  i === current ? "bg-white" : "bg-white/50"
                }`}
              />
            ))}
          </div>
        )}
      </div>
      </div>

      {/* ── Card body — clicking navigates ── */}
      <div className={`px-[18px] pt-2 bg-white ${lifecycle && !lifecycle.compact ? "pb-4" : "pb-[19px]"}`} onClick={handleCardClick}>

        {/* Title: Make + Model + Year */}
        <p className="truncate text-[26px] font-medium leading-tight text-[#212123] uppercase">
          {car.make} {car.model} {car.year}
        </p>

        {/* Description */}
        <p className="mt-1.5 min-h-[2.75em] text-[15.5px] leading-snug text-[#212123] lowercase line-clamp-2">
          {car.description || "No description provided"}
        </p>

        {/* Mileage + Year pills */}
        <div className="flex items-center gap-2 mt-3 flex-wrap">
          {car.mileage != null && (
            <span className="inline-flex h-[30px] items-center rounded-[6px] bg-[#9898A2]/20 px-[14px] text-[15.5px] text-[#212123]">
              {Number(car.mileage).toLocaleString()} miles
            </span>
          )}
          {car.year && (
            <span className="inline-flex h-[30px] items-center rounded-[6px] bg-[#9898A2]/20 px-[14px] text-[15.5px] text-[#212123]">
              {car.year} (reg)
            </span>
          )}
          {Number(car.verified_auction_sheet ?? detail?.verified_auction_sheet ?? 0) === 1 && (
            <span
              title="The auction sheet of this car is verified"
              className="inline-flex h-[30px] items-center gap-1.5 rounded-[6px] bg-[#E6F4EA] px-[12px] text-[15.5px] font-medium text-[#1E7B34]"
            >
              <BadgeCheck className="h-4 w-4" strokeWidth={2.2} />
              Verified
            </span>
          )}
        </div>

        {/* Price */}
        <p className={`${Number(car.price) > 0 ? "text-[26px]" : "text-[22px]"} font-medium mt-4 ${isSold ? "text-gray-400 line-through" : "text-[#F0652E]"}`}>
          {Number(car.price) > 0 ? money(car.price, car.currency || "PKR") : "Contact for Price"}
          {isSold && <span className="text-xs font-semibold text-rose-400 ml-2 no-underline">Sold</span>}
        </p>

        {/* Port / Location */}
        <div className="flex items-center gap-2 mt-2.5">
          <MapPin className="w-[14px] h-[14px] text-[#F0652E] shrink-0" />
          <span className="text-[14px] text-[#212123]">
            {car.to_city || car.to_port || "Location is Not Available"}
          </span>
        </div>

        {lifecycle && !lifecycle.compact && lifecycle.onRenew && (
          <>
            <p className="mt-5 text-[13.5px] leading-5 text-[#212123]">Listed on {lifecycle.listedOn}</p>
            <p className="mt-2.5 text-[13.5px] leading-5 text-[#212123]">Expires on {lifecycle.expiresOn}</p>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); lifecycle.onRenew?.() }}
              className={`mt-[38px] flex h-[53px] w-full items-center justify-center rounded-[12px] text-[20px] font-medium text-white transition-opacity hover:opacity-90 ${
                lifecycle.kind === "expiring" ? "bg-[#3D53A0]" : "bg-[#212123]"
              }`}
            >
              {lifecycle.kind === "expiring" ? "Renew Listing" : "Relist Car"}
            </button>
          </>
        )}

      </div>
      </div>
      {/* ── Sold Out sticker — a sibling of the faded content div above,
          not a descendant, so it stays fully opaque regardless of the
          content's opacity-60. Covers the image area only. ── */}
      {isSold && (
        <div className="absolute inset-x-[9px] top-[9px] flex items-center justify-center pt-4 aspect-[1.36] pointer-events-none z-20">
          {/* Same size, radius, text and shadow as the "Expired" sticker. */}
          <div className="flex min-h-[58px] w-[198px] -rotate-[15deg] select-none items-center justify-center rounded-[8px] bg-[#F0652E] py-2 text-center text-[34px] font-medium leading-[40px] text-white shadow-[0_6px_16px_rgba(0,0,0,0.3)]">
            Sold Out
          </div>
        </div>
      )}
    </div>
  )
}
