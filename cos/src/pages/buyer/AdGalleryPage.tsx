// AdGalleryPage.tsx
import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, AlertCircle } from 'lucide-react'
import { useAdDetail } from '../../hooks/useVehicles'
import GalleryModal from '../../components/ui/GalleryModal'

// ─── Types ────────────────────────────────────────────────────────────────────

type FilterTab = 'All' | 'Exterior' | 'Interior'

interface AdImage {
  url: string
  image_type?: 'Exterior' | 'Interior'
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * The car data may expose images as plain string[] (legacy) or as objects
 * with { image, image_type } from the child table. Normalise both shapes.
 */
function normaliseImages(car: unknown): AdImage[] {
  const c = car as { attachments?: unknown; images?: unknown }
  // New shape: car.attachments is an array of child-table rows
  if (Array.isArray(c.attachments) && c.attachments.length > 0) {
    return (c.attachments as Array<{ image?: string; image_type?: string }>)
      .filter((row) => !!row.image)
      .map((row) => ({
        url: row.image as string,
        image_type: (row.image_type as 'Exterior' | 'Interior') ?? undefined,
      }))
      .sort(sortExteriorFirst)
  }

  // Legacy shape: car.images is a plain string[]
  if (Array.isArray(c.images) && c.images.length > 0) {
    return (c.images as string[]).map((url) => ({ url }))
  }

  return []
}

// The "All" filter should always show exterior shots before interior ones,
// but the child table's own row order (whatever the seller uploaded first)
// doesn't guarantee that. Stable sort keeps every other ordering — interior
// vs. interior, interior vs. untyped legacy rows — untouched.
function sortExteriorFirst(a: AdImage, b: AdImage): number {
  if (a.image_type === b.image_type) return 0
  if (a.image_type === 'Exterior') return -1
  if (b.image_type === 'Exterior') return 1
  return 0
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdGalleryPage() {
  const { name } = useParams<{ name: string }>()
  const navigate = useNavigate()

  const [activeFilter, setActiveFilter] = useState<FilterTab>('All')
  const [modalIndex, setModalIndex] = useState<number | null>(null)

  const { data: car, isLoading, error } = useAdDetail(name || '')

  // ── Derived data ───────────────────────────────────────────────────────────

  const allImages: AdImage[] = car ? normaliseImages(car as unknown) : []


  const filteredImages: AdImage[] =
    activeFilter === 'All'
      ? allImages
      : allImages.filter((img) => img.image_type === activeFilter)

  // Index within the full allImages array for the modal (so navigation is consistent)
  const openModal = (filteredIdx: number) => {
    const url = filteredImages[filteredIdx].url
    const globalIdx = allImages.findIndex((img) => img.url === url)
    setModalIndex(globalIdx >= 0 ? globalIdx : filteredIdx)
  }

  const carTitle = car
    ? `${car.year} ${car.make} ${car.model}${car.variant ? ` ${car.variant}` : ''}`
    : ''

  // ── Loading / error ────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#efefef]">
        <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
      </div>
    )
  }

