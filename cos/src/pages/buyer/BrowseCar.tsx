import { useState, useMemo } from "react"
import CarImage from "@/components/ui/CarImage"
import { Heart, SlidersHorizontal, X } from "lucide-react"
import DataTable, { type ColumnDef } from "../../components/ui/Datatable"
import AdvancedSearchPanel, { type AdvancedFilters } from "@/components/AdvancedSearchPanel"
import CarFilterBar from "../../components/ui/CarFilterBar"
import { type CarFilters, applyCarFilters } from "../../lib/carFilters"
import { useAds, useVehicleStatuses } from "../../hooks/useVehicles"
import { paramFromStatus, statusFromParam } from "../../lib/vehicleStatus"
import type { Ad } from "../../api/vehicles"
import { fetchAPIAuthPost, fetchFavoriteAds, getAdsByIds, getSoldAds, type FavoriteAdResponse } from "../../api/vehicles"
import { useRecentlyWatched } from "../../store/useRecentlyWatched"
import { useSavedSpot, useListSpot } from "../../lib/listSpot"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useMoney } from "@/lib/useMoney"
import { getOrCreateChatRoom } from "@/api/useChat"
import toast from "react-hot-toast"

const CONTENT_TABS = ["Latest Cars", "Recently Watched", "Favorite Cars", "Sold Cars"] as const
type ContentTab = typeof CONTENT_TABS[number]

// ─── Main Component ───────────────────────────────────────────

