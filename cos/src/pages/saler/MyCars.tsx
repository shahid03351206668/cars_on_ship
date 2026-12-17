import { CalendarClock, Loader2 } from 'lucide-react'
import ListPagination from "@/components/ui/ListPagination"
import { usePagedItems } from "@/hooks/usePagedItems"
import { createPortal } from 'react-dom'
import toast from 'react-hot-toast'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useUserwiseAds } from "../../hooks/useVehicles"
import { useState, useEffect, useMemo } from "react"
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAPIAuthPost } from '@/api/vehicles'
import { CarCard } from "../../components/ui/CarCard"
import type { Ad } from "@/api/vehicles"
import { getAdLifecycle, getExpiredBadge, renewAd, RENEW_DAYS, type AdLifecycleInfo } from "@/api/adLifecycle"
import type { ParsedVehicleSearch } from "@/lib/parseVehicleSearch"

// ─── Types ────────────────────────────────────────────────────
type HeaderSearchFilter = Omit<ParsedVehicleSearch, "reset">

type FilterType = 'All Cars' | 'Sold' | 'Expired' | 'Unsold' | 'Cars with Offers' | 'No Offers Yet' | 'My Other Cars'
const CAR_FILTERS: FilterType[] = ['All Cars', 'My Other Cars', 'Sold', 'Expired', 'Cars with Offers', 'No Offers Yet', 'Unsold']

// ─── API hooks ────────────────────────────────────────────────
// Only the hook the "Cars with Offers" / "No Offers Yet" filters actually
// depend on survives here — useSellerOffersCount and useSellerMessageStats
// backed the stat cards this page no longer renders, so they (and their
// StatSkeleton) were dropped along with those cards.
function useSellerAdsWithOffers() {
  return useQuery<Set<string>>({
    queryKey: ['seller-ads-with-offers'],
    queryFn: async () => {
      const res = await fetchAPIAuthPost('cars_on_ship.api.get_seller_ads_with_offers', {})
      return new Set(res as string[])
    },
    staleTime: 1000 * 60 * 2,
  })
}

