// ─────────────────────────────────────────────────────────────
// Imports
// ─────────────────────────────────────────────────────────────
import { exteriorFirstUrls } from "@/lib/orderPhotos"
import { useMoney, useViewerCurrency } from "@/lib/useMoney"
import { cleanAmount } from "@/lib/cleanAmount"
import AuctionReportDialog from "@/components/AuctionReportDialog"
import FeaturesCard from "@/components/FeaturesCard"
import ETAIcon from "@/assets/icons/ETA.png"
import verifiedCar from "@/assets/auction/verified-car.svg"
import unverifiedCar from "@/assets/auction/unverified-car.svg"
import { useState, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { useParams, useNavigate } from "react-router-dom"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeft, Phone, Settings2, Users, ChevronRight,
  Shield, Grid2x2, CheckCircle2,
  Images, Share2, Heart, Loader2, AlertCircle, Check,
  Gavel, Eye, Download,
} from "lucide-react"
import toast from "react-hot-toast"

import { useAdDetail, useBuyerDistance, useFaqs } from "@/hooks/useVehicles"
import { createOffer, getExistingOffer } from "@/hooks/useVehicles"
import { useRecentlyWatched } from "@/store/useRecentlyWatched"
import { useAuthStore } from "@/store/auth"
import { getOrCreateChatRoom } from "@/api/useChat"
import { BASE_URL, getCsrfToken, fetchAPIAuthPost, fetchFavoriteAds, incrementAdView, type FavoriteAdResponse } from "@/api/vehicles"
import AuthDialog from "@/components/ui/AuthDialog"
import RequestCallBackButton from "@/components/ui/RequestCallBack"
import ImporterInformationCard from "@/components/ImporterInformationCard"
import AdQuestionsSection from "@/components/AdQuestionsSection"
import type { AdDetail } from "@/api/vehicles"
import carBg from "../../assets/HOME.jpg"


// ─────────────────────────────────────────────────────────────
// Design Tokens (all in one place for easy auditing)
// ─────────────────────────────────────────────────────────────
//
// CARD WRAPPER:      bg-white rounded-[7px]  (light)
//                    bg-[#1a1a1c] rounded-[7px]  (dark)
// CARD PADDING:      p-6  (all cards, no exceptions)
// CARD GAP:          space-y-6  (both columns)
//
// BUTTON:            py-2.5 text-sm font-semibold rounded-[7px]
// ACCENT:            #FC7844
// SUCCESS GREEN:     #A1C057
// ─────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────
// `member_since` used to live here, but the backend (get_seller_profile)
// never actually returns that field — it only sends `creation`. That made
// every "User since" line silently render "—" forever, with no visible
// error. Replaced with `creation`, which the API genuinely sends, and the
// display year is derived from it via getMemberSinceYear() below — same
// fix applied to BuyerCarDetail.tsx's own SellerProfile type.
interface SellerProfile {
  name: string
  user: string
  full_name: string
  company?: string
  phone?: string
  whatsapp?: string
  website_url?: string
  image?: string
  location?: string        // e.g. "East Leigh"
  distance?: string        // e.g. "56 miles"
  creation?: string
}

// Overview fields not yet on the shared AdDetail type — accessed via this
// loose extension rather than widening that shared type.
interface OverviewExtraFields {
  range?: string | number
  warranty?: string
  engine_power?: string
  emission_class?: string
}


// ─────────────────────────────────────────────────────────────
// ERPNext-hosted overview icons
// ─────────────────────────────────────────────────────────────
// These live as File attachments on the ERPNext site itself (uploaded via
// the Frappe file manager), served from {site}/files/{filename} — same
// BASE_URL already used for the API and for auction-report/image URLs.
function iconUrl(filename: string): string {
  return `${BASE_URL}/files/${filename}`
}

const OVERVIEW_ICONS = {
  mileage: 'MileageIcon.png',
  registration: 'RegistrationIcon.png',
  fuelType: 'FuelTypeIcon.png',
  range: 'RangeIcon.png',
  bodyType: 'BodyTypeIcon.png',
  gearbox: 'GearBoxIcon.png',
  doors: 'DoorsIcon.png',
  seats: 'SeatsIcon.png',
  bodyColor: 'BodyColorIcon.png',
  warranty: 'WarrantyIcon.png',
  // No ERPNext file uploaded yet for these two — swap in the real
  // filenames once they're uploaded to the site's file manager.
  engine: 'EngineIcon.png',
  emissionClass: 'EmissionClassIcon.png',
} as const

// ERPNext-hosted "Message" icon (uploaded as a File attachment, same as
// the OVERVIEW_ICONS set above) — used for the Message button in both
// ContactSellerCard and MeetTheSellerCard, replacing the generic lucide
// MessageCircle icon that was there before.
const MESSAGE_ICON_URL = iconUrl('MessageIcon.png')

function OverviewIcon({ src }: { src: string }) {
  return <img src={src} alt="" className="w-[18px] h-[18px] object-contain shrink-0" />
}

// Sized wrapper around MESSAGE_ICON_URL so every "Message" button across
// the page uses the exact same source image, just at whatever size that
// button's other icons already use.
function MessageIconImg({ className = "w-[18px] h-[18px]" }: { className?: string }) {
  return <img src={MESSAGE_ICON_URL} alt="" className={`${className} object-contain`} />
}


