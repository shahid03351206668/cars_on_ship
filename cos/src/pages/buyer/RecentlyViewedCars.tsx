// pages/RecentlyViewedCars.tsx
import { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { Clock, ChevronDown } from "lucide-react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useRecentlyWatched } from "../../store/useRecentlyWatched"

import {
  getAdsByIds,
  fetchFavoriteAds,
  fetchAPIAuthPost,
  type Ad,
  type FavoriteAdResponse,
} from "../../api/vehicles"

import { CarCard } from "../../components/ui/CarCard"

// ─── Types ────────────────────────────────────────────────────

type StatusFilter = "All" | "Available" | "Sold" | "In Transit"
type DaysFilter = "All" | "Today" | "Yesterday" | "Last 7 days" | "Last 30 days"

interface DateGroup {
  label: string
  date: string
  ids: string[]
}

// ─── Responsive card grid ──────────────────────────────────────
// This page renders inside AppLayout, whose sidebar only becomes part of
// the normal layout (eating ~260-293px of width) starting at `lg` (see
// AppLayout.tsx — the aside is `fixed ... lg:static`). Locking this grid to
// `lg:grid-cols-4` collided with that exact same breakpoint: the sidebar
// suddenly ate a big chunk of the content area right as we forced 4
// columns into it, squishing the cards instead of letting them settle to
// 3 first. Fix: keep the fluid auto-fill grid running continuously well
// past that sidebar breakpoint, and only hard-lock to 4 columns at a wider
// custom breakpoint where there's genuinely enough width left for 4
// comfortable columns (accounting for the sidebar already being present).
const CARD_GRID_CLASSES = `
  grid gap-3 sm:gap-4
  [grid-template-columns:repeat(auto-fill,minmax(140px,1fr))]
  min-[480px]:[grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]
  sm:[grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]
  min-[1300px]:grid-cols-4
`

// ─── Date helpers ───────────────────────────────────────────────
// These use the store's real per-ad `viewedAt` timestamps, not array
// position, so grouping and the days filter both reflect actual elapsed
// time.

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

// Whole calendar days between `to` and `from` (from - to), so a car viewed
// yesterday at 11pm and one viewed today at 1am both correctly land 1 day
// apart, regardless of the exact hour.
function dayDiff(from: Date, to: Date): number {
  const MS_PER_DAY = 1000 * 60 * 60 * 24
  return Math.round((startOfDay(from).getTime() - startOfDay(to).getTime()) / MS_PER_DAY)
}

function matchesDaysFilter(diff: number, filter: DaysFilter): boolean {
  switch (filter) {
    case "Today":
      return diff === 0
    case "Yesterday":
      return diff === 1
    case "Last 7 days":
      return diff >= 0 && diff <= 6
    case "Last 30 days":
      return diff >= 0 && diff <= 29
    case "All":
    default:
      return true
  }
}

function getGroupLabel(diff: number): string {
  if (diff <= 0) return "Today" // guards against clock skew / same-day rounding
  if (diff === 1) return "Yesterday"
  return `${diff} days ago`
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
}

// ─── Select Dropdown ──────────────────────────────────────────

function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: T[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-gray-700 whitespace-nowrap pl-3">{label}</span>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className="appearance-none text-xs font-medium bg-white border border-gray-300 rounded-lg pl-3 pr-7 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844] cursor-pointer text-gray-700 min-w-[140px]"
        >
          {options.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" />
      </div>
    </div>
  )
}

// ─── Section Header ───────────────────────────────────────────

function SectionHeader({ label, date }: { label: string; date: string }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <h2 className="text-sm font-bold text-gray-900">{label}</h2>
      <span className="text-xs text-gray-400">{date}</span>
      <div className="flex-1 h-px bg-gray-100" />
    </div>
  )
}

// ─── Empty State ──────────────────────────────────────────────