  if (error || !car) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#efefef] px-4">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <p className="text-gray-600">Gallery not available</p>
          <button
            onClick={() => navigate(-1)}
            className="mt-4 px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600"
          >
            Go Back
          </button>
        </div>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Modal — opens on individual image click, uses full allImages array */}
      {modalIndex !== null && (
        <GalleryModal
          imgs={allImages.map((img) => img.url)}
          active={modalIndex}
          onClose={() => setModalIndex(null)}
          onSelect={setModalIndex}
          onPrev={() => setModalIndex((i) => (i === null || i === 0 ? allImages.length - 1 : i - 1))}
          onNext={() => setModalIndex((i) => (i === null ? 0 : (i + 1) % allImages.length))}
        />
      )}

      <div className="min-h-screen bg-[#F4F4F4] overflow-x-hidden">
        <div className="max-w-none">

          {/* ── Header bar ──
              flex-col on mobile so the title never has to squeeze into the
              same row as the back button (that's what caused the overlap-
              risk on narrow screens); flex-row again from sm up, matching
              the original design once there's enough width.
              min-w-0 + truncate on the title so a long car name can't force
              the header wider than the viewport either. */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 mb-4 sm:mb-6">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to listing
            </button>

            <div className="text-left sm:text-right min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-gray-900 leading-tight truncate">
                {carTitle}
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                {allImages.length} photo{allImages.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>

          {/* ── Filter tabs — always visible ──
              overflow-x-auto + scrollbar hidden as a safety net: if the
              container (3 tabs + counts) ever exceeds a very narrow
              viewport, it scrolls instead of overflowing the page. */}
          <div className="flex items-center gap-1 mb-4 sm:mb-6 bg-white rounded-xl p-1 w-fit max-w-full overflow-x-auto shadow-sm [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {(['All', 'Exterior', 'Interior'] as FilterTab[]).map((tab) => {
              const count =
                tab === 'All'
                  ? allImages.length
                  : allImages.filter((img) => img.image_type === tab).length
              return (
                <button
                  key={tab}
                  onClick={() => setActiveFilter(tab)}
                  className={`shrink-0 whitespace-nowrap px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                    activeFilter === tab
                      ? 'bg-[#212123] text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  {tab}
                  <span
                    className={`ml-1.5 text-[11px] sm:text-xs font-normal ${
                      activeFilter === tab ? 'text-gray-300' : 'text-gray-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* ── Empty state ── */}
          {filteredImages.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 sm:py-24 text-gray-400 px-4 text-center">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60" className="w-32 h-16 sm:w-40 sm:h-20 opacity-20 mb-4" fill="currentColor">
                <path d="M110 38H10a4 4 0 0 1-4-4v-4l10-14a6 6 0 0 1 5-2.5h58a6 6 0 0 1 5 2.5l10 14v4a4 4 0 0 1-4 4z" />
                <circle cx="28" cy="42" r="8" className="fill-gray-200" stroke="currentColor" strokeWidth="2" />
                <circle cx="92" cy="42" r="8" className="fill-gray-200" stroke="currentColor" strokeWidth="2" />
              </svg>
              <p className="text-sm font-medium">No {activeFilter !== 'All' ? activeFilter.toLowerCase() : ''} images available</p>
            </div>
          )}

          {/* ── Gallery grid ── */}
          {filteredImages.length > 0 && (
            <GalleryGrid images={filteredImages} onImageClick={openModal} />
          )}
        </div>
      </div>
    </>
  )
}

// ─── Gallery Grid ─────────────────────────────────────────────────────────────
/**
 * Layout mirrors the reference design:
 *   - 1 image  → full-width hero only
 *   - 2 images → two equal columns on sm+, single stacked column on the
 *                smallest phones (< 640px) so each photo stays legible
 *                instead of being squeezed to ~150px wide
 *   - 3+       → full-width hero, then remaining images in rows of 2 on
 *                sm+, single column below that
 *
 * Every image keeps a consistent aspect ratio (16/9 for hero, 4/3 for pairs)
 * so the layout never breaks regardless of image count (1–25+) or screen size.
 */
function GalleryGrid({
  images,
  onImageClick,
}: {
  images: AdImage[]
  onImageClick: (index: number) => void
}) {
  const count = images.length

  // ── 1 image — single full-width hero ──────────────────────────────────────
  if (count === 1) {
    return (
      <div
        className="w-full overflow-hidden rounded-xl cursor-pointer"
        style={{ aspectRatio: '16/9' }}
        onClick={() => onImageClick(0)}
      >
        <img
          src={images[0].url}
          alt=""
          className="w-full h-full object-cover hover:brightness-95 transition-all"
        />
      </div>
    )
  }

  // ── 2 images — stacked on mobile, two equal-width columns from sm up ──────
  if (count === 2) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {images.map((img, i) => (
          <div
            key={i}
            className="overflow-hidden rounded-xl cursor-pointer"
            style={{ aspectRatio: '4/3' }}
            onClick={() => onImageClick(i)}
          >
            <img src={img.url} alt="" className="w-full h-full object-cover hover:brightness-95 transition-all" />
          </div>
        ))}
      </div>
    )
  }

  // ── 3+ images — hero then pairs ───────────────────────────────────────────
  const hero = images[0]
  const rest = images.slice(1)

  // Group remaining images into rows of 2
  const rows: AdImage[][] = []
  for (let i = 0; i < rest.length; i += 2) {
    rows.push(rest.slice(i, i + 2))
  }

  return (
    <div className="space-y-1.5">
      {/* Hero — full width, 16:9 */}
      <div
        className="w-full overflow-hidden rounded-xl cursor-pointer"
        style={{ aspectRatio: '16/9' }}
        onClick={() => onImageClick(0)}
      >
        <img
          src={hero.url}
          alt=""
          className="w-full h-full object-cover hover:brightness-95 transition-all"
        />
      </div>

      {/* Pairs — 1 column on mobile (each image gets a wide, legible 16:9
          slot), 2 equal columns from sm up (or 1 full-width if the last
          row only has a single leftover image, same as before). */}
      {rows.map((row, rowIdx) => (
        <div
          key={rowIdx}
          className={`grid gap-1.5 grid-cols-1 ${row.length === 2 ? 'sm:grid-cols-2' : ''}`}
        >
          {row.map((img, colIdx) => {
            const globalIdx = 1 + rowIdx * 2 + colIdx
            return (
              <div
                key={colIdx}
                className="overflow-hidden rounded-xl cursor-pointer"
                style={{ aspectRatio: row.length === 1 ? '16/9' : '4/3' }}
                onClick={() => onImageClick(globalIdx)}
              >
                <img
                  src={img.url}
                  alt=""
                  className="w-full h-full object-cover hover:brightness-95 transition-all"
                />
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}