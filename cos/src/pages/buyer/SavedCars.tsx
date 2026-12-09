import { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { Heart, ChevronDown } from "lucide-react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  fetchFavoriteAds,
  fetchAPIAuthPost,
  getAdsByIds,
  type Ad,
  type FavoriteAdResponse,
} from "../../api/vehicles"
import { CarCard } from "../../components/ui/CarCard"
import { useMakes, useModels } from "../../hooks/useVehicles"
import type { Make, Model } from "../../api/vehicles"

const CARD_GRID_CLASSES = `
  grid gap-3 sm:gap-4
  [grid-template-columns:repeat(auto-fill,minmax(140px,1fr))]
  min-[480px]:[grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]
  sm:[grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]
  min-[1300px]:grid-cols-4
`

type StatusFilter = "Any" | "Available" | "Sold" | "In Transit"

// ─── Filter Select ────────────────────────────────────────────

function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: { value: string; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-gray-700 whitespace-nowrap pl-3">{label}</span>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          disabled={disabled}
          className="appearance-none text-xs font-medium bg-white border border-gray-300 rounded-lg pl-3 pr-7 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844] cursor-pointer text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed min-w-[140px]"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" />
      </div>
    </div>
  )
}

// ─── Empty State ──────────────────────────────────────────────

function EmptyState() {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mb-4">
        <Heart className="w-10 h-10 text-gray-300" />
      </div>
      <h3 className="text-base font-semibold text-gray-700 mb-1">No saved cars yet</h3>
      <p className="text-sm text-gray-400 mb-6">Cars you like will appear here.</p>
      <button
        onClick={() => navigate("/buyer/browse")}
        className="px-5 py-2.5 bg-[#FC7844] hover:bg-[#e8693a] text-white text-sm font-semibold rounded-xl transition-colors"
      >
        Browse Cars
      </button>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────

export default function SavedCars() {
  const queryClient = useQueryClient()

  // ── Filters ──────────────────────────────────────────────────
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("Any")
  const [makeFilter, setMakeFilter] = useState("")
  const [modelFilter, setModelFilter] = useState("")

  // ── Makes & Models ───────────────────────────────────────────
  const { data: makes } = useMakes()
  const { data: models } = useModels(makeFilter)

  // ── Fetch favorite ad references ─────────────────────────────
  const { data: favoriteAds = [], isLoading: favLoading } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    staleTime: 1000 * 60 * 5,
  })

  const favoriteAdIds = favoriteAds.map((f) => f.ad)

  // ── Fetch full ad details ────────────────────────────────────
  const { data: cars = [], isLoading: carsLoading } = useQuery<Ad[]>({
    queryKey: ["savedCars", favoriteAdIds],
    queryFn: () => getAdsByIds(favoriteAdIds),
    enabled: favoriteAdIds.length > 0,
    staleTime: 1000 * 60 * 5,
  })

  const isLoading = favLoading || carsLoading

  // ── Toggle favorite ──────────────────────────────────────────
  const { mutate: toggleFavorite, isPending } = useMutation({
    mutationFn: async ({ adName }: { adName: string }) => {
      return await fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: adName })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favoriteAds"] })
      queryClient.invalidateQueries({ queryKey: ["savedCars"] })
      queryClient.invalidateQueries({ queryKey: ["favoriteAdsCount"] })
    },
  })

  // ── Client-side filtering ────────────────────────────────────
  const filteredCars = useMemo(() => {
    return cars.filter((car) => {
      // Status filter
      const isInTransit = !!car.vehicle_status?.toLowerCase().includes("transit")
      if (statusFilter === "Sold" && car.sold !== 1) return false
      if (statusFilter === "In Transit" && !isInTransit) return false
      if (statusFilter === "Available" && (car.sold === 1 || isInTransit)) return false

      // Make filter
      if (makeFilter && car.make !== makeFilter) return false

      // Model filter
      if (modelFilter && car.model !== modelFilter) return false

      return true
    })
  }, [cars, statusFilter, makeFilter, modelFilter])

  // ── Make options ─────────────────────────────────────────────
  const makeOptions = [
    { value: "", label: "All" },
    ...(makes ?? []).map((m: Make) => ({ value: m.name, label: m.name })),
  ]

  // ── Model options ────────────────────────────────────────────
  const modelOptions = [
    { value: "", label: "All" },
    ...(models ?? []).map((m: Model) => ({ value: m.name, label: m.name })),
  ]

  return (
    <div className="min-h-screen bg-[#F4F4F4]">
      <div className="max-w-none mx-auto py-2">

        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div>
            <h1 className="text-lg font-bold text-gray-900">
              {favoriteAdIds.length}{" "}
              <span className="font-normal text-gray-500">Cars saved</span>
            </h1>
          </div>

          <div className="flex items-center gap-4 flex-wrap pr-2">
            <FilterSelect
              label="Filter by status"
              value={statusFilter}
              options={[
                { value: "Any", label: "Any" },
                { value: "Available", label: "Available" },
                { value: "Sold", label: "Sold" },
                { value: "In Transit", label: "In Transit" },
              ]}
              onChange={(v) => setStatusFilter(v as StatusFilter)}
            />
            <FilterSelect
              label="Make"
              value={makeFilter}
              options={makeOptions}
              onChange={(v) => {
                setMakeFilter(v)
                setModelFilter("")
              }}
            />
            <FilterSelect
              label="Models"
              value={modelFilter}
              options={modelOptions}
              onChange={setModelFilter}
              disabled={!makeFilter}
            />
          </div>
        </div>

        {/* ── Loading ── */}
        {isLoading && (
          <div className={CARD_GRID_CLASSES}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-100 overflow-hidden animate-pulse">
                <div className="aspect-[4/3] bg-gray-100" />
                <div className="p-3 space-y-2">
                  <div className="h-3 bg-gray-100 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                  <div className="h-4 bg-gray-100 rounded w-1/3" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Empty ── */}
        {!isLoading && filteredCars.length === 0 && <EmptyState />}

        {/* ── Grid ── */}
        {!isLoading && filteredCars.length > 0 && (
          <div className={CARD_GRID_CLASSES}>
            {filteredCars.map((car) => (
              <CarCard
                key={car.name}
                car={car}
                isFavorite={true}
                onFavoriteToggle={(e) => {
                  e.stopPropagation()
                  if (isPending) return
                  toggleFavorite({ adName: car.name })
                }}
                isLoading={isPending}
                cardLinkPath={`/buyer/car/${car.name}`}
              />
            ))}
          </div>
        )}

      </div>
    </div>
  )
}