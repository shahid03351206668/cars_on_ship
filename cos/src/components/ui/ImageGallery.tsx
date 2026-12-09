// ImageGallery.tsx
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Images, Share2, Heart, Eye, Pencil,
  // ChevronLeft, ChevronRight
 } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import GalleryModal from '../ui/GalleryModal'
import { useAuthStore } from '../../store/auth'
import { fetchAPIAuthPost, fetchFavoriteAds, type FavoriteAdResponse } from '../../api/vehicles'
import AuthDialog from './AuthDialog'
import { formatCount } from '../../lib/formatCount'

interface ImageGalleryProps {
  images: string[]
  onBack: () => void
  showAuctionReport?: boolean
  onAuctionReportClick?: () => void
  fallbackImage?: string
  containerHeight?: number
  /** The ad name/slug used to navigate to the gallery page */
  adName?: string
  /** Text used when sharing (e.g. "2022 Toyota Corolla") */
  shareText?: string
  galleryBasePath?: string
  /** Shown as an eye chip next to the Gallery button when provided. */
  viewCount?: number
  /** Shown as a number beside the heart when provided (seller view). */
  favouriteCount?: number
  /** The ad's owner — their own ad's heart is shown but can't be toggled. */
  adOwner?: string
  /** Seller view: shows an "Edit Ad" button that calls this. */
  onEdit?: () => void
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

function WhatsAppIcon({ size = 'w-4 h-4' }: { size?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${size} fill-[#25D366]`} xmlns="http://www.w3.org/2000/svg">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.115.549 4.1 1.508 5.832L.057 23.885a.5.5 0 0 0 .611.612l6.098-1.465A11.955 11.955 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 0 1-5.006-1.369l-.36-.214-3.724.895.924-3.63-.234-.373A9.818 9.818 0 0 1 2.182 12C2.182 6.57 6.57 2.182 12 2.182c5.43 0 9.818 4.388 9.818 9.818 0 5.43-4.388 9.818-9.818 9.818z" />
    </svg>
  )
}

export default function ImageGallery({
  images,
  onBack,
  showAuctionReport = true,
  onAuctionReportClick,
  // No longer defaults to a stock photo — if the caller doesn't pass an
  // explicit fallbackImage, "no images" now renders a proper empty-state
  // placeholder instead of a random car pulled from Unsplash.
  fallbackImage,
  containerHeight = 340,
  adName,
  shareText: shareTextProp,
  galleryBasePath = '/buyer/car',
  viewCount,
  onEdit,
  favouriteCount,
  adOwner,
}: ImageGalleryProps) {
  const navigate = useNavigate()
  const [active, setActive] = useState(0)
  const [galleryMode, setGalleryMode] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [showAuthDialog, setShowAuthDialog] = useState(false)

  // Both Buyer and Sales User accounts can favorite an ad — only an actual
  // guest (never logged in) should see the login dialog. `hasHydrated`
  // tracks whether the persisted auth state has actually finished loading
  // from storage yet; without waiting for it, a click right after page
  // load/navigation can catch `isAuthenticated` still at its default
  // `false` even though the user is genuinely logged in, which is what
  // caused the login popup to appear intermittently.
  const { isAuthenticated, hasHydrated, user } = useAuthStore()
  const isOwnAd = !!adOwner && !!user?.name && adOwner === user.name
  const queryClient = useQueryClient()

  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ['favoriteAds'],
    queryFn: fetchFavoriteAds,
    enabled: isAuthenticated,
    staleTime: 1000 * 60 * 5,
  })
  const isFavorite = isAuthenticated && !!adName && favoriteAds.some((f) => f.ad === adName)