// ─────────────────────────────────────────────────────────────
// Pure Helpers
// ─────────────────────────────────────────────────────────────
function getDaysRemaining(eta: string): string {
  const etaDate = new Date(eta)
  const now = new Date()
  const diff = Math.ceil((etaDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  if (diff > 0) return `${diff} days left`
  if (diff === 0) return "Today"
  return "Arrived"
}

// Derives the display year for "User since <year>" from the seller
// profile's `creation` timestamp — the API doesn't send a dedicated
// member_since field, so this is the actual source of truth for it.
function getMemberSinceYear(creation?: string): string | null {
  if (!creation) return null
  const year = new Date(creation).getFullYear()
  return Number.isNaN(year) ? null : String(year)
}

function resolveFileUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  return new URL(path, BASE_URL).toString()
}

// File-extension detection drives whether "view" can render the file
// natively in a new tab (pdf/image/txt) or needs to go through a doc
// viewer (docx/xlsx/pptx — browsers can't render Office formats directly).


// Opens the auction report for viewing. PDFs/images/text render natively
// in a new tab. Office formats (docx/xlsx/pptx) can't be rendered by the
// browser directly, so they're routed through Google's doc viewer instead
// — otherwise the browser just falls back to its download/open-with
// prompt, which looks identical to actually downloading the file.
// NOTE: the viewer route requires `url` to be reachable from the public
// internet without session auth, since Google's viewer fetches it
// server-side. If the file route is auth-walled, swap this for a signed
// temporary public URL or a client-side renderer (mammoth for docx,
// SheetJS for xlsx).

// Forces a real download of the auction report regardless of file type.
// The `download` attribute on <a> is silently ignored by browsers for
// cross-origin links (the file lives on a different origin than the
// frontend), so a plain <a download> was just opening the file — same
// behavior as the view button. Fetching as a blob forces an actual
// download regardless of origin.
async function downloadAuctionReport(report?: string) {
  if (!report) {
    toast.error("No auction report available for this vehicle")
    return
  }
  const url = resolveFileUrl(report)
  const filename = report.split("/").pop() || "auction-report"

  try {
    const res = await fetch(url, { credentials: "include" })
    if (!res.ok) throw new Error("Failed to fetch file")
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = blobUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(blobUrl)
  } catch (err) {
    console.error("Failed to download auction report:", err)
    toast.error("Failed to download report")
  }
}

// Extracts a stable identifier (e.g. Frappe user id/email) from whatever
// shape useAuthStore's `user` happens to be — a plain string, or an object
// with a `name` field — so it can be compared against `ad.user`.
function resolveUserId(user: unknown): string | undefined {
  if (!user) return undefined
  if (typeof user === "string") return user
  if (typeof user === "object" && "name" in (user as Record<string, unknown>)) {
    const val = (user as { name?: unknown }).name
    return typeof val === "string" ? val : undefined
  }
  return undefined
}


function useShouldHideMeetSeller(): boolean {
  const query = "(max-width: 1024px) and (max-height: 1366px)"

  const [hide, setHide] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false
  )

  useEffect(() => {
    const mq = window.matchMedia(query)
    const handler = () => setHide(mq.matches)
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [])

  return hide
}

// ─────────────────────────────────────────────────────────────
// Shared Sub-components
// ─────────────────────────────────────────────────────────────

function WhatsAppIcon({ size = "w-[18px] h-[18px]" }: { size?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${size} fill-[#25D366]`} xmlns="http://www.w3.org/2000/svg">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.115.549 4.1 1.508 5.832L.057 23.885a.5.5 0 0 0 .611.612l6.098-1.465A11.955 11.955 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 0 1-5.006-1.369l-.36-.214-3.724.895.924-3.63-.234-.373A9.818 9.818 0 0 1 2.182 12C2.182 6.57 6.57 2.182 12 2.182c5.43 0 9.818 4.388 9.818 9.818 0 5.43-4.388 9.818-9.818 9.818z" />
    </svg>
  )
}

function AuthDialogPortal({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative grid w-full max-w-[900px] md:grid-cols-2 bg-white rounded-[7px] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute text-lg text-gray-400 top-4 right-4 hover:text-gray-700 transition-colors z-10"
          aria-label="Close dialog"
        >
          ✕
        </button>
        <AuthDialog onClose={onClose} />
      </div>
    </div>,
    document.body
  )
}

// Single overview row — label xs/gray-500, value sm/semibold
function OverviewItem({ icon, label, value, highlight }: {
  icon: React.ReactNode
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div className="flex items-start gap-3 py-3">
      <div className="text-[#212123] text-sm font-semibold mt-0.5 shrink-0">{icon}</div>
      <div>
        <p className="text-sm font-semibold text-[#212123]">{label}</p>
        <p className={`text-xs  mt-0.5 ${highlight ? "text-[#FC7844]" : "text-gray-400"}`}>
          {value || "—"}
        </p>
      </div>
    </div>
  )
}



// Loading skeleton — hero block height now mirrors the real gallery's
// responsive height instead of a fixed 400px, so the page doesn't jump in
// height once the real content loads in.
function Skeleton() {
  return (
    <div className="animate-pulse">
      <div className="w-full bg-[#1a1a1c] h-[220px] sm:h-[320px] md:h-[400px] lg:h-[480px]" />
      <div className="grid grid-cols-1 gap-6 px-4 py-8 mx-auto max-w-none lg:w-[76%] lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="w-2/3 h-8 bg-gray-200 rounded-[7px]" />
          <div className="w-1/3 h-6 bg-gray-200 rounded-[7px]" />
          <div className="h-32 bg-gray-200 rounded-[7px]" />
        </div>
        <div className="space-y-6">
          <div className="h-40 bg-gray-200 rounded-[7px]" />
          <div className="h-40 bg-gray-200 rounded-[7px]" />
        </div>
      </div>
    </div>
  )
}


// ─────────────────────────────────────────────────────────────
// Feature Components
// ─────────────────────────────────────────────────────────────

function ImageGallery({
  images = [], onBack, ad,
}: { images?: string[]; auctionReport?: string; onBack: () => void; ad: AdDetail }) {
  const [shareOpen, setShareOpen] = useState(false)
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const navigate = useNavigate()

  const { isAuthenticated, hasHydrated, user } = useAuthStore()
  const queryClient = useQueryClient()
  const galleryUserId = resolveUserId(user)
  const isOwnAd = !!galleryUserId && ad.user === galleryUserId

  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    enabled: isAuthenticated,
    staleTime: 1000 * 60 * 5,
  })
  const isFavorite = isAuthenticated && favoriteAds.some((f) => f.ad === ad.name)

  const { mutate: toggleFavorite, isPending: isFavoritePending } = useMutation({
    mutationFn: async () => await fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: ad.name }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["favoriteAds"] }),
  })

  const handleHeartClick = () => {
    if (isOwnAd) return
    if (!hasHydrated) return
    if (!isAuthenticated) { setShowAuthDialog(true); return }
    if (isFavoritePending) return
    toggleFavorite()
  }

  const shareUrl = window.location.href
  const shareText = [ad.year, ad.make, ad.model].filter(Boolean).join(" ")

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast.success("Link copied")
    } catch {
      toast.error("Could not copy link")
    }
    setShareOpen(false)
  }

  const imgs = images.length > 0 ? images : []
  const hasImages = imgs.length > 0
  const hasMore = imgs.length > 5
  const remainingCount = imgs.length - 5

  // Every entry point into "see more photos" now routes to the full
  // gallery page instead of opening an in-page modal.
  const goToGallery = () => navigate(`/cars/${ad.name}/gallery`)

  return (
    <>
      <div className="relative w-full bg-[#1a1a1c] pt-20 pb-6 overflow-hidden">
        <div className="absolute inset-0 bg-center bg-cover opacity-50" style={{ backgroundImage: `url(${carBg})` }} />
        <div className="absolute inset-0 bg-black/30" />

        <div className="relative z-10 px-4 mx-auto max-w-none lg:w-[76%]">
          {/* Toolbar — added flex-wrap as a safety net so the back button
              and the gallery/share/heart buttons never get clipped or
              force horizontal overflow on the narrowest phones. */}
          <div className="flex flex-wrap items-center justify-between gap-y-2 py-3">
            <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-gray-300 hover:text-white transition-colors">
              <ArrowLeft className="w-[24px] h-[24px]" /> Back to result
            </button>
            <div className="flex items-center gap-2">
              {/* Auction Report button removed — now lives in AuctionDetailCard in the sidebar */}
              {hasImages && (
                <button onClick={goToGallery} className="flex items-center gap-1.5 bg-white hover:bg-gray-100 text-gray-800 text-xs font-medium px-4 py-2 rounded-[7px] transition-colors">
                  <Images className="w-3.5 h-3.5" /> Gallery
                </button>
              )}
              <div className="relative">
                <button
                  onClick={() => setShareOpen((s) => !s)}
                  className="flex items-center justify-center w-9 h-9 bg-white/10 hover:bg-white/20 text-white rounded-[7px] transition-colors"
                >
                  <Share2 className="w-[24px] h-[24px]" />
                </button>
                {shareOpen && (
                  <div
                    className="absolute right-0 z-20 mt-2 bg-white rounded-[7px] shadow-xl overflow-hidden w-44"
                    onMouseLeave={() => setShareOpen(false)}
                  >
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      <WhatsAppIcon size="w-[18px] h-[18px]" /> WhatsApp
                    </a>
                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      Facebook
                    </a>
                    <a
                      href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      X / Twitter
                    </a>
                    <button
                      onClick={handleCopyLink}
                      className="flex items-center w-full gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 border-t border-gray-100"
                    >
                      Copy link
                    </button>
                  </div>
                )}
              </div>
              <button
                onClick={handleHeartClick}
                disabled={isFavoritePending || isOwnAd}
                title={isOwnAd ? "You can't favourite your own listing" : undefined}
                className={`flex items-center justify-center w-9 h-9 bg-white/10 text-white rounded-[7px] transition-colors ${
                  isOwnAd ? "cursor-default" : "hover:bg-white/20"
                }`}
              >
                <Heart className={`w-[24px] h-[24px] ${isFavorite ? "fill-rose-500 text-rose-500" : ""}`} />
              </button>
            </div>
          </div>

          {/* Image grid — was a single fixed 480px height at every
              breakpoint via inline style. On a 375px phone this ate most
              of the viewport before any listing details were visible, and
              the thumbnail grid (5+ images layout) got squeezed into thin
              slivers since width shrank but height didn't. Now scales down
              on smaller screens via Tailwind responsive classes. */}
          <div className="relative overflow-hidden rounded-[7px] mt-3 h-[220px] sm:h-[320px] md:h-[400px] lg:h-[480px]">
            {!hasImages && (
              <div className="w-full h-full bg-[#111] flex flex-col items-center justify-center text-gray-500 select-none">
                <svg viewBox="0 0 120 60" className="w-40 h-20 opacity-20" fill="currentColor">
                  <path d="M110 38H10a4 4 0 0 1-4-4v-4l10-14a6 6 0 0 1 5-2.5h58a6 6 0 0 1 5 2.5l10 14v4a4 4 0 0 1-4 4z" />
                  <circle cx="28" cy="42" r="8" fill="#333" stroke="currentColor" strokeWidth="2" />
                  <circle cx="92" cy="42" r="8" fill="#333" stroke="currentColor" strokeWidth="2" />
                </svg>
                <p className="mt-3 text-sm">No images available</p>
              </div>
            )}

            {hasImages && imgs.length === 1 && (
              <div className="w-full h-full bg-[#111] flex items-center justify-center cursor-pointer" onClick={goToGallery}>
                <img src={imgs[0]} alt="" className="object-contain max-w-full max-h-full" />
              </div>
            )}

            {hasImages && imgs.length === 2 && (
              <div className="flex h-full gap-1.5">
                <div className="relative flex-1 overflow-hidden rounded-l-[7px] cursor-pointer" onClick={goToGallery}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full" />
                </div>
                <div className="relative flex-1 overflow-hidden rounded-r-[7px] cursor-pointer" onClick={goToGallery}>
                  <img src={imgs[1]} alt="" className="object-cover w-full h-full" />
                </div>
              </div>
            )}

            {hasImages && imgs.length === 3 && (
              <div className="flex h-full gap-1.5">
                <div className="relative overflow-hidden rounded-l-[7px] cursor-pointer" style={{ flex: "0 0 60%" }} onClick={goToGallery}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full" />
                </div>
                <div className="flex flex-col flex-1 gap-1.5">
                  <div className="relative flex-1 overflow-hidden rounded-tr-[7px] cursor-pointer" onClick={goToGallery}>
                    <img src={imgs[1]} alt="" className="object-cover w-full h-full" />
                  </div>
                  <div className="relative flex-1 overflow-hidden rounded-br-[7px] cursor-pointer" onClick={goToGallery}>
                    <img src={imgs[2]} alt="" className="object-cover w-full h-full" />
                  </div>
                </div>
              </div>
            )}

            {hasImages && imgs.length === 4 && (
              <div className="flex h-full gap-1.5">
                <div className="relative overflow-hidden rounded-l-[7px] cursor-pointer" style={{ flex: "0 0 60%" }} onClick={goToGallery}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full" />
                </div>
                <div className="flex flex-col flex-1 gap-1.5">
                  <div className="relative flex-1 overflow-hidden rounded-tr-[7px] cursor-pointer" onClick={goToGallery}>
                    <img src={imgs[1]} alt="" className="object-cover w-full h-full" />
                  </div>
                  <div className="flex flex-1 gap-1.5">
                    <div className="relative flex-1 overflow-hidden cursor-pointer" onClick={goToGallery}>
                      <img src={imgs[2]} alt="" className="object-cover w-full h-full" />
                    </div>
                    <div className="relative flex-1 overflow-hidden rounded-br-[7px] cursor-pointer" onClick={goToGallery}>
                      <img src={imgs[3]} alt="" className="object-cover w-full h-full" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {hasImages && imgs.length >= 5 && (
              <div className="flex h-full gap-1.5">
                <div className="relative overflow-hidden rounded-l-[7px] cursor-pointer" style={{ flex: "0 0 55%" }} onClick={goToGallery}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full" />
                </div>
                <div className="grid flex-1 grid-cols-2 grid-rows-2 gap-1.5">
                  {[1, 2, 3, 4].map((idx) => {
                    const showViewAll = idx === 4 && hasMore
                    return (
                      <div
                        key={idx}
                        className={`relative overflow-hidden cursor-pointer ${idx === 2 ? "rounded-tr-[7px]" : ""} ${idx === 4 ? "rounded-br-[7px]" : ""}`}
                        onClick={goToGallery}
                      >
                        <img src={imgs[idx]} alt="" className="object-cover w-full h-full transition-all hover:brightness-90" />
                        {showViewAll && (
                          <button
                            onClick={(e) => { e.stopPropagation(); goToGallery() }}
                            className="absolute bottom-1 right-1 sm:bottom-3 sm:right-3 flex items-center gap-1 sm:gap-1.5 bg-white hover:bg-gray-100 text-gray-800 text-[9px] sm:text-xs font-semibold px-1.5 py-0.5 sm:px-3 sm:py-1.5 rounded sm:rounded-[7px] shadow-md transition-colors"
                          >
                            <Grid2x2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" /> View all
                            {remainingCount > 0 && (
                              <span className="text-gray-400 font-normal">+{remainingCount}</span>
                            )}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {showAuthDialog && <AuthDialogPortal onClose={() => setShowAuthDialog(false)} />}
    </>
  )
}



function TitlePriceCard({ ad, distanceKm }: { ad: AdDetail; distanceKm?: number | null }) {
  const money = useMoney()
  const shownPrice = ad.price != null ? money(ad.price, ad.currency || "PKR") : null
  const formattedDate = ad.creation
    ? new Date(ad.creation).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : null

  const hasDistance = distanceKm != null

  return (
    <div className="bg-white rounded-[7px] p-6">
      <h1 className="text-[30px] font-bold text-[#212123] uppercase tracking-wide">
        {[ad.year, ad.make, ad.model].filter(Boolean).join(" ") || "—"}
      </h1>
      <p className="text-sm text-gray-800 mt-1">
        {[
          ad.mileage ? `${ad.mileage.toLocaleString()} km` : null,
          ad.body_type || null,
          ad.fuel_type || null,
        ].filter(Boolean).join(" · ") || "—"}
      </p>
      <p className="text-[36px] font-semibold text-[#FC7844] mt-2">
        {shownPrice ?? "—"}
      </p>
      {shownPrice?.startsWith("≈") && (
        <p className="text-xs text-gray-500 mt-1">Listed price: {ad.currency || "PKR"} {ad.price!.toLocaleString()}</p>
      )}
      {(formattedDate || hasDistance) && (
        <div className="flex flex-wrap items-center gap-2 mt-3">
          {hasDistance && (
            <span className="inline-flex items-center gap-1 bg-[#e0e0e0] text-back text-sm px-2.5 py-1 rounded-[7px]">
              {ad.to_city} - {distanceKm.toLocaleString()} km away
            </span>
          )}
          {formattedDate && (
            <span className={`text-sm text-black bg-[#e0e0e0] px-2.5 py-1 rounded-[7px] ${hasDistance ? "ml-4" : ""}`}>
              Posted On: <span className="text-[#FC7844]">{formattedDate}</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
}
// ── Notice shown when a logged-in NON-Buyer (e.g. Sales User) views the form ──
function BuyerOnlyNotice() {
  return (
    <div className="flex items-start gap-3 rounded-[7px] border border-amber-200 bg-amber-50 p-4">
      <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
      <div>
        <p className="text-sm font-semibold text-amber-800">Only Buyers can make offers</p>
        <p className="text-xs text-amber-700 mt-1">
          Your account is signed in with a different role, so offer submission is
          disabled for this listing.
        </p>
      </div>
    </div>
  )
}

// ── Success box shown once the Buyer has an ACTIVE offer on this ad ───────────
// Colors per design: success green #A1C057, accent link #FC7844.
function SubmittedOfferBox({ onViewDetails }: { onViewDetails: () => void }) {
  return (
    <div
      className="mt-5 flex items-center gap-4 rounded-[10px] border p-7 bg-white"
      style={{ borderColor: "#A1C057", }}
    >
      <div
        className="flex items-center justify-center w-9 h-9 rounded-full shrink-0"
        style={{ backgroundColor: "#A1C057" }}
      >
        <Check className="w-5 h-5 text-white" strokeWidth={3} />
      </div>
      <div className="min-w-0">
        <p className="text-base  text-[#212123] leading-snug">
          Your offer has been submitted successfully.
        </p>
        <button
          onClick={onViewDetails}
          className="mt-1 inline-flex items-center gap-1 text-sm  hover:underline"
          style={{ color: "#FC7844" }}
        >
          View Offer Details <span aria-hidden>→</span>
        </button>
      </div>
    </div>
  )
}

function MakeOfferForm({ ad }: { ad: AdDetail }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { isAuthenticated, user } = useAuthStore()
  const isBuyer = !!user?.roles?.includes("Buyer")

  // Is the logged-in user the seller of this ad? If so, they can't make an
  // offer on their own listing.
  const currentUserId = resolveUserId(user)
  const isOwnAd = !!currentUserId && ad.user === currentUserId

  const [price, setPrice] = useState("")
  const viewerCurrency = useViewerCurrency()
  const [showAuthDialog, setShowAuthDialog] = useState(false)

  // Existing-offer check — only runs for an authenticated Buyer.
  const { data: existingOfferData, isLoading: offerLoading } = useQuery({
    queryKey: ["existing-offer", ad.name],
    queryFn: () => getExistingOffer(ad.name),
    enabled: isAuthenticated && isBuyer && !!ad.name,
  })
  // The backend (get_existing_offer) now only ever returns an ACTIVE
  // offer, or {} if there isn't one — a Cancelled offer is filtered out
  // server-side, so it's treated exactly like having no existing offer at
  // all and the buyer can submit a new one.
  const existingOffer = existingOfferData?.name ? existingOfferData : null

  const submitMutation = useMutation({
    mutationFn: (amount: number) => createOffer(amount, ad.name),
    onSuccess: (data) => {
      toast.success(data.message)
      setPrice("")
      // Flip the form into its submitted state and refresh any offer lists.
      queryClient.invalidateQueries({ queryKey: ["existing-offer", ad.name] })
      queryClient.invalidateQueries({ queryKey: ["myOffers"] })
      // The offer card is already in the chat — take the buyer there.
      if (data.room_id) {
        navigate(`/buyer/messages?room=${data.room_id}&ad=${ad.name}&seller=${encodeURIComponent(ad.user)}`)
      }
    },
    onError: (err: Error) => {
      toast.error(err?.message || "Failed to submit offer. Please try again.")
    },
  })

  const canSubmit = !!price && !isOwnAd
  const isLocked = !!existingOffer || submitMutation.isPending || isOwnAd

  const handleSubmitOffer = () => {
    // 1. Not logged in → open the login modal, do not call the API.
    if (!isAuthenticated) {
      setShowAuthDialog(true)
      return
    }
    // 2. Logged in but not a Buyer → block (UI already hides the form,
    //    this is a defensive guard).
    if (!isBuyer) {
      toast.error("Only Buyers can make offers.")
      return
    }
    // 3. Own listing → block (defensive guard; the button is already disabled).
    if (isOwnAd) return
    // 4. Already has an ACTIVE offer → block duplicate submission.
    if (existingOffer) return
    // 5. Validation.
    if (!canSubmit) return

    submitMutation.mutate(parseFloat(price))
  }

  const goToMyOffers = () => navigate("/buyer/myoffer")

  return (
    <>
      <div className="p-6">
        <h2 className="text-2xl font-bold text-[#212123] mb-6">Make an Offer</h2>

        {isAuthenticated && !isBuyer ? (
          // ── Non-Buyer access message ──────────────────────────────────────
          <BuyerOnlyNotice />
        ) : offerLoading ? (
          // ── Checking for an existing offer ────────────────────────────────
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-[#FC7844]" />
          </div>
        ) : (
          // ── Offer form (active OR locked into submitted state) ────────────
          <>
            <label className="block text-sm text-black mb-1.5">Offer Price ({viewerCurrency})</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="Your offer price"
              value={price}
              disabled={isLocked}
              onChange={(e) => setPrice(cleanAmount(e.target.value))}
              className="w-[60%] md:w-[35%] rounded-[7px] px-4 py-3 text-sm text-[#1a1a1c] placeholder-gray-700 focus:outline-none focus:ring-2 focus:ring-[#FC7844] focus:border-transparent mb-5 border border-gray-300 disabled:bg-gray-50 disabled:cursor-not-allowed"
            />

            {isOwnAd && (
              <p className="text-xs text-gray-500 mb-3">You can't make an offer on your own listing.</p>
            )}
            <br />

            {existingOffer ? (
              // ── Submitted state — disabled button + success box. Only
              // shown when there's an ACTIVE existing offer. ─────────────
              <>
                <button
                  disabled
                  className="px-6 py-2.5 text-sm font-semibold text-gray-400 bg-white border border-gray-200 rounded-[7px] cursor-not-allowed"
                >
                  Offer Submitted
                </button>
                <SubmittedOfferBox onViewDetails={goToMyOffers} />
              </>
            ) : (
              // ── Active state — live submit button. Also shown when a
              // previous offer exists but is Cancelled/non-Active, so the
              // buyer can freely submit a new one. ───────────────────────
              <button
                onClick={handleSubmitOffer}
                disabled={!canSubmit || submitMutation.isPending}
                title={isOwnAd ? "You can't make an offer on your own listing" : undefined}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-[#212123] border-2 border-[#FC7844] rounded-[7px] hover:bg-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {submitMutation.isPending ? "Submitting..." : isOwnAd ? "Your Own Listing" : "Submit Offer"}
              </button>
            )}
          </>
        )}
      </div>

      {showAuthDialog && <AuthDialogPortal onClose={() => setShowAuthDialog(false)} />}
    </>
  )
}



// Overview — order and icons per the approved design:
// Mileage / Registration / Fuel type
// Range / Body type / Gearbox
// Doors / Seats / Body Color
// Warranty / Engine / Emission class
// Icons are ERPNext File attachments served from {BASE_URL}/files/{filename}
// (see iconUrl() above) — matches BuyerCarDetail.tsx exactly.
function OverviewCard({ ad }: { ad: AdDetail }) {
  const adExtra = ad as unknown as OverviewExtraFields

  return (
    <div className="bg-white rounded-[7px] p-6">
      <h2 className="text-2xl font-bold text-[#212123] uppercase tracking-wide  mb-4">
        Overview
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4">
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.mileage)} />}
          label="Mileage"
          value={ad.mileage ? `${ad.mileage.toLocaleString()} km` : "—"}
          highlight
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.registration)} />}
          label="Registration"
          value={ad.year ? String(ad.year) : "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.fuelType)} />}
          label="Fuel type"
          value={ad.fuel_type || "—"}
        />

        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.range)} />}
          label="Range"
          value={adExtra.range ? String(adExtra.range) : "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.bodyType)} />}
          label="Body type"
          value={ad.body_type || "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.gearbox)} />}
          label="Gearbox"
          value={ad.gearbox || "—"}
        />

        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.doors)} />}
          label="Doors"
          value={ad.doors || "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.seats)} />}
          label="Seats"
          value={ad.seats || "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.bodyColor)} />}
          label="Body Color"
          value={ad.colour || "—"}
        />

        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.warranty)} />}
          label="Warranty"
          value={adExtra.warranty || "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.engine)} />}
          label="Engine"
          value={adExtra.engine_power || "—"}
        />
        <OverviewItem
          icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.emissionClass)} />}
          label="Emission class"
          value={adExtra.emission_class || "—"}
          highlight
        />
      </div>
    </div>
  )
}

function DescriptionCard({ description }: { description?: string }) {
  const [expanded, setExpanded] = useState(false)
  if (!description) return null

  const CHAR_LIMIT = 100
  const isLong = description.length > CHAR_LIMIT
  const displayText = expanded || !isLong
    ? description
    : `${description.slice(0, CHAR_LIMIT)}...`

  return (
    <div className="bg-white rounded-[7px] overflow-hidden">
      <div className="p-6">
        <h2 className="text-2xl font-bold text-[#212123] uppercase tracking-wide  mb-4">
          Description
        </h2>
        <p className="text-sm leading-relaxed text-gray-600 whitespace-pre-line break-words">
          {displayText}
        </p>
      </div>

      {isLong && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="w-full flex items-center justify-center gap-1.5 py-3.5 border-t border-gray-200 text-sm text-gray-600 hover:text-[#FC7844] hover:bg-gray-50 transition-colors font-medium"
        >
          {expanded ? "Read Less" : "Read More"}
          <span className={`transition-transform duration-200 inline-block ${expanded ? "rotate-180" : ""}`}>↓</span>
        </button>
      )}
    </div>
  )
}



function VehicleHistoryCard({ role }: { role: 'Guest' | 'Buyer' }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const { data: faqs = [], isLoading } = useFaqs(role)
  const toggleItem = (i: number) => setOpenIndex((prev) => (prev === i ? null : i))

  return (
    <div className="bg-white rounded-[7px] overflow-hidden">
      <div className="p-6 pb-4">
        <h2 className="text-2xl font-bold text-[#212123] uppercase tracking-wide font-['Barlow_Condensed',sans-serif] mb-5">
          This vehicle's history
        </h2>

        <div className="grid grid-cols-3 gap-4 mb-5">
          {[
            { icon: <Users className="w-[24px] h-[24px]" />, label: 'Owners', value: '1' },
            { icon: <Settings2 className="w-[24px] h-[24px]" />, label: 'Keys', value: 'Contact seller' },
            { icon: <Shield className="w-[24px] h-[24px]" />, label: 'Service history', value: 'Not due' },
          ].map(({ icon, label, value }) => (
            <div key={label} className="flex items-start gap-2">
              <div className="text-gray-400 mt-0.5 shrink-0">{icon}</div>
              <div>
                <p className="text-xs text-gray-500">{label}</p>
                <p className="text-sm font-semibold text-[#212123] mt-0.5">{value}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-100">
          <div>
            <p className="text-sm font-semibold text-[#212123]">Basic history check</p>
            <p className="text-xs text-gray-500 mt-0.5">5 checks passed</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#212123]">MOT Information</p>
            <p className="text-xs text-gray-500 mt-0.5">12 months MOT included</p>
          </div>
        </div>
      </div>

      {/* FAQ accordion — questions/answers now come from the FAQ doctype */}
      <div className="border-t border-gray-100">
        {isLoading && (
          <div className="px-6 py-4 text-sm text-gray-400">Loading...</div>
        )}

        {!isLoading && faqs.length === 0 && (
          <div className="px-6 py-4 text-sm text-gray-400">No history checks available.</div>
        )}

        {faqs.map((item, i) => {
          const isOpen = openIndex === i
          return (
            <div key={item.name} className="border-b border-gray-100 last:border-0">
              <button
                onClick={() => toggleItem(i)}
                className="w-full flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-5 h-5 rounded-full border-2 border-[#FC7844] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-3 h-3 text-[#FC7844]" />
                  </div>
                  <span className="text-sm text-[#212123]">{item.question}</span>
                </div>
                <ChevronRight
                  className={`w-[24px] h-[24px] text-gray-400 transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-90' : ''}`}
                />
              </button>

              {/* Smooth expand/collapse via grid-template-rows, no fixed height needed */}
              <div
                className={`grid transition-all duration-200 ease-in-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <p className="px-6 pb-4 pl-14 text-sm text-gray-600 whitespace-pre-line">
                    {item.answer}
                  </p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// `ad` is used to detect whether the logged-in user is the seller, so the
// phone/message actions can be disabled on their own listing. The Message
// button now opens the real chat flow — same handleMessage logic as
// ContactSellerCard's sidebar button — instead of being a permanently
// disabled, unwired button. Not-logged-in visitors get the auth dialog
// first, same as everywhere else on the page.
function MeetTheSellerCard({ sellerProfile, ad }: { sellerProfile?: SellerProfile; ad: AdDetail }) {
  const [openingChat, setOpeningChat] = useState(false)
  const [showAuthDialog, setShowAuthDialog] = useState(false)

  const { isAuthenticated } = useAuthStore()
  const navigate = useNavigate()


  const memberSinceYear = getMemberSinceYear(sellerProfile?.creation)

  const handleMessage = async () => {
    if (!isAuthenticated) { setShowAuthDialog(true); return }
    if (!ad?.user || !ad?.name) return
    setOpeningChat(true)
    try {
      const roomId = await getOrCreateChatRoom(ad.name, ad.user)
      navigate(`/buyer/messages?room=${roomId}&ad=${ad.name}&seller=${encodeURIComponent(ad.user)}`)
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "Could not open chat")
    } finally {
      setOpeningChat(false)
    }
  }

  return (
    <>
      <div className="bg-[#111113] rounded-[7px] p-6">
        <div className="flex flex-col sm:flex-row items-start justify-between gap-6">

          {/* ── Left: seller info ── */}
          <div className="min-w-0">
            <h3 className="text-[30px] font-bold text-white mb-5">Meet the seller</h3>

            <div className="space-y-4">
              <p className="text-sm text-gray-200">
                {sellerProfile?.full_name || "—"}
              </p>
              <p className="text-sm text-gray-200">
                {sellerProfile?.location
                  ? `${sellerProfile.location}${sellerProfile.distance ? ` . ${sellerProfile.distance}` : ""}`
                  : "—"}
              </p>
              <p className="text-sm text-gray-200">
                {memberSinceYear ? `User since ${memberSinceYear}` : "—"}
              </p>
            </div>
          </div>

          {/* ── Right: actions — each gated by this specific Ad's own
              contact_number / system_chat checkboxes (not a profile
              setting), same as ContactSellerCard's sidebar version. ── */}
          <div className="w-full sm:w-[300px] shrink-0 space-y-3">
            {ad.show_contact_number === 1 && (
              sellerProfile?.phone ? (
                <a
                  href={`tel:${sellerProfile.phone}`}
                  className="w-full flex items-center justify-center gap-2 border-4 border-[#FC7844] text-white hover:bg-[#FC7844]/10 text-[20px] font-semibold py-3 rounded-[7px] transition-colors"
                >
                  <Phone className="w-[18px] h-[18px]" /> {sellerProfile.phone}
                </a>
              ) : (
                <button
                  disabled
                  className="w-full flex items-center justify-center gap-2 border-2 border-[#FC7844]/40 text-gray-500 text-[20px] font-semibold py-3 rounded-[7px] cursor-not-allowed"
                >
                  <Phone className="w-[18px] h-[18px]" /> No phone
                </button>
              )
            )}

            {ad.enable_system_chat === 1 && (
              <button
                onClick={handleMessage}
                disabled={openingChat}
                className="w-full flex items-center justify-center gap-2 border border-white hover:border-gray-400 text-white hover:bg-white/5 text-[20px] font-semibold py-3 rounded-[7px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {openingChat ? (
                  <Loader2 className="w-[18px] h-[18px] animate-spin" />
                ) : (
                  <MessageIconImg className="w-[18px] h-[18px]" />
                )}
                {openingChat ? "Opening..." : "Message"}
              </button>
            )}
          </div>

        </div>
      </div>

      {showAuthDialog && <AuthDialogPortal onClose={() => setShowAuthDialog(false)} />}
    </>
  )
}


// Questions about this vehicle: public to read, login to ask (guests get the
// login dialog), hidden for the seller's own ad.
function AdQuestionsCard({ ad }: { ad: AdDetail }) {
  const { isAuthenticated, user } = useAuthStore()
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const userId = resolveUserId(user)
  const isOwnAd = !!userId && ad.user === userId

  return (
    <>
      <AdQuestionsSection
        adName={ad.name}
        isAuthenticated={isAuthenticated}
        canAsk={!isOwnAd}
        onLoginRequired={() => setShowAuthDialog(true)}
      />
      {showAuthDialog && <AuthDialogPortal onClose={() => setShowAuthDialog(false)} />}
    </>
  )
}

// A contact way the seller switched off: the row stays, greyed, saying so.
function NotAvailable({ icon }: { icon: React.ReactNode }) {
  return (
    <div className="w-full flex items-center justify-center gap-2 border border-white/30 text-gray-500 text-[24px] font-medium py-2.5 rounded-[7px] cursor-not-allowed">
      {icon} (not available)
    </div>
  )
}

function ContactSellerCard({ sellerProfile, ad }: { sellerProfile?: SellerProfile; ad: AdDetail }) {
  const [openingChat, setOpeningChat] = useState(false)
  const [showAuthDialog, setShowAuthDialog] = useState(false)

  const { isAuthenticated } = useAuthStore()
  const navigate = useNavigate()


  const handleMessage = async () => {
    if (!isAuthenticated) { setShowAuthDialog(true); return }
    if (!ad?.user || !ad?.name) return
    setOpeningChat(true)
    try {
      const roomId = await getOrCreateChatRoom(ad.name, ad.user)
      navigate(`/buyer/messages?room=${roomId}&ad=${ad.name}&seller=${encodeURIComponent(ad.user)}`)
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "Could not open chat")
    } finally {
      setOpeningChat(false)
    }
  }

  const showContactNumber = ad.show_contact_number === 1
  const showWhatsapp = ad.enable_whatsapp_contact === 1
  const showMessage = ad.enable_system_chat === 1

  return (
    <>
      {(
        <div className="bg-[#212123] rounded-[7px] p-6">
          <h3 className="text-[24px] font-bold text-white mb-5">Contact Seller</h3>

          <div className="space-y-2.5">
            {showContactNumber ? (
              sellerProfile?.phone ? (
                <a
                  href={`tel:${sellerProfile.phone}`}
                  className="w-full flex items-center justify-center gap-2 border-4 border-[#FC7844] text-white hover:bg-[#FC7844]/10 text-[24px] font-medium py-2.5 rounded-[7px] transition-colors"
                >
                  <Phone className="w-6 h-6" /> {sellerProfile.phone}
                </a>
              ) : (
                <button
                  disabled
                  className="w-full flex items-center justify-center gap-2 border border-white text-gray-500 text-[24px] font-semibold py-2.5 rounded-[7px] cursor-not-allowed"
                >
                  <Phone className="w-6 h-6" /> -
                </button>
              )
            ) : (
              <NotAvailable icon={<Phone className="w-6 h-6" />} />
            )}

            {showWhatsapp ? (
              sellerProfile?.whatsapp ? (
                <a
                  href={`https://wa.me/${sellerProfile.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 border border-white hover:border-[#25D366]/50 text-white hover:bg-[#25D366]/10 text-[24px] font-medium py-2.5 rounded-[7px] transition-colors"
                >
                  <WhatsAppIcon /> WhatsApp
                </a>
              ) : (
                // Was using a generic lucide MessageCircle icon here, which
                // doesn't read as "WhatsApp" at all. Now shows the same
                // WhatsAppIcon as the enabled state above — the brand icon
                // stays visible even when there's no WhatsApp number, only the
                // button itself is disabled.
                <button
                  disabled
                  className="w-full flex items-center justify-center gap-2 border border-white text-gray-500 text-[24px] font-medium py-2.5 rounded-[7px] cursor-not-allowed"
                >
                  <WhatsAppIcon size="w-6 h-6" /> -
                </button>
              )
            ) : (
              <NotAvailable icon={<WhatsAppIcon size="w-6 h-6" />} />
            )}

            {showMessage ? (
              <button
                onClick={handleMessage}
                disabled={openingChat}
                className="w-full flex items-center justify-center gap-2 border border-white hover:border-white/40 text-white hover:bg-white/5 text-[24px] font-medium py-2.5 rounded-[7px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {openingChat ? <Loader2 className="w-6 h-6 animate-spin" /> : <MessageIconImg className="w-6 h-6" />}
                {openingChat ? "Opening..." : "Message"}
              </button>
            ) : (
              <NotAvailable icon={<MessageIconImg className="w-6 h-6" />} />
            )}

            <RequestCallBackButton adName={ad.name} isOwnAd={false} className="text-[24px]" />
          </div>
        </div>
      )}

      {showAuthDialog && <AuthDialogPortal onClose={() => setShowAuthDialog(false)} />}
    </>
  )
}

// ── Auction Detail card — sits below Contact Seller in the sidebar. View
// (eye) opens the report for viewing in a new tab — routed through a doc
// viewer for Office formats since browsers can't render those natively.
// Download (download icon) always forces a real file download via a blob
// fetch, since the plain <a download> attribute is ignored cross-origin.
// Both icons are disabled/greyed out when no report is attached to the ad.
function AuctionDetailCard({ auctionReport, verified }: { auctionReport?: string; verified?: boolean }) {
  const hasReport = !!auctionReport
  const [showReport, setShowReport] = useState(false)

  return (
    <div className="bg-[#212123] rounded-[7px] p-6">
      <h3 className="text-[24px] font-medium text-white mb-5 flex items-center gap-2">
        <Gavel className="w-6 h-6" /> Auction Detail
      </h3>

      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-white">Auction Report</span>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowReport(true)}
            disabled={!hasReport}
            title={hasReport ? "View report" : "No report available"}
            className="text-gray-300 hover:text-[#FC7844] disabled:text-gray-600 disabled:cursor-not-allowed transition-colors"
          >
            <Eye className="w-[24px] h-[24px]" />
          </button>
          <button
            onClick={() => downloadAuctionReport(auctionReport)}
            disabled={!hasReport}
            title={hasReport ? "Download report" : "No report available"}
            className="text-gray-300 hover:text-[#FC7844] disabled:text-gray-600 disabled:cursor-not-allowed transition-colors"
          >
            <Download className="w-[24px] h-[24px]" />
          </button>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm font-semibold text-white">Auction Report Status</span>
        <img src={verified ? verifiedCar : unverifiedCar} alt={verified ? "Verified car" : "Unverified car"} className="h-[40px] w-auto" />
      </div>
      {showReport && auctionReport && (
        <AuctionReportDialog report={auctionReport} onClose={() => setShowReport(false)} />
      )}
    </div>
  )
}


function ETACard({ ad }: { ad: AdDetail }) {
  const daysRemaining = ad.eta ? getDaysRemaining(ad.eta) : "—"

  return (
    <div className="bg-[#212123] rounded-[7px] p-6">
      <h3 className="text-[24px] font-medium text-white mb-5 flex items-center gap-2">
        <img src={ETAIcon} alt="" className="h-7 w-7 object-contain" /> ETA
      </h3>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Status</span>
          {ad.vehicle_status ? (
            <span className="flex items-center gap-1.5 text-sm font-medium text-green-400">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block" />
              {ad.vehicle_status}
            </span>
          ) : (
            <span className="text-sm text-gray-500">—</span>
          )}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">ETA Date</span>
          <span className="text-sm font-medium text-white">{ad.eta || "—"}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Days Remaining</span>
          <span className="text-sm font-medium text-white">{daysRemaining}</span>
        </div>

        <div className="border-t border-white/10 my-1" />

        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Port of Departure</span>
          <span className="text-sm font-medium text-white">{ad.from_port || "—"}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">{ad.to_city ? "City of Arrival" : "Port of Arrival"}</span>
          <span className="text-sm font-medium text-white">{ad.to_city || ad.to_port || "—"}</span>
        </div>
      </div>

      <button className="mt-5 px-6 bg-white border border-white hover:border-[#FC7844] text-sm font-semibold text-black py-2.5 rounded-[7px] transition-colors">
        Track this Vehicle
      </button>
    </div>
  )
}



// ─────────────────────────────────────────────────────────────
// Page Component
// ─────────────────────────────────────────────────────────────
export default function AdDetailPage() {
  const { name } = useParams<{ name: string }>()
  const navigate = useNavigate()
  const addAd = useRecentlyWatched((s) => s.addAd)
  const hasTrackedView = useRef(false)
  const hideMeetSeller = useShouldHideMeetSeller()

  const { data: ad, isLoading, isError } = useAdDetail(name ?? "")

  const { data: sellerProfile } = useQuery<SellerProfile>({
    queryKey: ["seller-profile", ad?.user],
    queryFn: async (): Promise<SellerProfile> => {
      const res = await fetch(
        new URL(`/api/method/cars_on_ship.api.get_seller_profile?user=${encodeURIComponent(ad!.user)}`, BASE_URL).toString(),
        { credentials: "include", headers: { "X-Frappe-CSRF-Token": getCsrfToken() } }
      )
      const json = await res.json()
      return json.message as SellerProfile
    },
    enabled: !!ad?.user,
  })

  useEffect(() => {
    if (!name || hasTrackedView.current) return
    hasTrackedView.current = true
    incrementAdView(name).catch((err) => {
      console.error('Failed to record ad view:', err)
    })
  }, [name])

  const { data: distanceData } = useBuyerDistance(name ?? "", !!name)

  useEffect(() => {
    if (ad && name) addAd(name)
  }, [ad, name, addAd])

  if (isLoading) return <Skeleton />
  if (isError || !ad) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="mb-4 text-sm text-gray-500">Failed to load vehicle details.</p>
          <button onClick={() => navigate(-1)} className="text-[#FC7844] hover:underline text-sm">← Go back</button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#efefef] ">
      <ImageGallery images={exteriorFirstUrls(ad.attachments, ad.images)} onBack={() => navigate(-1)} ad={ad} />

      <div className="px-4 py-8 mx-auto max-w-none lg:w-[76%]">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">

          {/* ── Left column ── */}
          <div className="space-y-6 lg:col-span-2">
            <TitlePriceCard ad={ad} distanceKm={distanceData?.distance_km} />

            <div className="bg-white rounded-[7px] overflow-hidden">
              <MakeOfferForm ad={ad} />
            </div>

            <OverviewCard ad={ad} />
            <DescriptionCard description={ad.description} />
            <VehicleHistoryCard role="Guest" />
            <AdQuestionsCard ad={ad} />
            {!hideMeetSeller && (
              <MeetTheSellerCard sellerProfile={sellerProfile} ad={ad} />
            )}
            <FeaturesCard features={ad.features} />
          </div>

          {/* ── Right sidebar ── */}
          <div className="space-y-6">
            <ContactSellerCard sellerProfile={sellerProfile} ad={ad} />
            <AuctionDetailCard auctionReport={ad.auction_report} verified={Number(ad.verified_auction_sheet) === 1} />
            <ETACard ad={ad} />
            <ImporterInformationCard
              sellerProfile={sellerProfile}
              sellerUser={ad.user}
              location={[ad.to_city, ad.to_country].filter(Boolean).join(", ")}
            />
          </div>

        </div>
      </div>
    </div>
  )
}