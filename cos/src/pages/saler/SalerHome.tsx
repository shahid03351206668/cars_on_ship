import { Loader2 } from 'lucide-react'
import ListPagination from "@/components/ui/ListPagination"
import { usePagedItems } from "@/hooks/usePagedItems"
import { useNavigate, useLocation } from 'react-router-dom'
import { useUserwiseAds } from "../../hooks/useVehicles"
import { useState, useEffect, useMemo } from "react"
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAPIAuthPost } from '@/api/vehicles'
import { CarCard } from "../../components/ui/CarCard"
import type { Ad } from "@/api/vehicles"
import { getExpiredBadge } from "@/api/adLifecycle"
import type { ParsedVehicleSearch } from "@/lib/parseVehicleSearch"
import { useSavedSpot, useListSpot } from "@/lib/listSpot"
import myTracking from "../../assets/icons/MyTracking.svg"
import Mail from "../../assets/icons/Mail.svg"
import Offers from "../../assets/icons/Offers.svg"
import WalletBalance from "../../assets/icons/WalletBalance.svg"

// ─── Types ────────────────────────────────────────────────────
interface SellerOffersCount { total: number }
interface SellerMessageStats { read: number; unread: number }

type HeaderSearchFilter = Omit<ParsedVehicleSearch, "reset">

type FilterType = 'All Cars' | 'Sold' | 'Unsold' | 'Cars with Offers' | 'No Offers Yet' | 'My Other Cars'
const CAR_FILTERS: FilterType[] = ['All Cars', 'Sold', 'Unsold', 'Cars with Offers', 'No Offers Yet', 'My Other Cars']

// ─── API hooks ────────────────────────────────────────────────
function useSellerOffersCount() {
  return useQuery<SellerOffersCount>({
    queryKey: ['seller-offers-count'],
    queryFn: async () => {
      const res = await fetchAPIAuthPost('cars_on_ship.api.get_seller_offers_count', {})
      return res as SellerOffersCount
    },
    staleTime: 1000 * 60 * 2,
  })
}

