import { useState, useCallback, useMemo, useEffect } from "react"
import { useNavigate, useSearchParams, useLocation } from "react-router-dom"
import { useOfferMoney } from "@/lib/useMoney"
import {
  Car, Clock, Heart, Eye, ChevronRight, ChevronLeft, ShoppingCart,
  SlidersHorizontal, X,
} from "lucide-react"
import { useAds, useCities } from "../../hooks/useVehicles"
import type { Ad } from "../../api/vehicles"
import {
  fetchAPIAuthPost,
  fetchFavoriteAds,
  getFavoriteAdsCount,
  getRequestedCarsCount,
  getAdsByIds,
  getSoldAds,
  type FavoriteAdResponse,
} from "../../api/vehicles"
import AdvancedSearchPanel, { type AdvancedFilters } from "../../components/AdvancedSearchPanel"
import CarFilterBar from "../../components/ui/CarFilterBar"
import { type CarFilters, applyCarFilters } from "../../lib/carFilters"
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query"
import { useRecentlyWatched } from "../../store/useRecentlyWatched"
import { CarCard } from "../../components/ui/CarCard"
import CarsInTransit from "../../assets/icons/CarsInTransit.svg"
import MyFavoriteCars from "../../assets/icons/MyFavoriteCars.svg"
import MyRequestedCars from "../../assets/icons/MyRequestedCars.svg"
import { useOffersByStatus } from "../../api/useoffer"
import { cancelOffer } from "../../hooks/useVehicles"
import { SearchableSelectField } from "@/components/ui/Searchableselectfield"
import toast from "react-hot-toast"

// ─── Static Data ───────────────────────────────────────────

const CONTENT_TABS = ["Latest Cars", "Recently Watched", "Favorite Cars", "Sold Cars"] as const
type ContentTab = typeof CONTENT_TABS[number]

type ActiveFilter = ContentTab | "City"

// ─── Active Deal Card (left column, top) ───────────────────