function EmptyState() {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mb-4">
        <Clock className="w-10 h-10 text-gray-300" />
      </div>
      <h3 className="text-base font-semibold text-gray-700 mb-1">No recently viewed cars</h3>
      <p className="text-sm text-gray-400 mb-6">Cars you view will appear here, grouped by date.</p>
      <button
        onClick={() => navigate("/buyer")}
        className="px-5 py-2.5 bg-[#FC7844] hover:bg-[#e8693a] text-white text-sm font-semibold rounded-xl transition-colors"
      >
        Browse Cars
      </button>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────

export default function RecentlyViewedCars() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All")
  const [daysFilter, setDaysFilter] = useState<DaysFilter>("All")

  const queryClient = useQueryClient()
  const adIds = useRecentlyWatched((s) => s.adIds)
  const viewedAt = useRecentlyWatched((s) => s.viewedAt)

  // Fetch all recently watched ads
  const { data: allAds = [], isLoading } = useQuery({
    queryKey: ["recentlyWatched", adIds],
    queryFn: () => getAdsByIds(adIds),
    enabled: adIds.length > 0,
    staleTime: 1000 * 60 * 5,
  })

  // Fetch favorites
  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    staleTime: 1000 * 60 * 5,
  })
  const favoriteAdIds = new Set(favoriteAds.map((f) => f.ad))

  // Toggle favorite mutation
  const { mutate: toggleFavorite, isPending } = useMutation({
    mutationFn: async ({ adName }: { adName: string }) => {
      return await fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: adName })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favoriteAds"] })
      queryClient.invalidateQueries({ queryKey: ["favoriteAdsCount"] })
    },
  })

  // Filter ads by status. Kept mutually exclusive so a car only ever
  // matches one bucket — "Available" previously matched anything with
  // sold !== 1, which meant "In Transit" cars (also not sold yet) were
  // silently included under "Available" too.
  const filteredAds = useMemo(() => {
    return allAds.filter((car) => {
      const isInTransit = !!car.vehicle_status?.toLowerCase().includes("transit")
      if (statusFilter === "Sold") return car.sold === 1
      if (statusFilter === "In Transit") return isInTransit
      if (statusFilter === "Available") return car.sold !== 1 && !isInTransit
      return true
    })
  }, [allAds, statusFilter])

  const adMap = useMemo(() => {
    const m = new Map<string, Ad>()
    filteredAds.forEach((ad) => m.set(ad.name, ad))
    return m
  }, [filteredAds])

  // Group by real elapsed days since each ad's `viewedAt` timestamp, and
  // apply the "Filter by days" dropdown against that same real timestamp —
  // both now reflect actual view time instead of array position.
  const groups = useMemo<DateGroup[]>(() => {
    const now = new Date()

    const rows = adIds
      .filter((id) => adMap.has(id))
      .map((id) => {
        const ts = viewedAt[id] ?? Date.now()
        const diff = dayDiff(now, new Date(ts))
        return { id, ts, diff }
      })
      .filter((row) => matchesDaysFilter(row.diff, daysFilter))

    const order: string[] = []
    const byLabel = new Map<string, { date: string; ids: string[] }>()

    rows.forEach(({ id, ts, diff }) => {
      const label = getGroupLabel(diff)
      if (!byLabel.has(label)) {
        order.push(label)
        byLabel.set(label, { date: formatDate(ts), ids: [] })
      }
      byLabel.get(label)!.ids.push(id)
    })

    return order.map((label) => ({ label, ...byLabel.get(label)! }))
  }, [adIds, adMap, daysFilter, viewedAt])

  const hasResults = groups.some((g) => g.ids.length > 0)

  return (
    <div className="min-h-screen bg-[#F4F4F4]">
      {/* Was `max-w-screen-[1610px]` — not a valid Tailwind utility (you
          can't combine max-w-screen with an arbitrary value like that), so
          it silently applied no max-width and no centering at all. Fixed
          to a real max-width + mx-auto, with its own responsive edge
          padding so it doesn't depend on the parent layout's spacing. */}
      <div className="max-w-none mx-auto  py-2 ">

        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div>
            <h1 className="text-lg font-bold text-gray-900">
              {adIds.length}{" "}
              <span className="font-normal text-gray-500">Cars recently viewed</span>
            </h1>
          </div>

          <div className="flex items-center gap-4 flex-wrap pr-2">
            <FilterSelect
              label="Filter by status"
              value={statusFilter}
              options={["All", "Available", "Sold", "In Transit"]}
              onChange={setStatusFilter}
            />
            <FilterSelect
              label="Filter by days"
              value={daysFilter}
              options={["All", "Today", "Yesterday", "Last 7 days", "Last 30 days"]}
              onChange={setDaysFilter}
            />
          </div>
        </div>

        {/* ── Loading ── */}
        {isLoading && (
          <div className="flex flex-col gap-8">
            {["Today", "Yesterday"].map((label) => (
              <div key={label}>
                <div className="flex items-center gap-3 mb-4">
                  <div className="h-4 w-16 bg-gray-200 rounded animate-pulse" />
                  <div className="h-3 w-24 bg-gray-100 rounded animate-pulse" />
                  <div className="flex-1 h-px bg-gray-100" />
                </div>
                <div className={CARD_GRID_CLASSES}>
                  {[1, 2, 3, 4].map((i) => (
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
              </div>
            ))}
          </div>
        )}

        {/* ── Empty ── */}
        {!isLoading && !hasResults && <EmptyState />}

        {/* ── Grouped Sections ── */}
        {!isLoading && hasResults && (
          <div className="space-y-10">
            {groups.map((group) => {
              const cars = group.ids.map((id) => adMap.get(id)).filter(Boolean) as Ad[]
              if (cars.length === 0) return null

              return (
                <section key={group.label}>
                  <SectionHeader label={group.label} date={group.date} />
                  <div className={CARD_GRID_CLASSES}>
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
                </section>
              )
            })}
          </div>
        )}

      </div>
    </div>
  )
}