  const { mutate: toggleFavorite, isPending: isFavoritePending } = useMutation({
    mutationFn: async () => {
      if (!adName) throw new Error('No ad specified')
      return fetchAPIAuthPost('cars_on_ship.api.toggle_favorite', { ad: adName })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['favoriteAds'] })
      queryClient.invalidateQueries({ queryKey: ['favoriteAdsCount'] })
      queryClient.invalidateQueries({ queryKey: ['ad-detail', adName] })
    },
  })

  const handleHeartClick = () => {
    if (!adName || isOwnAd) return
    if (!hasHydrated) return
    if (!isAuthenticated) { setShowAuthDialog(true); return }
    if (isFavoritePending) return
    toggleFavorite()
  }

  const shareUrl = window.location.href
  const shareText = shareTextProp || ''
  // Built with string concatenation instead of a nested template literal
  // (a nested backtick expression is easy to mangle in copy/paste).
  const whatsappShareUrl = 'https://wa.me/?text=' + encodeURIComponent(shareText + ' ' + shareUrl)
  const facebookShareUrl = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(shareUrl)
  const twitterShareUrl = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText) + '&url=' + encodeURIComponent(shareUrl)

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast.success('Link copied')
    } catch {
      toast.error('Could not copy link')
    }
    setShareOpen(false)
  }

  // hasImages drives which state renders below — real photos, or the
  // "No images available" placeholder. fallbackImage (if a caller
  // explicitly passes one) is treated as a real image and only used when
  // there are genuinely zero photos; otherwise the icon placeholder shows.
  const hasImages = images.length > 0
  const imgs = hasImages ? images : (fallbackImage ? [fallbackImage] : [])

  const prev = () => setActive((a) => (a === 0 ? imgs.length - 1 : a - 1))
  const next = () => setActive((a) => (a === imgs.length - 1 ? 0 : a + 1))

  const hasMore = imgs.length > 5
  const remainingCount = imgs.length - 5

  /** Navigate to the dedicated gallery page if adName is known; else fall back to modal */
  const handleGalleryClick = () => {
    if (!imgs.length) return
    if (adName) {
      navigate(`${galleryBasePath}/${adName}/gallery`)
    } else {
      setGalleryMode(true)
    }
  }

  return (
    <>
      {/* Modal — still used when an individual image is clicked inside this component */}
      {galleryMode && (
        <GalleryModal
          imgs={imgs}
          active={active}
          onClose={() => setGalleryMode(false)}
          onSelect={setActive}
          onPrev={prev}
          onNext={next}
        />
      )}

      <div className="w-full bg-[#F4F4F4]">
        <div className="px-1 mx-auto max-w-7xl">

          {/* ── Toolbar ── */}
          <div className="flex items-center justify-between py-3">
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to result
            </button>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {showAuctionReport && (
                <button
                  onClick={onAuctionReportClick}
                  className="bg-white hover:bg-gray-100 text-black text-[15px] font-medium px-5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                >
                  Auction Report
                </button>
              )}
              {onEdit && (
                <button
                  onClick={onEdit}
                  className="flex items-center gap-1.5 bg-white hover:bg-gray-100 text-black text-[15px] font-medium px-5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Ad
                </button>
              )}
              {/* Gallery button — disabled when there's nothing to show,
                  instead of navigating to an empty gallery page. */}
              <button
                onClick={handleGalleryClick}
                disabled={!imgs.length}
                className="flex items-center gap-1.5 bg-white hover:bg-gray-100 text-black text-[15px] font-medium px-5 py-1.5 rounded-lg transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                <Images className="w-3.5 h-3.5" />
                Gallery
              </button>

              {viewCount !== undefined && (
                <div
                  className="flex items-center gap-1.5 bg-white text-black text-[14px] font-medium px-4 py-1.5 rounded-lg whitespace-nowrap"
                  title={`${viewCount.toLocaleString()} views`}
                >
                  <Eye className="w-3.5 h-3.5" strokeWidth={2.5} />
                  {formatCount(viewCount)}
                </div>
              )}

              {/* Share button + dropdown */}
              <div className="relative">
                <button
                  onClick={() => setShareOpen((s) => !s)}
                  className="p-1.5 text-black bg-white border border-gray-300 rounded-lg shadow-sm hover:bg-gray-50"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                {shareOpen && (
                  <div
                    className="absolute right-0 z-20 mt-2 bg-white rounded-[7px] shadow-xl overflow-hidden w-44"
                    onMouseLeave={() => setShareOpen(false)}
                  >
                    <a
                      href={whatsappShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      <WhatsAppIcon size="w-4 h-4" /> WhatsApp
                    </a>
                    <a
                      href={facebookShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      Facebook
                    </a>
                    <a
                      href={twitterShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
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

              {/* Heart / favorite toggle */}
              <button
                onClick={handleHeartClick}
                disabled={isFavoritePending || isOwnAd}
                title={isOwnAd ? "You can't favourite your own listing" : undefined}
                className={`flex items-center gap-1.5 p-1.5 text-black bg-white border border-gray-300 rounded-lg shadow-sm disabled:cursor-default ${
                  isOwnAd ? "" : "hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                }`}
              >
                {favouriteCount !== undefined && (
                  <span className="pl-1 text-[14px] font-medium">{formatCount(favouriteCount)}</span>
                )}
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
              </button>
            </div>
          </div>

          {/* ── Image Grid ── */}
          <div
            className="relative overflow-hidden rounded-lg"
            style={{ height: `${containerHeight}px` }}
          >

            {/* Empty state — no real images and no explicit fallbackImage.
                Same icon-based placeholder pattern used in AdDetailPage's
                gallery, instead of a random stock photo standing in for a
                real picture of the car. */}
            {imgs.length === 0 && (
              <div className="w-full h-full bg-[#111] flex flex-col items-center justify-center text-gray-500 select-none rounded-xl">
                <svg viewBox="0 0 120 60" className="w-32 h-16 opacity-20" fill="currentColor">
                  <path d="M110 38H10a4 4 0 0 1-4-4v-4l10-14a6 6 0 0 1 5-2.5h58a6 6 0 0 1 5 2.5l10 14v4a4 4 0 0 1-4 4z" />
                  <circle cx="28" cy="42" r="8" fill="#333" stroke="currentColor" strokeWidth="2" />
                  <circle cx="92" cy="42" r="8" fill="#333" stroke="currentColor" strokeWidth="2" />
                </svg>
                <p className="mt-3 text-sm">No images available</p>
              </div>
            )}

            {/* 1 image */}
            {imgs.length === 1 && (
              <div
                className="w-full h-full bg-[#111] flex items-center justify-center cursor-pointer rounded-xl overflow-hidden"
                onClick={() => { setActive(0); setGalleryMode(true) }}
              >
                <img src={imgs[0]} alt="" className="object-contain max-w-full max-h-full" />
              </div>
            )}

            {/* 2 images */}
            {imgs.length === 2 && (
              <div className="flex h-full gap-1">
                <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(0); setGalleryMode(true) }}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                </div>
                <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(1); setGalleryMode(true) }}>
                  <img src={imgs[1]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                </div>
              </div>
            )}

            {/* 3 images */}
            {imgs.length === 3 && (
              <div className="flex h-full gap-1">
                <div className="overflow-hidden rounded-xl cursor-pointer" style={{ flex: '0 0 60%' }} onClick={() => { setActive(0); setGalleryMode(true) }}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(1); setGalleryMode(true) }}>
                    <img src={imgs[1]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                  </div>
                  <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(2); setGalleryMode(true) }}>
                    <img src={imgs[2]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                  </div>
                </div>
              </div>
            )}

            {/* 4 images */}
            {imgs.length === 4 && (
              <div className="flex h-full gap-1">
                <div className="overflow-hidden rounded-xl cursor-pointer" style={{ flex: '0 0 60%' }} onClick={() => { setActive(0); setGalleryMode(true) }}>
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                </div>
                <div className="flex flex-col flex-1 gap-1">
                  <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(1); setGalleryMode(true) }}>
                    <img src={imgs[1]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                  </div>
                  <div className="flex flex-1 gap-1">
                    <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(2); setGalleryMode(true) }}>
                      <img src={imgs[2]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                    </div>
                    <div className="flex-1 overflow-hidden rounded-xl cursor-pointer" onClick={() => { setActive(3); setGalleryMode(true) }}>
                      <img src={imgs[3]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 5+ images */}
            {imgs.length >= 5 && (
              <div className="flex h-full gap-1">
                <div
                  className="relative overflow-hidden rounded-xl cursor-pointer"
                  style={{ flex: '0 0 55%' }}
                  onClick={() => { setActive(0); setGalleryMode(true) }}
                >
                  <img src={imgs[0]} alt="" className="object-cover w-full h-full hover:brightness-90 transition-all" />
                </div>
                <div className="grid flex-1 grid-cols-2 grid-rows-2 gap-1">
                  {[1, 2, 3, 4].map((idx) => {
                    const isLast = idx === 4
                    const showOverlay = isLast && hasMore
                    return (
                      <div
                        key={idx}
                        className="relative overflow-hidden rounded-xl cursor-pointer"
                        onClick={() => { setActive(idx); setGalleryMode(true) }}
                      >
                        <img
                          src={imgs[idx]}
                          alt=""
                          className="object-cover w-full h-full hover:brightness-90 transition-all"
                        />
                        {showOverlay && (
                          <div
                            className="absolute inset-0 flex items-center justify-center bg-black/60 hover:bg-black/50 transition-colors rounded-xl"
                            onClick={(e) => { e.stopPropagation(); handleGalleryClick() }}
                          >
                            <span className="flex items-center gap-1.5 text-sm font-semibold text-white bg-black/40 px-3 py-1.5 rounded">
                              +{remainingCount} more
                            </span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            {/* Prev / Next arrows */}
            {/* {imgs.length > 1 && (
              <>
                <button
                  onClick={prev}
                  className="absolute z-10 flex items-center justify-center w-8 h-8 text-white transition-colors -translate-y-1/2 rounded-full left-3 top-1/2 bg-black/50 hover:bg-black/70"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={next}
                  className="absolute z-10 flex items-center justify-center w-8 h-8 text-white transition-colors -translate-y-1/2 rounded-full right-3 top-1/2 bg-black/50 hover:bg-black/70"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )} */}
          </div>
        </div>
      </div>

      {showAuthDialog && <AuthDialogPortal onClose={() => setShowAuthDialog(false)} />}
    </>
  )
}