function ActiveDealCard() {
  const offerMoney = useOfferMoney()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [confirmCancel, setConfirmCancel] = useState(false)

  const { data: activeOffers = [], isLoading } = useOffersByStatus("active")
  const deal = activeOffers[0] ?? null

  const { mutate: cancelOfferMutate, isPending: isCancelling } = useMutation({
    mutationFn: cancelOffer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["myOffers"] })
      setConfirmCancel(false)
      toast.success("Offer cancelled successfully")
    },
    onError: () => {
      toast.error("Failed to cancel offer")
      setConfirmCancel(false)
    },
  })

  if (isLoading) {
    return (
      <div className="relative overflow-hidden rounded-[18px] bg-[#161616] p-3 text-white h-full flex items-center justify-center min-h-[160px]">
        <div className="absolute inset-0 bg-gradient-to-br from-[#1f1f22] to-[#0c0c0d] opacity-90" />
        <div className="relative z-10 w-6 h-6 border-2 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!deal) {
    return (
      <div className="relative overflow-hidden rounded-[18px] bg-[#212123] p-4 text-white h-full min-h-[160px] flex flex-col justify-between">
        <div className="absolute inset-0 bg-gradient-to-br from-[#1f1f22] to-[#0c0c0d] opacity-90" />
        <div className="relative z-10 flex flex-1 items-center justify-center flex-col gap-1 py-4">
          <ShoppingCart className="h-10 w-10 text-gray-600" strokeWidth={1.5} />
          <p className="text-sm text-gray-500 mt-1">There is no active offer</p>
        </div>
        <div className="relative z-10 mt-3">
          <p className="text-sm font-semibold text-white">My Offers</p>
          <button
            onClick={() => navigate("/buyer/home")}
            className="text-xs font-medium text-[#FC7844] hover:underline"
          >
            Make an Offer
          </button>
        </div>
      </div>
    )
  }

  const vehicleName = `${deal.make} ${deal.model}`.toUpperCase()

  return (
    <div className="relative overflow-hidden rounded-[18px] bg-[#161616] p-3 text-white h-full">
      <div className="absolute inset-0 bg-gradient-to-br from-[#1f1f22] to-[#0c0c0d] opacity-90 h-full" />

      <div className="relative z-10">
        {/* Vehicle info — now the sole occupant of the white card, full
            width, since the countdown timer column that used to sit next
            to it has been removed entirely. */}
        <div className="flex items-center gap-3 rounded-xl bg-white p-3">
          <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
            {deal.image ? (
              <img src={deal.image} alt={vehicleName} className="h-full w-full object-cover" />
            ) : (
              <Car className="h-8 w-8 text-gray-400" />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[20px] font-extrabold uppercase leading-tight text-gray-900">{vehicleName}</p>
            <p className="truncate text-[15px] leading-tight text-gray-400">{deal.importerName}</p>
            <p className="mt-1 text-[20px] font-extrabold text-[#FC7844]">{offerMoney(deal)}</p>
          </div>
        </div>

        {/* Bottom row — title/status on the left, actions on the right.
            Cancel/Detail live here now instead of stacked under the old
            countdown column. */}
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[18px] font-semibold text-white">My Offers</p>
            <p className="flex items-center gap-1 text-xs" style={{ color: "#82A96C" }}>
              <Clock className="h-3 w-3" /> You are on waiting
            </p>
          </div>

          {!confirmCancel ? (
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => setConfirmCancel(true)}
                className="rounded-md bg-[#FC7844] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#e86a35]"
              >
                Cancel
              </button>
              <button
                onClick={() => navigate("/buyer/myoffer")}
                className="rounded-md bg-[#579CD9] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#4888c4]"
              >
                Detail
              </button>
            </div>
          ) : (
            <div className="flex shrink-0 flex-col gap-1.5 rounded-lg border border-white/10 bg-[#2a2a2d] p-2">
              <p className="text-center text-[9px] leading-tight text-gray-300">
                Cancel this offer?
              </p>
              <div className="flex gap-1">
                <button
                  onClick={() => cancelOfferMutate(deal.name)}
                  disabled={isCancelling}
                  className="flex-1 rounded-md bg-red-500 py-1 text-[10px] font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-60"
                >
                  {isCancelling ? "..." : "Yes"}
                </button>
                <button
                  onClick={() => setConfirmCancel(false)}
                  disabled={isCancelling}
                  className="flex-1 rounded-md bg-[#3a3a3d] py-1 text-[10px] font-medium text-gray-300 transition-colors hover:bg-[#444]"
                >
                  No
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
// ─── Stat card primitives ──────────────────────────────────

function StatCard({
  icon,
  topRight,
  value,
  label,
  sublabel,
}: {
  icon: React.ReactNode
  topRight?: React.ReactNode
  value: React.ReactNode
  label: string
  sublabel?: React.ReactNode
}) {
  return (
    <div className="flex min-h-[140px] sm:min-h-[150px] h-full flex-col justify-between rounded-[18px] bg-white p-3 sm:p-4 shadow-sm transition-shadow hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]">
      <div className="flex items-start justify-between">
        <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-gray-100 shrink-0">{icon}</div>
        {topRight}
      </div>
      <div className="mt-3 sm:mt-4">
        <p className="text-[24px] sm:text-[30px] font-bold leading-none text-gray-900">{value}</p>
        <p className="mt-1.5 text-sm font-semibold text-gray-900">{label}</p>
        {sublabel}
      </div>
    </div>
  )
}

// ─── Shared CarGrid ────────────────────────────────────────

function CarGrid({
  cars,
  favoriteAdIds,
  isPending,
  toggleFavorite,
  filterPanelOpen,
}: {
  cars: Ad[]
  favoriteAdIds: Set<string>
  isPending: boolean
  toggleFavorite: (args: { adName: string }) => void
  filterPanelOpen: boolean
}) {
  const cols = filterPanelOpen
    ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 dwide:grid-cols-3"
    : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 dwide:grid-cols-4"

  return (
    <div className={`mb-6 grid gap-4 ${cols}`}>
      {cars.map((car) => (
        <CarCard
          key={car.name}
          car={car}
          isFavorite={favoriteAdIds.has(car.name)}
          onFavoriteToggle={(e) => {
            e.stopPropagation()
            if (isPending) return
            toggleFavorite({ adName: car.name })
          }}
          isLoading={isPending}
        />
      ))}
    </div>
  )
}

// ─── Shared pagination (used by every tab: Latest Cars, Recently
//     Watched, Favorite Cars, Sold Cars) ──────────────

function paginateItems<T>(items: T[], page: number, perPage: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / perPage))
  const safePage = Math.min(page, totalPages)
  const startIndex = (safePage - 1) * perPage
  const endIndex = startIndex + perPage
  return {
    pageItems: items.slice(startIndex, endIndex),
    totalPages,
    safePage,
    startIndex,
    endIndex,
  }
}

function SectionPagination({
  currentPage,
  totalPages,
  onChange,
}: {
  currentPage: number
  totalPages: number
  onChange: (page: number) => void
}) {
  if (totalPages <= 1) return null

  return (
    <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
      <button
        onClick={() => onChange(Math.max(1, currentPage - 1))}
        disabled={currentPage === 1}
        className="rounded-lg border border-gray-300 p-2 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
        <button
          key={page}
          onClick={() => onChange(page)}
          className={`rounded-lg px-3 py-1 text-sm ${
            currentPage === page
              ? "bg-gray-900 text-white"
              : "border border-gray-300 hover:bg-gray-50"
          }`}
        >
          {page}
        </button>
      ))}
      <button
        onClick={() => onChange(Math.min(totalPages, currentPage + 1))}
        disabled={currentPage === totalPages}
        className="rounded-lg border border-gray-300 p-2 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )
}

// ─── Main Component ────────────────────────────────────────

export default function BuyerHome() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()

  const [advancedFilters, setAdvancedFilters] = useState<AdvancedFilters | undefined>(undefined)
  const [carFilters, setCarFilters] = useState<CarFilters>({})
  const [currentPage, setCurrentPage] = useState(1)

  const [filterPanelOpen, setFilterPanelOpen] = useState(true)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const itemsPerPage = filterPanelOpen ? 6 : 8

  const [selectedCity, setSelectedCity] = useState("")
  const { data: allCities } = useCities("")
  const cityOptions = useMemo(
    () => (allCities ?? []).map((c) => ({ value: c.name, label: c.name })),
    [allCities]
  )

  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get("tab")
  const paramToTab = (p: string | null): ContentTab | null =>
    p === "favorites" ? "Favorite Cars" : p === "watchlist" ? "Recently Watched" : null

  const [activeFilter, setActiveFilter] = useState<ActiveFilter>(() => paramToTab(tabParam) ?? "Latest Cars")
  const [prevTabParam, setPrevTabParam] = useState(tabParam)
  if (tabParam !== prevTabParam) {
    setPrevTabParam(tabParam)
    const mapped = paramToTab(tabParam)
    if (mapped) setActiveFilter(mapped)
  }

  // ── Header search consumption ───────────────────────────────────────────
  // The Header's search bar parses free text like "suzuki alto 2022" into
  // { make, model, yearFrom, yearTo } and navigates here with that object
  // in router state. Merge it into whatever advanced filters already
  // exist (rather than replacing them outright) so it flows through the
  // exact same useAds(apiFilters) pipeline AdvancedSearchPanel's onSearch
  // already uses — no separate filtering path needed.
  useEffect(() => {
    const incoming = (location.state as { searchFilters?: (Partial<AdvancedFilters> & { reset?: boolean }) } | null)?.searchFilters
    if (!incoming) return

    if (incoming.reset) {
      // Empty search submitted from the header — clear every filter
      // source this page has (advanced panel, price/mileage bar, city).
      setAdvancedFilters(undefined)
      setCarFilters({})
      setSelectedCity("")
    } else {
      const { reset: _reset, ...filterValues } = incoming
      setAdvancedFilters((prev) => ({ ...(prev ?? {}), ...filterValues } as AdvancedFilters))
    }
    setActiveFilter("Latest Cars")
    setCurrentPage(1)
    // Clear the router state so navigating back/forward, or a future
    // in-page filter change, doesn't keep re-applying the same search.
    window.history.replaceState({}, document.title)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  const contentTab: ContentTab = activeFilter === "City" ? "Latest Cars" : activeFilter

  const isCityActive = activeFilter === "City"

  // Each tab paginates its own, differently-sized list — reset to page 1
  // whenever the visible tab changes so a page number from one tab (e.g.
  // page 3 of Latest Cars) never carries over as an out-of-range page on
  // another (e.g. Importers with only 1 page).
  const [prevContentTab, setPrevContentTab] = useState(contentTab)
  if (contentTab !== prevContentTab) {
    setPrevContentTab(contentTab)
    setCurrentPage(1)
  }

  const handleTabClick = useCallback((tab: ContentTab) => {
    setActiveFilter(tab)
  }, [])

  const handleCityChange = useCallback((v: string) => {
    setSelectedCity(v)
    setCurrentPage(1)
    setActiveFilter(v ? "City" : "Latest Cars")
  }, [])

  const adIds = useRecentlyWatched((s) => s.adIds)

  const { data: recentAds = [], isLoading: recentLoading } = useQuery({
    queryKey: ["recentlyWatched", adIds],
    queryFn: () => getAdsByIds(adIds),
    enabled: contentTab === "Recently Watched" && adIds.length > 0,
    staleTime: 1000 * 60 * 5,
  })

  const apiFilters = useMemo<Partial<AdvancedFilters>>(() => ({
    ...advancedFilters,
    ...(carFilters.priceFrom   ? { priceFrom:   carFilters.priceFrom   } : {}),
    ...(carFilters.priceTo     ? { priceTo:     carFilters.priceTo     } : {}),
    ...(carFilters.mileageFrom ? { mileageFrom: carFilters.mileageFrom } : {}),
    ...(carFilters.mileageTo   ? { mileageTo:   carFilters.mileageTo   } : {}),
    ...(selectedCity ? { toCity: selectedCity } : {}),
  }), [advancedFilters, carFilters.priceFrom, carFilters.priceTo, carFilters.mileageFrom, carFilters.mileageTo, selectedCity])

  const { data: ads = [], isLoading, error } = useAds(apiFilters)

  const filteredAds = useMemo(() => applyCarFilters(ads, carFilters), [ads, carFilters])

  const hasActiveCarFilters = Object.values(carFilters).some(
    (v) => v !== undefined && (Array.isArray(v) ? v.length > 0 : true)
  )

  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    staleTime: 1000 * 60 * 5,
  })
  const favoriteAdIds = new Set(favoriteAds.map((fav) => fav.ad))

  const { data: favAds = [], isLoading: favLoading } = useQuery({
    queryKey: ["favoriteAdsFull", [...favoriteAdIds].join(",")],
    queryFn: () => getAdsByIds([...favoriteAdIds]),
    enabled: contentTab === "Favorite Cars" && favoriteAdIds.size > 0,
    staleTime: 1000 * 60 * 5,
  })

  const { data: soldAds = [], isLoading: soldLoading } = useQuery({
    queryKey: ["soldAds"],
    queryFn: getSoldAds,
    enabled: contentTab === "Sold Cars",
    staleTime: 1000 * 60 * 5,
  })


  const { data: favoriteCount = 0 } = useQuery({
    queryKey: ["favoriteAdsCount"],
    queryFn: getFavoriteAdsCount,
    staleTime: 1000 * 60 * 5,
  })

  const { data: requestedCount = 0 } = useQuery({
    queryKey: ["requestedCarsCount"],
    queryFn: getRequestedCarsCount,
    staleTime: 1000 * 60 * 5,
  })

  const { mutate: toggleFavorite, isPending } = useMutation({
    mutationFn: async ({ adName }: { adName: string }) =>
      await fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: adName }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favoriteAds"] })
      queryClient.invalidateQueries({ queryKey: ["favoriteAdsCount"] })
      queryClient.invalidateQueries({ queryKey: ["favoriteAdsFull"] })
      queryClient.invalidateQueries({ queryKey: ["ads"] })
    },
  })

  const totalPages = Math.max(1, Math.ceil(filteredAds.length / itemsPerPage))
  const safePage = Math.min(currentPage, totalPages)
  const startIndex = (safePage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const currentAds = filteredAds.slice(startIndex, endIndex)

  // Same two-rows-then-paginate treatment as Latest Cars, applied to
  // every other tab's list — each computed from its own array length but
  // sharing the same itemsPerPage (so the row count stays consistent
  // across tabs) and the same currentPage (reset to 1 on tab change above).
  const {
    pageItems: recentPageAds,
    totalPages: recentTotalPages,
    safePage: recentSafePage,
  } = paginateItems(recentAds, currentPage, itemsPerPage)

  const {
    pageItems: favPageAds,
    totalPages: favTotalPages,
    safePage: favSafePage,
  } = paginateItems(favAds, currentPage, itemsPerPage)

  const {
    pageItems: soldPageAds,
    totalPages: soldTotalPages,
    safePage: soldSafePage,
  } = paginateItems(soldAds, currentPage, itemsPerPage)


  const filterKey = JSON.stringify(carFilters)
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey)
    setCurrentPage(1)
  }

  const anyFilterActive = hasActiveCarFilters || isCityActive ||
    (advancedFilters && Object.values(advancedFilters).some((v) => Array.isArray(v) ? v.length > 0 : Boolean(v)))

  const pillClass = (active: boolean) =>
    `whitespace-nowrap rounded-lg px-3 sm:px-4 py-2.5 sm:py-3 text-xs font-medium transition-all shrink-0 ${
      active ? "bg-gray-900 text-white" : "bg-white text-gray-900 hover:bg-gray-100"
    }`

  return (
    // overflow-x-hidden here is a safety net: even if some descendant
    // miscalculates width, the page itself can no longer scroll sideways.
    <div className="min-h-screen bg-[#F4F4F4] overflow-x-hidden">
      <div className="flex flex-col gap-4">

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[16px] sm:text-[18px] font-semibold text-gray-800"></p>
          <CarFilterBar carFilters={carFilters} setCarFilters={setCarFilters} />
        </div>

        <div className="flex flex-col gap-4 dwide:flex-row">

          <div className="w-full dwide:w-[390px] dwide:shrink-0 [&>div]:h-full">
            <ActiveDealCard />
          </div>

          {/*
            Stat card grid. Now that the Wallet Balance card has been
            removed we're down to 4 cards, so this uses explicit
            responsive column counts (2-up on small screens, 4-up from
            lg and up) instead of the old auto-fit/minmax approach —
            auto-fit was tuned around 5 items and would otherwise leave
            an awkward gap or an oddly-wide last card with only 4.
          */}
          <div className="min-w-0 cursor-pointer flex-1">
            <div className="grid h-full grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
            <div className="h-full cursor-pointer"
            onClick={() => navigate("/buyer/tracking")}
            >
              
              <StatCard
                icon={<img src={CarsInTransit} alt="Cars on the Way" className="h-6 w-6" />}
                topRight={
                  <button className="whitespace-nowrap text-xs font-medium text-blue-400 hover:underline">
                    View ETA
                  </button>
                }
                value={0}
                label="Cars on the Way"
                sublabel={<p className="mt-0.5 text-xs text-gray-400">Vehicle under tracking</p>}
                />
                </div>    

              <div
                className="cursor-pointer h-full"
                onClick={() => navigate("/buyer/recently-viewed-cars")}
              >
                <StatCard
                  icon={<Eye className="h-6 w-6 text-gray-700" strokeWidth={1.5} />}
                  value={adIds.length}
                  label="Recently Watched"
                  sublabel={
                    <span className="mt-0.5 text-left text-xs text-gray-500 underline">
                      View your watch list
                    </span>
                  }
                />
              </div>

              <div
                className="cursor-pointer h-full"
                onClick={() => navigate("/buyer/saved-cars")}
              >
                <StatCard
                  icon={<img src={MyFavoriteCars} alt="My Favorite Cars" className="h-6 w-6" />}
                  value={favoriteCount}
                  label="My Favorite Cars"
                />
              </div>

              <div
                className="cursor-pointer h-full"
                onClick={() => navigate("/buyer/request")}
              >
                <StatCard
                  icon={<img src={MyRequestedCars} alt="My Requested Cars" className="h-6 w-6" />}
                  value={requestedCount}
                  label="My Requested Cars"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex flex-col gap-4 dwide:min-h-[720px] dwide:flex-row">

          {mobileFiltersOpen && (
            <div
              onClick={() => setMobileFiltersOpen(false)}
              className="fixed inset-0 bg-black/40 z-40 dwide:hidden"
            />
          )}

          <div
            className={`
              fixed inset-y-0 left-0 z-50 w-[86vw] max-w-[360px] bg-[#F4F4F4]
              transition-transform duration-300 ease-in-out overflow-y-auto
              ${mobileFiltersOpen ? "translate-x-0" : "-translate-x-full"}
              dwide:relative dwide:z-auto dwide:translate-x-0 dwide:overflow-visible dwide:max-w-none
              dwide:transition-[width] dwide:shrink-0
              ${filterPanelOpen ? "dwide:w-[390px]" : "dwide:w-16"}
            `}
          >
            <div className="flex justify-end p-2 dwide:hidden">
              <button
                onClick={() => setMobileFiltersOpen(false)}
                className="flex items-center justify-center w-9 h-9 rounded-lg bg-white shadow-sm hover:bg-gray-50 transition-colors"
              >
                <X className="w-5 h-5 text-gray-700" />
              </button>
            </div>

            <div className="px-2 pb-4 dwide:absolute dwide:inset-0 dwide:p-0 dwide:flex dwide:w-full">
              <AdvancedSearchPanel
                fillHeight
                initialFilters={advancedFilters}
                onToggle={setFilterPanelOpen}
                onSearch={(newFilters) => {
                  setAdvancedFilters(newFilters)
                  setCurrentPage(1)
                }}
              />
            </div>
          </div>

          {/* min-w-0 here is essential: it's what allows this flex child to
              shrink below its content's width, which in turn is what lets
              the scrollable tabs row (further down) actually scroll instead
              of forcing the whole page wider. */}
          <main className="flex min-w-0 flex-1 flex-col gap-4">

            {/*
              Filter bar row. `min-w-0` cascades down through every flex
              parent of the tabs scroller below — without it at EVERY level,
              overflow-x-auto silently does nothing and the row just grows
              past the viewport instead of scrolling, which is exactly what
              was breaking 768/820/1024px widths.
            */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between min-w-0">

              {/* Left group: Filters trigger (drawer mode) + tabs.
                  min-w-0 + flex-1 so it can shrink to make room for the
                  right group (Landed/City) once they share a row at sm+. */}
              <div className="flex items-center gap-2 min-w-0 sm:flex-1">
                <button
                  onClick={() => setMobileFiltersOpen(true)}
                  className="dwide:hidden relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3 py-2.5 text-xs font-medium text-gray-900 shadow-sm hover:bg-gray-50 transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Filters
                  {anyFilterActive && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#FC7844]" />
                  )}
                </button>

                {/* Always-scrollable single-row tab strip.
                    - flex-nowrap: tabs never wrap to a second line
                    - overflow-x-auto: scrolls internally when tabs exceed
                      the available width
                    - min-w-0: the actual fix — lets this element be
                      constrained by its flex parent instead of forcing
                      the parent (and the whole page) wider
                    - scrollbar hidden for a clean look, scroll-smooth +
                      -webkit-overflow-scrolling:touch for a good feel on
                      both trackpad/mouse-wheel and touch/tablet swipe
                    - overscroll-contain stops the scroll gesture from
                      "leaking" into page scroll on touch devices */}
                <div
                  className="
                    flex flex-nowrap items-center gap-2 min-w-0
                    overflow-x-auto scroll-smooth
                    [-webkit-overflow-scrolling:touch] overscroll-x-contain
                    [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]
                  "
                >
                  {CONTENT_TABS.map((tab) => (
                    <button
                      key={tab}
                      onClick={() => handleTabClick(tab)}
                      className={pillClass(activeFilter === tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {/* Right group: City. shrink-0 so it keeps its size and the
                  tabs strip above is what gives up space. */}
              <div className="flex flex-nowrap items-center gap-2 shrink-0">
                {/* On phones the Cities box is styled like the tab pills. */}
                <div
                  className="w-[104px] shrink-0 rounded-lg sm:w-44 max-sm:[&_button]:rounded-lg max-sm:[&_button]:border-0 max-sm:[&_button]:bg-white max-sm:[&_button]:px-3 max-sm:[&_button]:py-2.5 max-sm:[&_button]:text-xs max-sm:[&_button]:font-medium"
                >
                  <SearchableSelectField
                    value={selectedCity}
                    onChange={handleCityChange}
                    placeholder="Cities"
                    options={cityOptions}
                    maxVisibleOptions={20}
                  />
                </div>
              </div>
            </div>

            <div className="flex-1">

              {contentTab === "Latest Cars" && (
                <>
                  {isLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-sm text-gray-500">Loading cars...</div>
                    </div>
                  )}
                  {error && (
                    <div className="rounded-lg bg-red-50 p-4 text-sm text-red-600">
                      Error loading cars: {error.message}
                    </div>
                  )}
                  {!isLoading && !error && (
                    <>
                      {hasActiveCarFilters && (
                        <div className="mb-4 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-gray-500">
                            Showing {filteredAds.length} of {ads.length} cars
                          </span>
                          <button
                            onClick={() => setCarFilters({})}
                            className="text-[11px] font-medium text-[#FC7844] hover:underline"
                          >
                            Reset filters
                          </button>
                        </div>
                      )}

                      <CarGrid
                        filterPanelOpen={filterPanelOpen}
                        cars={currentAds}
                        favoriteAdIds={favoriteAdIds}
                        isPending={isPending}
                        toggleFavorite={toggleFavorite}
                      />

                      {currentAds.length === 0 && (
                        <div className="py-12 text-center">
                          <Car className="mx-auto mb-4 h-16 w-16 text-gray-300" />
                          <p className="text-sm text-gray-600">No cars found matching your filters</p>
                          <button
                            onClick={() => { setAdvancedFilters(undefined); setCarFilters({}) }}
                            className="mt-2 text-xs text-[#FC7844] hover:underline"
                          >
                            Clear all filters
                          </button>
                        </div>
                      )}

                      {totalPages > 1 && (
                        <SectionPagination
                          currentPage={safePage}
                          totalPages={totalPages}
                          onChange={setCurrentPage}
                        />
                      )}

                      {filteredAds.length > 0 && (
                        <p className="text-center text-xs text-gray-500">
                          Showing {startIndex + 1}–{Math.min(endIndex, filteredAds.length)} of {filteredAds.length} cars
                        </p>
                      )}
                    </>
                  )}
                </>
              )}

              {contentTab === "Recently Watched" && (
                <>
                  {recentLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-sm text-gray-500">Loading recently watched...</div>
                    </div>
                  )}
                  {!recentLoading && adIds.length === 0 && (
                    <div className="py-12 text-center">
                      <Eye className="mx-auto mb-4 h-16 w-16 text-gray-300" />
                      <p className="text-sm text-gray-600">No recently watched cars yet</p>
                      <p className="mt-1 text-xs text-gray-400">Cars you view will appear here</p>
                    </div>
                  )}
                  {!recentLoading && recentAds.length > 0 && (
                    <>
                      <CarGrid filterPanelOpen={filterPanelOpen} cars={recentPageAds} favoriteAdIds={favoriteAdIds} isPending={isPending} toggleFavorite={toggleFavorite} />
                      <SectionPagination
                        currentPage={recentSafePage}
                        totalPages={recentTotalPages}
                        onChange={setCurrentPage}
                      />
                      {recentAds.length > 0 && (
                        <p className="text-center text-xs text-gray-500">
                          Showing {(recentSafePage - 1) * itemsPerPage + 1}–{Math.min(recentSafePage * itemsPerPage, recentAds.length)} of {recentAds.length} cars
                        </p>
                      )}
                    </>
                  )}
                </>
              )}

              {contentTab === "Favorite Cars" && (
                <>
                  {favLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-sm text-gray-500">Loading favourites...</div>
                    </div>
                  )}
                  {!favLoading && favoriteAdIds.size === 0 && (
                    <div className="py-12 text-center">
                      <Heart className="mx-auto mb-4 h-16 w-16 text-gray-300" />
                      <p className="text-sm text-gray-600">No favourite cars yet</p>
                      <p className="mt-1 text-xs text-gray-400">Heart a car to save it here</p>
                    </div>
                  )}
                  {!favLoading && favAds.length > 0 && (
                    <>
                      <CarGrid filterPanelOpen={filterPanelOpen} cars={favPageAds} favoriteAdIds={favoriteAdIds} isPending={isPending} toggleFavorite={toggleFavorite} />
                      <SectionPagination
                        currentPage={favSafePage}
                        totalPages={favTotalPages}
                        onChange={setCurrentPage}
                      />
                      {favAds.length > 0 && (
                        <p className="text-center text-xs text-gray-500">
                          Showing {(favSafePage - 1) * itemsPerPage + 1}–{Math.min(favSafePage * itemsPerPage, favAds.length)} of {favAds.length} cars
                        </p>
                      )}
                    </>
                  )}
                </>
              )}

              {contentTab === "Sold Cars" && (
                <>
                  {soldLoading && (
                    <div className="flex items-center justify-center py-12">
                      <div className="text-sm text-gray-500">Loading sold cars...</div>
                    </div>
                  )}
                  {!soldLoading && soldAds.length === 0 && (
                    <div className="py-12 text-center">
                      <Car className="mx-auto mb-4 h-16 w-16 text-gray-300" />
                      <p className="text-sm text-gray-600">No sold cars found</p>
                    </div>
                  )}
                  {!soldLoading && soldAds.length > 0 && (
                    <>
                      <CarGrid filterPanelOpen={filterPanelOpen} cars={soldPageAds} favoriteAdIds={favoriteAdIds} isPending={isPending} toggleFavorite={toggleFavorite} />
                      <SectionPagination
                        currentPage={soldSafePage}
                        totalPages={soldTotalPages}
                        onChange={setCurrentPage}
                      />
                      {soldAds.length > 0 && (
                        <p className="text-center text-xs text-gray-500">
                          Showing {(soldSafePage - 1) * itemsPerPage + 1}–{Math.min(soldSafePage * itemsPerPage, soldAds.length)} of {soldAds.length} cars
                        </p>
                      )}
                    </>
                  )}
                </>
              )}

            </div>
          </main>
        </div>
      </div>
    </div>
  )
}