function useSellerMessageStats() {
  const queryClient = useQueryClient()

  useEffect(() => {
    const refetch = () => {
      queryClient.invalidateQueries({ queryKey: ['seller-message-stats'] })
    }
    window.addEventListener('chatMessage', refetch)
    window.addEventListener('roomMarkedRead', refetch)
    return () => {
      window.removeEventListener('chatMessage', refetch)
      window.removeEventListener('roomMarkedRead', refetch)
    }
  }, [queryClient])

  return useQuery<SellerMessageStats>({
    queryKey: ['seller-message-stats'],
    queryFn: async () => {
      const res = await fetchAPIAuthPost('cars_on_ship.api.get_seller_message_stats', {})
      return res as SellerMessageStats
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
}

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

// ─── Stat skeleton ────────────────────────────────────────────
function StatSkeleton() {
  return <div className="h-8 w-16 bg-gray-100 rounded animate-pulse" />
}

// ─── Main ─────────────────────────────────────────────────────
export default function SalerHome() {
  const navigate = useNavigate()
  const location = useLocation()
  // Back from a car: the tab, search and page come back as they were (see lib/listSpot).
  const saved = useSavedSpot<{ activeFilter: FilterType; searchFilter: HeaderSearchFilter | null; page: number }>('seller-home')
  const [activeFilter, setActiveFilter] = useState<FilterType>(saved?.extra?.activeFilter ?? 'All Cars')

  // ── Header search consumption ───────────────────────────────────────────
  // The Header's search bar parses free text like "honda city" or
  // "land cruiser 2001" into { make, model, yearFrom, yearTo } and
  // navigates here with that object in router state. The seller dashboard
  // has no AdvancedSearchPanel/API filter params, so this just filters
  // the seller's own already-loaded ads client-side.
  const [searchFilter, setSearchFilter] = useState<HeaderSearchFilter | null>(saved?.extra?.searchFilter ?? null)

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
  const { data: offersData, isLoading: offersLoading } = useSellerOffersCount()
  const { data: msgStats, isLoading: msgLoading } = useSellerMessageStats()
  const { data: adsWithOffers } = useSellerAdsWithOffers()

  const atSea = cars?.filter(c => c.vehicle_status?.toLowerCase() === 'at sea').length ?? 0
  const landed = cars?.filter(c => c.vehicle_status?.toLowerCase() === 'landed').length ?? 0

  const filteredCars = useMemo(() => {
    if (!cars) return []

    let result = cars
    switch (activeFilter) {
      case 'Sold':             result = cars.filter(c => c.sold === 1); break
      case 'My Other Cars':    result = cars.filter(c => c.personal_car === 1); break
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
    12,
    saved?.extra?.page
  )

  const { onClickCapture: rememberSpot } = useListSpot({
    id: 'seller-home',
    saved,
    ready: !isLoading && !!cars,
    extra: () => ({ activeFilter, searchFilter, page }),
  })

  return (
    <div className="max-w-none space-y-6 mx-auto">
      {/* ── Current Status ── */}
      <div>

        {/* Was a flat `grid-cols-4` at every screen size — 4 cards each
            with a fixed h-[200px] crushed into ~85px-wide columns on a
            phone. Stacked below `xs` (480px), 2-up from xs, 4-up from lg
            (1024px) where there's genuinely enough room for all four. */}
        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-4">

          {/* Offers */}
          <div
            onClick={() => navigate('/seller/offers')}
            className="flex flex-col gap-2 p-4 bg-white border rounded-[18px] border-border justify-between h-[200px] cursor-pointer transition-shadow hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
          >
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-[47px] h-[47px] bg-[#F4F4F4] rounded-xl shrink-0">
                <img src={Offers} alt="offer" />
              </div>
              <span className="text-[14px] text-muted-foreground font-semibold">Offers</span>
            </div>
            <div className='flex justify-between'>
              <div className="mt-1 font-semibold">
                {offersLoading ? <StatSkeleton /> : (
                  <div className="text-[30px] font-bold text-foreground leading-none">
                    {offersData?.total ?? 0}
                  </div>
                )}
                <div className="text-[14px] text-muted-foreground font-semibold mt-1">Offers Received</div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); navigate('/seller/offers') }}
                className="mt-auto self-start px-4 py-2 text-[10px] rounded-lg bg-[#FC7844] text-white hover:bg-[#e04e1e] transition-colors whitespace-nowrap"
              >
                View all offers
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            onClick={() => navigate('/seller/messages')}
            className="flex flex-col gap-2 p-4 bg-white border rounded-[18px] border-border justify-between h-[200px] cursor-pointer transition-shadow hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
          >
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-[47px] h-[47px] bg-[#F4F4F4] rounded-xl shrink-0">
                <img src={Mail} alt="mail" />
              </div>
              <span className="text-[14px] font-semibold text-muted-foreground">Messages</span>
            </div>
            <table className='w-full'>
              <tbody>
                <tr>
                  <td className="w-1/2">
                    <div>
                      {msgLoading ? <StatSkeleton /> : (
                        <div className="text-[30px] font-bold text-foreground leading-none">
                          {msgStats?.read ?? 0}
                        </div>
                      )}
                      <div className="text-[14px] font-semibold text-muted-foreground mt-1">Read</div>
                    </div>
                  </td>
                  <td className="border-l-[1px] border-[#E3E3E3]">
                    <div className='pl-[15px]'>
                      {msgLoading ? <StatSkeleton /> : (
                        <div className="text-[30px] font-bold text-[#FF5722] leading-none">
                          {msgStats?.unread ?? 0}
                        </div>
                      )}
                      <div className="text-[14px] font-semibold text-muted-foreground mt-1">Unread</div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* My Tracking */}
          <div
            onClick={() => navigate('/seller/tracking')}
            className="flex flex-col gap-2 p-4 bg-white border rounded-[18px] border-border justify-between cursor-pointer transition-shadow hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
          >
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-[47px] h-[47px] bg-[#F4F4F4] rounded-xl shrink-0">
                <img src={myTracking} alt="tracking" />
              </div>
              <span className="text-[14px] text-muted-foreground font-medium">My Tracking</span>
            </div>
            <table className='w-full'>
              <tbody>
                <tr>
                  <td className="w-1/2">
                    <div className='pl-[15px]'>
                      {isLoading ? <StatSkeleton /> : (
                        <div className="text-[30px] font-bold text-foreground leading-none">{atSea}</div>
                      )}
                      <div className="text-[14px] font-semibold text-muted-foreground mt-1">Cars At Sea</div>
                    </div>
                  </td>
                  <td className="border-l-[1px] border-[#E3E3E3]">
                    <div className='pl-[15px]'>
                      {isLoading ? <StatSkeleton /> : (
                        <div className="text-[30px] font-bold text-foreground leading-none">{landed}</div>
                      )}
                      <div className="text-[14px] font-semibold text-muted-foreground mt-1">Cars Landed</div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Wallet Balance */}
          <div
            onClick={() => navigate('/seller/wallet')}
            className="flex flex-col gap-2 p-4 bg-white border rounded-[18px] border-border justify-between h-[200px] cursor-pointer transition-shadow hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
          >
            <div className="flex items-center gap-2">
              <div className="flex items-center justify-center w-[47px] h-[47px] bg-[#F4F4F4] rounded-xl shrink-0">
                <img src={WalletBalance} alt="walletbalance" />
              </div>
              <span className="text-[14px] text-muted-foreground font-semibold">Wallet Balance</span>
            </div>
            <div className="mt-1">
              <div className="text-[30px] font-bold text-foreground leading-none">PKR 0</div>
              <div className="text-[14px] text-muted-foreground mt-1 font-semibold">Available Balance</div>
            </div>
          </div>

        </div>
      </div>

      {/* ── My Cars ── */}
      <div>
        {/* Was `flex items-end justify-between` with the filter pill row
            (`flex items-center gap-1.5`, no wrap, no scroll) — 5 fairly
            wide buttons had nowhere to go on a phone and would force the
            page to overflow horizontally. Header now stacks title above
            filters on mobile; the filter row itself becomes a horizontally
            scrollable strip, same pattern as the tabs row in BuyerHome
            (min-w-0 cascade + overflow-x-auto + hidden scrollbar) rather
            than introducing a different pattern for the same kind of UI. */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-3 mt-10 min-w-0">
          <h2 className="text-[18px] font-medium text-foreground shrink-0">My Cars</h2>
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
                : `No cars match "${activeFilter}".`}
          </div>
        )}

        {!isLoading && !isError && filteredCars.length > 0 && (
          // Was also a flat `grid-cols-4` — same fix as the stats grid
          // above, following the exact column progression already used
          // for car grids elsewhere in the app (BuyerHome's CarGrid).
          <div onClickCapture={rememberSpot} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {pageCars.map((car) => (
              <div key={car.name} data-ad-name={car.name} className="contents">
                <CarCard
                  car={car as Ad}
                  isFavorite={false}
                  onFavoriteToggle={() => {}}
                  isLoading={false}
                  showMessageButton={false}
                  showEditButton={true}
                  cardLinkPath={`/seller/car/${car.name}`}
                  editPath={`/seller/addcar?edit=${encodeURIComponent(car.name)}`}
                  lifecycle={getExpiredBadge(car)}
                />
              </div>
            ))}
          </div>
        )}

        {!isLoading && !isError && (
          <ListPagination currentPage={page} totalPages={totalPages} onChange={setPage} />
        )}
      </div>
    </div>
  )
}