export default function BrowseCarsPage() {
  // The header's Landed / On Ship buttons arrive as `?status=landed|on-ship`.
  // That choice is copied into the filter panel's own vehicle-status filter
  // (so it shows ticked on the left), and applying the panel keeps the URL —
  // and so the header buttons — in step with it.
  const money = useMoney()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: vehicleStatuses } = useVehicleStatuses()
  const statusParam = searchParams.get("status")
  const statusName = statusFromParam(statusParam, vehicleStatuses)
  const statusKey = `${statusParam ?? ""}|${statusName ?? ""}`

  // Back from a car: the tab, filters and how many rows were loaded come back as they were (see lib/listSpot).
  const saved = useSavedSpot<{ activeTab: ContentTab; advancedFilters?: AdvancedFilters; carFilters: CarFilters }>("buyer-browse")

  const [advancedFilters, setAdvancedFilters] = useState<AdvancedFilters | undefined>(
    () => saved?.extra?.advancedFilters ?? (statusName ? ({ vehicleStatuses: [statusName] } as AdvancedFilters) : undefined)
  )
  const [prevStatusKey, setPrevStatusKey] = useState(statusKey)
  if (statusKey !== prevStatusKey) {
    setPrevStatusKey(statusKey)
    setAdvancedFilters((prev) => ({ ...(prev as AdvancedFilters), vehicleStatuses: statusName ? [statusName] : [] }))
  }
  const [carFilters, setCarFilters] = useState<CarFilters>(saved?.extra?.carFilters ?? {})

  // Desktop (2xl+) collapsible rail — same behavior as before.
  const [filterOpen, setFilterOpen] = useState(true)
  // Below 2xl (covers phones, tablets, and standard 1366/1440px laptops) —
  // off-canvas drawer instead, so it never competes for row space with the
  // table. Same breakpoint used on BuyerHome for consistency.
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // "Message" button: opens (or creates) the chat with the person who posted the ad, same as the car card's message button.
  const currentUser = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem("cos-auth") || "null")?.state?.user
      return typeof u === "string" ? u : u?.name
    } catch { return undefined }
  }, [])
  const [chatOpeningFor, setChatOpeningFor] = useState<string | null>(null)
  const openChat = async (car: Ad) => {
    if (!car.user || chatOpeningFor) return
    setChatOpeningFor(car.name)
    try {
      const roomId = await getOrCreateChatRoom(car.name, car.user)
      navigate(`/buyer/messages?room=${roomId}&ad=${car.name}&seller=${encodeURIComponent(car.user)}`)
    } catch (err) {
      toast.error((err as Error)?.message || "Could not open chat", { duration: 2500 })
    } finally {
      setChatOpeningFor(null)
    }
  }

  // ── Merge the CarFilterBar's price/mileage into the API params ──
  const apiFilters = useMemo<Partial<AdvancedFilters>>(() => ({
    ...advancedFilters,
    ...(carFilters.priceFrom   ? { priceFrom:   carFilters.priceFrom   } : {}),
    ...(carFilters.priceTo     ? { priceTo:     carFilters.priceTo     } : {}),
    ...(carFilters.mileageFrom ? { mileageFrom: carFilters.mileageFrom } : {}),
    ...(carFilters.mileageTo   ? { mileageTo:   carFilters.mileageTo   } : {}),
  }), [advancedFilters, carFilters.priceFrom, carFilters.priceTo, carFilters.mileageFrom, carFilters.mileageTo])

  const [activeTab, setActiveTab] = useState<ContentTab>(saved?.extra?.activeTab ?? "Latest Cars")

  const { data: latestAds = [], isLoading: latestLoading } = useAds(apiFilters, { forVisitorCountry: true })

  // ── Client-side filter for make/model/year/gearbox/bodyType ──
  const latestFiltered = useMemo(() => applyCarFilters(latestAds, carFilters), [latestAds, carFilters])

  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    staleTime: 1000 * 60 * 5,
  })

  const favoriteAdIds = useMemo(
    () => new Set(favoriteAds.map((fav) => fav.ad)),
    [favoriteAds]
  )

  // The other tabs load their own lists, the same way the Buyer home does.
  const watchedIds = useRecentlyWatched((st) => st.adIds)
  const { data: recentAds = [], isLoading: recentLoading } = useQuery({
    queryKey: ["recentlyWatched", watchedIds],
    queryFn: () => getAdsByIds(watchedIds),
    enabled: activeTab === "Recently Watched" && watchedIds.length > 0,
    staleTime: 1000 * 60 * 5,
  })
  const { data: favAds = [], isLoading: favLoading } = useQuery({
    queryKey: ["favoriteAdsFull", [...favoriteAdIds].join(",")],
    queryFn: () => getAdsByIds([...favoriteAdIds]),
    enabled: activeTab === "Favorite Cars" && favoriteAdIds.size > 0,
    staleTime: 1000 * 60 * 5,
  })
  const { data: soldAds = [], isLoading: soldLoading } = useQuery({
    queryKey: ["soldAds"],
    queryFn: getSoldAds,
    enabled: activeTab === "Sold Cars",
    staleTime: 1000 * 60 * 5,
  })

  const filteredAds =
    activeTab === "Recently Watched" ? recentAds
    : activeTab === "Favorite Cars" ? favAds
    : activeTab === "Sold Cars" ? soldAds
    : latestFiltered
  const isLoading =
    activeTab === "Recently Watched" ? recentLoading
    : activeTab === "Favorite Cars" ? favLoading
    : activeTab === "Sold Cars" ? soldLoading
    : latestLoading

  const { mutate: toggleFavorite, isPending } = useMutation({
    mutationFn: async ({ adName }: { adName: string }) =>
      fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: adName }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favoriteAds"] })
      queryClient.invalidateQueries({ queryKey: ["favoriteAdsCount"] })
    },
  })

  const CAR_COLUMNS: ColumnDef<Ad & { id: string }>[] = useMemo(() => [
    {
      key: "images",
      label: "Photo",
      render: (row) => {
        const firstImage = row.images && row.images.length > 0 ? row.images[0] : null
        return (
          <div className="flex items-center justify-center w-20 overflow-hidden rounded-lg h-14 bg-gray-100 border border-gray-100">
            <CarImage src={firstImage} alt={row.model} className="object-cover w-full h-full" iconClassName="h-7 w-10" />
          </div>
        )
      },
    },
    {
      key: "make",
      label: "Make",
      render: (row) => (
        <span className="text-xs text-gray-800">
          {[row.make, row.model].filter(Boolean).join(" ") || <span className="text-gray-400 italic">—</span>}
        </span>
      ),
    },
    {
      key: "year",
      label: "Year",
      sortable: true,
      render: (row) => <span className="text-xs">{row.year}</span>,
    },
    {
      key: "mileage",
      label: "Mileage",
      sortable: true,
      render: (row) => (
        <span className="text-xs text-gray-700">
          {row.mileage != null
            ? `${Number(row.mileage).toLocaleString()} km`
            : <span className="text-gray-400 italic">—</span>}
        </span>
      ),
    },
    {
      key: "name",
      label: "Save",
      render: (row) => {
        const isFav = favoriteAdIds.has(row.name)
        return (
          <button
            onClick={(e) => {
              e.stopPropagation()
              if (isPending) return
              toggleFavorite({ adName: row.name })
            }}
            disabled={isPending}
            title={isFav ? "Remove from favourites" : "Save to favourites"}
            className={`flex items-center justify-center w-8 h-8 rounded-full border transition-all
              ${isFav
                ? "bg-gray-100 border-gray-300 text-black hover:bg-gray-200"
                : "bg-white border-gray-200 text-gray-400 hover:border-gray-400 hover:text-gray-600"
              } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Heart
              className="w-4 h-4"
              fill={isFav ? "currentColor" : "none"}
              strokeWidth={isFav ? 0 : 1.5}
            />
          </button>
        )
      },
    },
    {
      key: "price",
      label: "Price",
      sortable: true,
      render: (row) => (
        <span className="text-xs font-semibold" style={{ color: "#FC7844" }}>
          {row.price != null
            ? money(row.price, row.currency || "PKR")
            : <span className="text-gray-400 italic font-normal">—</span>}
        </span>
      ),
    },
  ], [favoriteAdIds, isPending, toggleFavorite, money])

  const formattedAds = useMemo(
    () => filteredAds.map((ad) => ({ ...ad, id: ad.name })) as (Ad & { id: string })[],
    [filteredAds]
  )

  // Count active advanced-panel filters for the reset badge
  const activeFilterCount = useMemo(() => {
    if (!advancedFilters) return 0
    return Object.entries(advancedFilters).reduce((acc, [, v]) => {
      if (Array.isArray(v)) return acc + v.length
      return acc + (v ? 1 : 0)
    }, 0)
  }, [advancedFilters])

  // Whether any pill (CarFilterBar) filter is active
  const hasActiveCarFilters = useMemo(
    () => Object.values(carFilters).some(
      (v) => v !== undefined && (Array.isArray(v) ? v.length > 0 : true)
    ),
    [carFilters]
  )

  const hasAnyFilter = activeFilterCount > 0 || hasActiveCarFilters

  const { onClickCapture: rememberSpot } = useListSpot({
    id: "buyer-browse",
    saved,
    ready: !isLoading && formattedAds.length > 0,
    extra: () => ({ activeTab, advancedFilters, carFilters }),
  })

  const resetAllFilters = () => {
    setSearchParams({}, { replace: true })
    setAdvancedFilters(undefined)
    setCarFilters({})
  }

  return (
    <div data-fill-page data-fixed-page className="relative flex min-h-[420px] flex-1 bg-[#F4F4F4] overflow-x-hidden">

      {/* Backdrop — only below 2xl, only while the drawer is open */}
      {mobileFiltersOpen && (
        <div
          onClick={() => setMobileFiltersOpen(false)}
          className="fixed inset-0 bg-black/40 z-40 dwide:hidden"
        />
      )}

      {/* ── Sidebar Filter Panel ──────────────────────────────────
          - Below dwide: fixed off-canvas drawer, overlays the page and
            never shares row space with the table — this is what fixes
            it not fitting alongside the table at tablet/laptop widths.
          - 2xl+: original inline collapsible rail (w-80 / w-14). */}
      <div
        className={`
            fixed inset-y-0 left-0 z-50 w-[96vw] max-w-[440px] bg-[#F4F4F4]
            transition-transform duration-300 ease-in-out overflow-y-auto
            ${mobileFiltersOpen ? "translate-x-0" : "-translate-x-full"}
            dwide:relative dwide:z-auto dwide:translate-x-0 dwide:overflow-visible dwide:max-w-none
            dwide:transition-[width] dwide:min-h-0 dwide:shrink-0
            ${filterOpen ? "dwide:w-[380px]" : "dwide:w-14"}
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

        <div className="px-2 pb-4 dwide:absolute dwide:inset-0 dwide:p-0 dwide:flex dwide:min-h-0 dwide:w-full">
          <AdvancedSearchPanel
            fillHeight
            onToggle={setFilterOpen}
            onSearch={(appliedFilters) => {
              setAdvancedFilters(appliedFilters)
              const quick = appliedFilters.vehicleStatuses.length === 1
                ? paramFromStatus(appliedFilters.vehicleStatuses[0], vehicleStatuses)
                : null
              setPrevStatusKey(`${quick ?? ""}|${statusFromParam(quick, vehicleStatuses) ?? ""}`)
              setSearchParams(quick ? { status: quick } : {}, { replace: true })
              setMobileFiltersOpen(false)
            }}
            initialFilters={advancedFilters}
          />
        </div>
      </div>

      {/* ── Main content ─────────────────────────────────────── */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden bg-[#F4F4F4]">

        {/* ── Header row — "Filters" trigger (drawer mode) + Current Status
              (left) + CarFilterBar (right) ──
              flex-col on mobile so Current Status and the filter pills
              never have to squeeze onto one row; flex-row from sm up. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between px-3 sm:px-6 pt-4 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileFiltersOpen(true)}
              className="dwide:hidden relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3 py-2 text-xs font-medium text-gray-900 shadow-sm hover:bg-gray-50 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Filters
              {hasAnyFilter && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#FC7844]" />
              )}
            </button>
            {/* Same tabs as the Buyer home. */}
            <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {CONTENT_TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2.5 text-xs font-medium transition-all sm:px-4 ${
                    activeTab === tab ? "bg-gray-900 text-white" : "bg-white text-gray-900 hover:bg-gray-100"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
          <CarFilterBar carFilters={carFilters} setCarFilters={setCarFilters} />
        </div>

        {/* Results header */}
        <div className="px-3 sm:px-6 py-3 shrink-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-800">
            {isLoading ? (
              <span className="text-gray-400 animate-pulse text-xs">Fetching latest inventory...</span>
            ) : (
              <>
                <span className="text-[#FC7844] font-bold">{formattedAds.length}</span>
                Vehicles Available
                {hasAnyFilter && (
                  <button
                    onClick={resetAllFilters}
                    className="text-[11px] text-[#FC7844] hover:underline font-medium ml-1"
                  >
                    Reset filters
                  </button>
                )}
              </>
            )}
          </p>
        </div>

        {/* Table Container */}
        <div onClickCapture={rememberSpot} className="flex min-h-0 flex-1 flex-col px-3 sm:px-6 pb-6">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white border border-gray-100 shadow-sm rounded-xl">
            {isLoading ? (
              <div className="flex flex-1 min-h-[16rem] flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-4 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-gray-400">Loading dynamic data...</p>
              </div>
            ) : formattedAds.length === 0 ? (
              <div className="flex flex-1 min-h-[16rem] flex-col items-center justify-center text-sm text-gray-500">
                <p className="font-medium">No results found.</p>
                <p className="text-xs text-gray-400">Try adjusting your filters.</p>
              </div>
            ) : (
              // The rows scroll inside the card (header stays put) and load more as you reach the bottom; on narrow screens the
              // table also scrolls sideways inside it instead of widening the page.
              <DataTable
                fillHeight
                initialVisible={saved?.count}
                columns={CAR_COLUMNS}
                data={formattedAds}
                actions={{
                  key: "action",
                  label: "Action",
                  actions: [
                    {
                      label: "Message",
                      onClick: (car) => openChat(car),
                      hidden: (car) => !car.user || car.user === currentUser,
                    },
                  ],
                }}
                onRowClick={(car) => navigate(`/buyer/car/${car.id}`)}
              />
            )}
          </div>
        </div>

      </div>
    </div>
  )
}