// ─── Renew / relist confirmation ──────────────────────────────
export function RenewDialog({
  car,
  info,
  onClose,
  onDone,
}: {
  car: Ad
  info: AdLifecycleInfo
  onClose: () => void
  /** Called after a successful renew / relist (e.g. to refresh the page that opened the dialog). */
  onDone?: () => void
}) {
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const relist = info.kind === "expired"
  const accent = relist ? "bg-[#212123]" : "bg-[#3D53A0]"
  const title = [car.year, car.make, car.model].filter(Boolean).join(" ") || "this car"

  const confirm = async () => {
    if (saving) return
    setSaving(true)
    try {
      const res = await renewAd(car.name)
      await queryClient.invalidateQueries({ queryKey: ["userwise-ads"] })
      toast.success(`${relist ? "Car relisted" : "Listing renewed"} — live until ${res.expiry_date}`, { duration: 2500 })
      onDone?.()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={saving ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[400px] rounded-[20px] bg-white p-7 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${accent}`}>
          <CalendarClock className="h-7 w-7 text-white" strokeWidth={1.75} />
        </div>

        <h3 className="mt-5 text-[22px] font-semibold text-[#212123]">
          {relist ? "Relist this car?" : "Renew this listing?"}
        </h3>
        <p className="mt-2 text-[15px] leading-relaxed text-[#656565]">
          <span className="font-semibold text-[#212123]">{title}</span> will go live again for{" "}
          {RENEW_DAYS} more days.
        </p>

        <div className="mt-5 rounded-[12px] bg-[#F4F4F4] px-4 py-3 text-[14px] text-[#212123]">
          <div className="flex items-center justify-between">
            <span className="text-[#656565]">{relist ? "Expired on" : "Expires on"}</span>
            <span className="font-medium">{info.expiresOn}</span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-[#E4E4E4] pt-2">
            <span className="text-[#656565]">New expiry date</span>
            <span className="font-semibold">{info.newExpiry}</span>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-[48px] rounded-[10px] border border-[#D8D8D8] text-[16px] font-medium text-[#212123] hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={saving}
            className={`flex h-[48px] items-center justify-center gap-2 rounded-[10px] text-[16px] font-medium text-white hover:opacity-90 disabled:opacity-70 ${accent}`}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {relist ? "Yes, relist" : "Yes, renew"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// ─── Main ─────────────────────────────────────────────────────
export default function MyCars() {
  const location = useLocation()
  // /seller/mycars?filter=personal (from the profile page's "View All") opens
  // with the My Other Cars filter on.
  const [searchParams] = useSearchParams()
  const [activeFilter, setActiveFilter] = useState<FilterType>(
    searchParams.get('filter') === 'personal' ? 'My Other Cars' : 'All Cars'
  )
  const [renewTarget, setRenewTarget] = useState<{ car: Ad; info: AdLifecycleInfo } | null>(null)

  // ── Header search consumption ───────────────────────────────────────────
  // The Header's search bar parses free text like "honda city" or
  // "land cruiser 2001" into { make, model, yearFrom, yearTo } and
  // navigates here with that object in router state. This page has no
  // AdvancedSearchPanel/API filter params, so this just filters the
  // seller's own already-loaded ads client-side.
  const [searchFilter, setSearchFilter] = useState<HeaderSearchFilter | null>(null)

  useEffect(() => {
    const incoming = (location.state as { searchFilters?: (HeaderSearchFilter & { reset?: boolean }) } | null)?.searchFilters
    if (!incoming) return

    if (incoming.reset) {
      setSearchFilter(null)
    } else {
      const { reset: _reset, ...filterValues } = incoming
      setSearchFilter(filterValues)
    }
    setActiveFilter('All Cars')
    // Clear the router state so navigating back/forward doesn't keep
    // re-applying the same search.
    window.history.replaceState({}, document.title)
  }, [location.state])

  const { data: cars, isLoading, isError } = useUserwiseAds()
  const { data: adsWithOffers } = useSellerAdsWithOffers()

  const filteredCars = useMemo(() => {
    if (!cars) return []

    let result = cars
    switch (activeFilter) {
      case 'Sold':             result = cars.filter(c => c.sold === 1); break
      case 'My Other Cars':    result = cars.filter(c => c.personal_car === 1); break
      case 'Expired':          result = cars.filter(c => getAdLifecycle(c) !== null); break
      case 'Unsold':           result = cars.filter(c => c.sold !== 1); break
      case 'Cars with Offers': result = cars.filter(c => adsWithOffers?.has(c.name)); break
      case 'No Offers Yet':    result = cars.filter(c => !adsWithOffers?.has(c.name)); break
      case 'All Cars':
      default:                 result = cars
    }

    if (searchFilter) {
      result = result.filter((c) => {
        if (searchFilter.make && c.make?.toLowerCase() !== searchFilter.make.toLowerCase()) return false
        if (searchFilter.model && c.model?.toLowerCase() !== searchFilter.model.toLowerCase()) return false
        const carYear = c.year ? Number(c.year) : undefined
        if (searchFilter.yearFrom && carYear !== undefined && carYear < Number(searchFilter.yearFrom)) return false
        if (searchFilter.yearTo && carYear !== undefined && carYear > Number(searchFilter.yearTo)) return false
        return true
      })
    }

    return result
  }, [cars, activeFilter, adsWithOffers, searchFilter])

  const { pageItems: pageCars, page, totalPages, setPage } = usePagedItems(
    filteredCars,
    `${activeFilter}|${JSON.stringify(searchFilter)}`,
    12
  )

  return (
    <div className="max-w-none space-y-6 mx-auto">
      {/* ── My Cars ── */}
      <div>
        {/* Header stacks title above filters on mobile; the filter row
            itself is a horizontally scrollable strip, same pattern as the
            tabs row in BuyerHome (min-w-0 cascade + overflow-x-auto +
            hidden scrollbar) rather than introducing a different pattern
            for the same kind of UI. */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-end gap-3 mb-3 mt-3 min-w-0">
          <div
            className="
              flex items-center gap-1.5 min-w-0
              overflow-x-auto scroll-smooth
              [-webkit-overflow-scrolling:touch] overscroll-x-contain
              [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]
            "
          >
            {CAR_FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => setActiveFilter(f)}
                className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap px-6 h-[42px] text-[14px] leading-none font-medium rounded-[10px] transition-colors ${
                  activeFilter === f
                    ? 'bg-[#212123] text-white'
                    : 'bg-[#F4F4F4] border border-black text-muted-foreground hover:bg-muted'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {searchFilter && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-gray-500">
              Filtered by search: {[searchFilter.make, searchFilter.model, searchFilter.yearFrom].filter(Boolean).join(' ')}
            </span>
            <button
              onClick={() => setSearchFilter(null)}
              className="text-[11px] font-medium text-[#FC7844] hover:underline"
            >
              Clear search
            </button>
          </div>
        )}

        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">Loading your cars…</span>
          </div>
        )}

        {isError && (
          <div className="flex items-center justify-center py-16 text-sm text-red-500">
            Failed to load cars. Please try again.
          </div>
        )}

        {!isLoading && !isError && filteredCars.length === 0 && (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
            {activeFilter === 'All Cars' && !searchFilter
              ? "You haven't listed any cars yet."
              : searchFilter
                ? "No cars match your search."
                : activeFilter === 'Expired'
                  ? "No expired or soon-to-expire cars."
                  : `No cars match "${activeFilter}".`}
          </div>
        )}

        {!isLoading && !isError && filteredCars.length > 0 && (
          // Same column progression used for car grids elsewhere in the
          // app (BuyerHome's CarGrid).
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {pageCars.map((car) => {
              const info = activeFilter === 'Expired' ? getAdLifecycle(car) : null
              return (
              <CarCard
                key={car.name}
                car={car as Ad}
                isFavorite={false}
                onFavoriteToggle={() => {}}
                isLoading={false}
                showMessageButton={false}
                showEditButton={true}
                cardLinkPath={`/seller/car/${car.name}`}
                editPath={`/seller/addcar?edit=${encodeURIComponent(car.name)}`}
                lifecycle={
                  info
                    ? { ...info, onRenew: () => setRenewTarget({ car: car as Ad, info }) }
                    : getExpiredBadge(car)
                }
              />
              )
            })}
          </div>
        )}

        {!isLoading && !isError && (
          <ListPagination currentPage={page} totalPages={totalPages} onChange={setPage} />
        )}
      </div>

      {renewTarget && (
        <RenewDialog
          car={renewTarget.car}
          info={renewTarget.info}
          onClose={() => setRenewTarget(null)}
        />
      )}
    </div>
  )
}