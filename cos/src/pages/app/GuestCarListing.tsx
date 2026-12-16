import { useState, useEffect, useMemo, useRef, useCallback } from "react"
import { PRIORITY_MAKES } from "@/constants/priorityMakes"
import { useLocation } from "react-router-dom"
import { useViewerCurrency } from "@/lib/useMoney"
import {
  Car, SlidersHorizontal,ChevronDown,
  Bell, BellRing, Bookmark, BookmarkCheck,
} from "lucide-react"
import { useSavedSearches, useCarAlerts, useSavedSearchActions } from "@/hooks/useSavedSearches"
import { filtersKey } from "@/api/savedSearches"
import { buildSearchHeading, buildSearchSummary } from "@/utils/searchSummary"
import { useAds, useMakes, useGearboxes, useBodyTypes, useYears } from "../../hooks/useVehicles"
import type { Ad, Make } from "../../api/vehicles"
import { getCsrfToken, BASE_URL } from "../../api/vehicles"
import { useQuery } from "@tanstack/react-query"

import type { AdvancedFilters } from "../../components/AdvancedSearchPanel"
import FiltersSortDialog, { type DialogFilters } from "@/components/vehicle-filters/FiltersSortDialog"
import { CarCard } from "@/components/ui/CarCard"
import { useAuthStore } from "@/store/auth"
import AuthDialog from "@/components/ui/AuthDialog"
import { fetchFavoriteAds, fetchAPIAuthPost, type FavoriteAdResponse } from "../../api/vehicles"
import { useMutation, useQueryClient } from "@tanstack/react-query"

const ITEMS_PER_PAGE = 12

// What is kept (per history entry) when a car is opened from the list, so Back finds the list as it was.
const LISTING_KEY = "cos-guest-listing:"
interface SavedListing {
  count: number
  filters: Partial<AdvancedFilters>
  quickFilters: QuickFilters
  name: string
  offset: number
}
function readSavedListing(key: string): SavedListing | null {
  try {
    const raw = sessionStorage.getItem(LISTING_KEY + key)
    return raw ? (JSON.parse(raw) as SavedListing) : null
  } catch {
    return null
  }
}

// ─── Priority makes ─────────────────────────────────────────────
// Same list/behaviour as VehicleFilterPanel and AdvancedSearchPanel: these
// makes are pinned to the top of the Make dropdown (in this order,
// followed by a visual separator), then every other make follows.

// ─────────────────────────────────────────────────────────────
// Filter architecture — read this before touching any of the state below.
//
// There are exactly two independent state buckets, each owning a disjoint
// set of AdvancedFilters keys. This is deliberate: the previous version let
// Make/Model/Variant/simple-Year live in the same bucket as genuine Dialog
// fields, which meant the "active filter count" and the Dialog's prefill
// could each read a different, inconsistent picture of what was "active."
// Enforcing ownership at the boundary (right where filters arrive from the
// Hero) removes that possibility structurally, rather than patching it
// with more conditionals downstream.
//
//   quickFilters  → make, year (exact/simple only), price (exact), mileage
//                   (exact), gearboxes, bodyTypes. Owned by the pill row.
//                   Gearboxes/bodyTypes are the one deliberate exception:
//                   they're real fields inside the Dialog too, so picking
//                   them in either place is meant to update both.
//   filters       → every genuine Dialog-owned field, and ONLY those:
//                   yearFrom/yearTo (as a real range), priceFrom/priceTo,
//                   mileageFrom/mileageTo, eta, vehicleStatuses,
//                   engineSizeFrom/engineSizeTo, fromCountry/toCountry,
//                   fromCity/toCity, fromPort/toPort,
//                   fromPostingDate/toPostingDate, colours, doors, seats,
//                   fuelTypes, accelerations, driveTypes, bootSpaces,
//                   sellerTypes. NEVER make/model/variant/gearboxes/
//                   bodyTypes/a simple-Year mirror.
//
// Model travels with the make (quickFilters.model) and is applied to the
// results; it is dropped whenever the make changes or is cleared. Variant is
// still dropped at arrival (see splitStateFilters below).
//
// A Dialog "Apply" fully replaces `filters` (safe, since it's pure) and
// mirrors gearboxes/bodyTypes into quickFilters — but never touches
// quickFilters.make/year/price/mileage, since a Dialog action must never
// clear Quick-Search-owned state.
// ─────────────────────────────────────────────────────────────

// Every scalar/array key the Filter & Sort dialog actually renders. This is
// the single source of truth used both to compute the "N filters" badge and
// to build the Dialog's prefill — so the two can never disagree again.
const DIALOG_SCALAR_KEYS = [
  "make", "model", "yearFrom", "yearTo", "mileageFrom", "mileageTo", "eta",
  "priceFrom", "priceTo", "engineSizeFrom", "engineSizeTo",
  "fromCountry", "toCountry", "fromCity", "toCity",
  "fromPort", "toPort", "fromPostingDate", "toPostingDate",
] as const satisfies readonly (keyof AdvancedFilters)[]

const DIALOG_ARRAY_KEYS = [
  "vehicleStatuses", "colours", "doors", "seats", "fuelTypes",
  "accelerations", "driveTypes", "bootSpaces", "sellerTypes",
  "gearboxes", "bodyTypes",
] as const satisfies readonly (keyof AdvancedFilters)[]

function countDialogFilters(f: Partial<AdvancedFilters>): number {
  let count = 0
  for (const key of DIALOG_SCALAR_KEYS) if (f[key]) count++
  for (const key of DIALOG_ARRAY_KEYS) count += (f[key] as string[] | undefined)?.length ?? 0
  return count
}

// Splits a Hero-navigation filter object into the two owned buckets
// (dialogOwned / quick). This is the single source of truth for that
// split — used both for the component's initial state on mount and for
// updates while already mounted, so the two paths can never disagree.
function splitStateFilters(stateFilters: Partial<AdvancedFilters>): {
  dialogOwned: Partial<AdvancedFilters>
  quick: QuickFilters
} {
  // A "simple Year" is indistinguishable from a genuine range at the data
  // level (both are just yearFrom/yearTo) — the one reliable signal is
  // that Hero's Quick Year always mirrors the same value into both bounds
  // (see useVehicleFilterState.buildNavigationFilters). A real range from
  // the advanced panel will have yearFrom !== yearTo.
  const incomingIsSimpleYear =
    !!stateFilters.yearFrom && stateFilters.yearFrom === stateFilters.yearTo

  const dialogOwned: Partial<AdvancedFilters> = { ...stateFilters }
  delete dialogOwned.make
  delete dialogOwned.model
  delete dialogOwned.variant
  delete dialogOwned.gearboxes
  delete dialogOwned.bodyTypes
  delete dialogOwned.limit
  if (incomingIsSimpleYear) {
    delete dialogOwned.yearFrom
    delete dialogOwned.yearTo
  }

  const quick: QuickFilters = {
    make: stateFilters.make || undefined,
    model: stateFilters.make ? stateFilters.model || undefined : undefined,
    year: incomingIsSimpleYear ? stateFilters.yearFrom : undefined,
    price: undefined,
    mileage: undefined,
    gearboxes: stateFilters.gearboxes?.length ? stateFilters.gearboxes : undefined,
    bodyTypes: stateFilters.bodyTypes?.length ? stateFilters.bodyTypes : undefined,
  }

  return { dialogOwned, quick }
}

// ─────────────────────────────────────────────────────────────
// Hero — "Guest Car Listing" doctype (Single) + static bg image
// ─────────────────────────────────────────────────────────────

const HERO_BG_URL = `${BASE_URL}/files/${encodeURIComponent("GuestCarListing.png")}`
const HERO_HEIGHT = "400px"

const HERO_DOCTYPE = "Guest Car Listing"
const HERO_FIELDNAMES = ["heading", "sub_heading"] as const

async function fetchHeroContent(): Promise<Record<string, string>> {
  const url = new URL(
    `/api/resource/${encodeURIComponent(HERO_DOCTYPE)}/${encodeURIComponent(HERO_DOCTYPE)}`,
    BASE_URL
  )
  url.searchParams.append("fields", JSON.stringify(HERO_FIELDNAMES))

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) {
    throw new Error("Failed to load hero content")
  }

  const json = await res.json()
  return json?.data ?? {}
}

function useHeroContent() {
  return useQuery({
    queryKey: ["guest-car-listing-hero"],
    queryFn: fetchHeroContent,
    staleTime: 1000 * 60 * 5,
  })
}

function GuestListingHero() {
  const { data: hero } = useHeroContent()

  const heading = hero?.heading || ""
  const subHeading = hero?.sub_heading || ""

  return (
    <section
      className="relative w-full overflow-hidden bg-[#212123]"
      style={{ height: HERO_HEIGHT }}
    >
      <div
        className="absolute inset-0 bg-center bg-cover"
        style={{ backgroundImage: `url(${HERO_BG_URL})` }}
      />
      <div className="absolute inset-0 bg-black/50" />

      <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 text-center">
        <div
          role="heading"
          aria-level={1}
          className="text-white leading-tight text-[36px] sm:text-4xl md:text-[42px] lg:text-5xl [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: heading }}
        />
        <div
          className="mt-3 max-w-2xl text-[16px] leading-relaxed text-gray-200 sm:text-base md:text-lg [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: subHeading }}
        />
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Quick filter pills — Make, Price, Year, Mileage, Gearbox, Body Type
//
// Year / Price / Mileage are EXACT single values here, not ranges.
// ─────────────────────────────────────────────────────────────

type QuickFilterKey = "make" | "price" | "year" | "mileage" | "gearbox" | "bodyType"

interface QuickFilters {
  make?: string
  model?: string // belongs to the make: it is dropped whenever the make changes or is cleared
  price?: string
  year?: string
  mileage?: string
  gearboxes?: string[]
  bodyTypes?: string[]
}

const inputClass =
  "w-full bg-white border border-gray-200 text-gray-800 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#FC7844] placeholder-gray-400"

const selectClass =
  "w-full appearance-none bg-white border border-gray-200 text-gray-800 text-sm rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-[#FC7844] cursor-pointer"

const dropdownItemClass = (active: boolean) =>
  `w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center gap-2 ${
    active ? "bg-[#FC7844] text-white" : "text-gray-700 hover:bg-gray-100"
  }`

function QuickFilterCheckbox({ checked }: { checked: boolean }) {
  return (
    <span
      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
        checked ? "bg-white border-white" : "border-gray-400"
      }`}
    >
      {checked && (
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none">
          <path d="M1.5 5l2.5 2.5 4.5-4" stroke="#FC7844" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}

function QuickFiltersRow({
  quickFilters,
  onUpdate,
  onToggleArray,
  onClear,
  onOpenDialog,
  activeFilterCount,
}: {
  quickFilters: QuickFilters
  onUpdate: (updates: Partial<QuickFilters>) => void
  onToggleArray: (key: "gearboxes" | "bodyTypes", value: string) => void
  onClear: (key: QuickFilterKey) => void
  onOpenDialog: () => void
  activeFilterCount: number
}) {
  const filterCurrency = useViewerCurrency()
  const [openFilter, setOpenFilter] = useState<QuickFilterKey | null>(null)

  const { data: makes } = useMakes()
  const { data: gearboxes } = useGearboxes()
  const { data: bodyTypes } = useBodyTypes()
  const { data: years } = useYears()

  // Make options — priority makes pinned to the top (in PRIORITY_MAKES
  // order, followed by a visual separator), then every other make.
  // Mirrors VehicleFilterPanel / AdvancedSearchPanel's Make field so all
  // three places behave the same way.
  const priorityMakeOptions = PRIORITY_MAKES.flatMap((name) => {
    const match = (makes ?? []).find((m: Make) => m.name.toLowerCase() === name.toLowerCase())
    return match ? [{ value: match.name, label: match.name }] : []
  })
  const fullMakeOptions = (makes ?? []).map((m: Make) => ({ value: m.name, label: m.name }))

  useEffect(() => {
    if (!openFilter) return
    const handler = (e: MouseEvent) => {
      const el = document.getElementById("quick-filters-bar")
      if (el && !el.contains(e.target as Node)) setOpenFilter(null)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [openFilter])

  // Lock body scroll while the mobile bottom-sheet is open — mirrors the
  // same behavior CarsSection uses for its own filter pills on AppHome, so
  // the sheet doesn't fight with the page scrolling underneath it.
  useEffect(() => {
    if (!openFilter) return

    const isMobile = window.innerWidth < 640 // matches Tailwind's `sm` breakpoint
    if (!isMobile) return

    const scrollY = window.scrollY
    const { body } = document

    body.style.position = "fixed"
    body.style.top = `-${scrollY}px`
    body.style.left = "0"
    body.style.right = "0"
    body.style.overflow = "hidden"

    return () => {
      body.style.position = ""
      body.style.top = ""
      body.style.left = ""
      body.style.right = ""
      body.style.overflow = ""
      window.scrollTo(0, scrollY)
    }
  }, [openFilter])

  const toggleFilter = (key: QuickFilterKey) =>
    setOpenFilter((prev) => (prev === key ? null : key))

  const isActive = (key: QuickFilterKey): boolean => ({
    make:     !!quickFilters.make,
    price:    !!quickFilters.price,
    year:     !!quickFilters.year,
    mileage:  !!quickFilters.mileage,
    gearbox:  !!quickFilters.gearboxes?.length,
    bodyType: !!quickFilters.bodyTypes?.length,
  }[key])

  const labels: Record<QuickFilterKey, string> = {
    make: quickFilters.make || "Make",
    price: quickFilters.price ? `${filterCurrency} ${quickFilters.price}` : "Price",
    year: quickFilters.year || "Year",
    mileage: quickFilters.mileage ? `${quickFilters.mileage} mi` : "Mileage",
    gearbox: quickFilters.gearboxes?.length ? quickFilters.gearboxes.join(", ") : "Gear box",
    bodyType: quickFilters.bodyTypes?.length ? quickFilters.bodyTypes.join(", ") : "Body type",
  }

  const pillClass = (key: QuickFilterKey) =>
    `flex max-w-[180px] items-center gap-1.5 truncate rounded-lg border px-4 py-2 text-sm font-medium transition-all duration-150 ${
      isActive(key)
        ? "border-[#212123] bg-[#212123] text-white"
        : openFilter === key
        ? "border-[#212123] bg-white text-[#212123]"
        : "border-gray-300 bg-white text-[#212123] hover:border-gray-400"
    }`

  const yearOptions = (years ?? []).map((y) => ({
    value: String(y.name),
    label: String(y.year ?? y.name),
  }))

  const filterConfigs: { key: QuickFilterKey; content: React.ReactNode }[] = [
    {
      key: "make",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">Make</label>
          <div className="relative">
            <select
              value={quickFilters.make ?? ""}
              onChange={(e) => onUpdate({ make: e.target.value || undefined })}
              className={selectClass}
            >
              <option value="">All</option>
              {priorityMakeOptions.map((m) => (
                <option key={`priority-${m.value}`} value={m.value}>{m.label}</option>
              ))}
              {priorityMakeOptions.length > 0 && (
                <option value="" disabled>──────────</option>
              )}
              {fullMakeOptions.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
          <button
            onClick={() => setOpenFilter(null)}
            className="w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-2 rounded-lg transition-colors"
          >
            Apply
          </button>
        </div>
      ),
    },
    {
      key: "price",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">Exact Price ({filterCurrency})</label>
          <input
            type="number" placeholder="e.g. 15000"
            value={quickFilters.price ?? ""}
            onChange={(e) => onUpdate({ price: e.target.value || undefined })}
            className={inputClass}
          />
          <button onClick={() => setOpenFilter(null)} className="w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-2 rounded-lg transition-colors">
            Apply
          </button>
        </div>
      ),
    },
    {
      key: "year",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">Year</label>
          <div className="relative">
            <select
              value={quickFilters.year ?? ""}
              onChange={(e) => onUpdate({ year: e.target.value || undefined })}
              className={selectClass}
            >
              <option value="">Any</option>
              {yearOptions.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
          <button onClick={() => setOpenFilter(null)} className="w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-2 rounded-lg transition-colors">
            Apply
          </button>
        </div>
      ),
    },
    {
      key: "mileage",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">Exact Mileage</label>
          <input
            type="number" placeholder="e.g. 50000"
            value={quickFilters.mileage ?? ""}
            onChange={(e) => onUpdate({ mileage: e.target.value || undefined })}
            className={inputClass}
          />
          <button onClick={() => setOpenFilter(null)} className="w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-2 rounded-lg transition-colors">
            Apply
          </button>
        </div>
      ),
    },
    {
      key: "gearbox",
      content: (
        <div className="flex flex-col gap-1 w-full sm:w-48">
          <label className="text-sm font-medium text-gray-700 mb-1 block">Gear Box Type</label>
          <button onClick={() => { onUpdate({ gearboxes: [] }); setOpenFilter(null) }} className={dropdownItemClass(!quickFilters.gearboxes?.length)}>
            All
          </button>
          {gearboxes?.map((g) => (
            <button key={g.name} onClick={() => onToggleArray("gearboxes", g.name)} className={dropdownItemClass(!!quickFilters.gearboxes?.includes(g.name))}>
              <QuickFilterCheckbox checked={!!quickFilters.gearboxes?.includes(g.name)} />
              {g.name}
            </button>
          ))}
          <button onClick={() => setOpenFilter(null)} className="mt-2 w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-1.5 rounded-lg transition-colors">
            Apply
          </button>
        </div>
      ),
    },
    {
      key: "bodyType",
      content: (
        <div className="flex flex-col gap-1 w-full sm:w-52">
          <label className="text-sm font-medium text-gray-700 mb-1 block">Body Type</label>
          <div className="max-h-60 overflow-y-auto flex flex-col gap-0.5 pr-1">
            <button onClick={() => { onUpdate({ bodyTypes: [] }); setOpenFilter(null) }} className={dropdownItemClass(!quickFilters.bodyTypes?.length)}>
              All
            </button>
            {bodyTypes?.map((b) => (
              <button key={b.name} onClick={() => onToggleArray("bodyTypes", b.name)} className={dropdownItemClass(!!quickFilters.bodyTypes?.includes(b.name))}>
                <QuickFilterCheckbox checked={!!quickFilters.bodyTypes?.includes(b.name)} />
                {b.name}
              </button>
            ))}
          </div>
          <button onClick={() => setOpenFilter(null)} className="mt-2 w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-1.5 rounded-lg transition-colors">
            Apply
          </button>
        </div>
      ),
    },
  ]

  return (
    <div
      id="quick-filters-bar"
      className="mx-auto flex max-w-none lg:w-[76%] flex-wrap items-center gap-2 px-4 pb-4 pt-6 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        {filterConfigs.map(({ key, content }) => (
          <div key={key} className="relative">
            <button onClick={() => toggleFilter(key)} className={pillClass(key)}>
              <span className="truncate">{labels[key]}</span>
              {isActive(key) ? (
                <span
                  onClick={(e) => { e.stopPropagation(); onClear(key) }}
                  className="ml-0.5 shrink-0 text-white/80 hover:text-white text-lg leading-none"
                >
                  ×
                </span>
              ) : (
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    openFilter === key ? "rotate-180" : ""
                  }`}
                />
              )}
            </button>
            {openFilter === key && (
              <>
                {/* Mobile (< sm): full-width bottom sheet, can never overflow the screen */}
                <div
                  className="sm:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/40 animate-in fade-in duration-150"
                  onClick={() => setOpenFilter(null)}
                >
                  <div
                    className="w-full max-h-[75vh] overflow-y-auto overflow-x-hidden bg-white rounded-t-2xl p-5 pb-6 animate-in slide-in-from-bottom duration-200 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base font-semibold text-[#212123]">{labels[key]}</h3>
                      <button
                        onClick={() => setOpenFilter(null)}
                        className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
                        aria-label="Close"
                      >
                        ×
                      </button>
                    </div>
                    {content}
                  </div>
                </div>

                {/* Desktop (sm+): original floating dropdown, clamped so it can't
                    push past the viewport edge even for pills near the right side */}
                <div className="hidden sm:block absolute top-full left-0 mt-2 z-50 bg-white border border-gray-200 rounded-xl shadow-xl p-4 max-w-[calc(100vw-2rem)] animate-in fade-in slide-in-from-top-1 duration-150">
                  {content}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      <button
        onClick={onOpenDialog}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#FC7844] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#e86a35] sm:mt-0 sm:ml-auto sm:w-auto"
      >
        <SlidersHorizontal className="h-4 w-4" />
        Filters and sort
        {activeFilterCount > 0 && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] font-bold text-[#FC7844]">
            {activeFilterCount}
          </span>
        )}
      </button>
    </div>
  )
}




// ─── Car Card (wraps shared CarCard with guest/auth-aware behavior) ──
function GuestListingCarCard({ car }: { car: Ad }) {
  const { user, isAuthenticated } = useAuthStore()
  const isBuyer = !!user?.roles?.includes("Buyer")
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const queryClient = useQueryClient()

  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    enabled: isAuthenticated && isBuyer,
    staleTime: 1000 * 60 * 5,
  })
  const isFavorite = isAuthenticated && isBuyer && favoriteAds.some((f) => f.ad === car.name)

  const { mutate: toggleFavorite, isPending: isFavoritePending } = useMutation({
    mutationFn: async () =>
      await fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: car.name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favoriteAds"] })
    },
  })

  const handleFavoriteToggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!isAuthenticated || !isBuyer) {
      setShowAuthDialog(true)
      return
    }
    if (isFavoritePending) return
    toggleFavorite()
  }

  return (
    <>
      <CarCard
        car={car}
        isFavorite={isFavorite}
        onFavoriteToggle={handleFavoriteToggle}
        isLoading={isFavoritePending}
        showMessageButton={isAuthenticated && isBuyer}
        cardLinkPath={`/cars/${car.name}`}
      />

      {showAuthDialog && (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 backdrop-blur-md"
          onClick={() => setShowAuthDialog(false)}
        >
          <div
            className="relative grid w-full max-w-[900px] md:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowAuthDialog(false)}
              className="absolute text-lg text-black top-4 right-4 hover:text-gray-700 transition-colors z-10"
              aria-label="Close dialog"
            >
              ✕
            </button>
            <AuthDialog onClose={() => setShowAuthDialog(false)} />
          </div>
        </div>
      )}
    </>
  )
}

// ─── Skeleton Card ────────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#212123]/[0.07]">
      <div className="h-52 animate-pulse bg-[#F4F4F4]" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-2/3 animate-pulse rounded bg-[#F4F4F4]" />
        <div className="h-3 w-2/5 animate-pulse rounded bg-[#F4F4F4]" />
        <div className="flex gap-1.5 pt-1">
          <div className="h-6 w-14 animate-pulse rounded-lg bg-[#F4F4F4]" />
          <div className="h-6 w-16 animate-pulse rounded-lg bg-[#F4F4F4]" />
          <div className="h-6 w-12 animate-pulse rounded-lg bg-[#F4F4F4]" />
        </div>
        <div className="flex items-center justify-between border-t border-black/[0.06] pt-3.5">
          <div className="h-6 w-1/3 animate-pulse rounded bg-[#F4F4F4]" />
          <div className="h-8 w-16 animate-pulse rounded-lg bg-[#F4F4F4]" />
        </div>
      </div>
    </div>
  )
}

// ─── Save this Search / Alert Me ──────────────────────────────────
// Backed by the "Saved Search" and "Car Alert" doctypes. "Saved" is derived,
// not stored: the current filters are compared against the user's saved
// searches (see filtersKey), so the button is right after a reload, or when
// the same filters are reached any other way.
const searchActionBase =
  "inline-flex items-center justify-center gap-[10px] h-[36px] px-[21px] rounded-[7px] text-[17px] font-normal whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
const searchActionOutline = `${searchActionBase} border border-[#212123] bg-white text-[#212123] hover:bg-[#212123]/5`
const searchActionActive = `${searchActionBase} bg-[#212123] text-white hover:bg-[#111113]`

function SaveSearchActions({ filters }: { filters: Partial<AdvancedFilters> }) {
  const { isAuthenticated } = useAuthStore()
  const { data: saved = [] } = useSavedSearches()
  const { data: alerts = [] } = useCarAlerts()
  const { save, remove, addAlert, removeAlert } = useSavedSearchActions()
  const [showAuth, setShowAuth] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const key = filtersKey(filters)
  const hasFilters = key !== "{}"
  const current = saved.find((s) => s.key === key)
  const alert = current ? alerts.find((a) => a.saved_search === current.name) : undefined
  const busy = save.isPending || remove.isPending || addAlert.isPending || removeAlert.isPending

  // Nothing to save or alert on until at least one filter is chosen.
  if (!hasFilters) return null

  const run = async (action: () => Promise<unknown>) => {
    if (!isAuthenticated) { setShowAuth(true); return }
    if (busy) return
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.")
    }
  }

  const toggleSave = () =>
    run(async () => {
      if (current) await remove.mutateAsync(current.name)
      else await save.mutateAsync({ title: buildSearchSummary(filters), filters })
    })

  // Setting an alert on a search that isn't saved yet saves it first — an
  // alert always points at a Saved Search.
  const toggleAlert = () =>
    run(async () => {
      if (alert) {
        await removeAlert.mutateAsync(alert.name)
        return
      }
      const target = current ?? (await save.mutateAsync({ title: buildSearchSummary(filters), filters }))
      await addAlert.mutateAsync(target.name)
    })

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={toggleSave}
          disabled={!hasFilters || busy}
          className={current ? `${searchActionActive} sm:min-w-[120px]` : `${searchActionOutline} sm:min-w-[199px]`}
        >
          {current ? <BookmarkCheck className="w-[18px] h-[18px]" /> : <Bookmark className="w-[18px] h-[18px]" />}
          {current ? "Saved" : "Save this Search"}
        </button>
        <button
          type="button"
          onClick={toggleAlert}
          disabled={!hasFilters || busy}
          className={alert ? `${searchActionActive} sm:min-w-[141px]` : `${searchActionOutline} sm:min-w-[306px]`}
        >
          {alert ? <BellRing className="w-[22px] h-[22px]" /> : <Bell className="w-[22px] h-[22px]" />}
          {alert ? "Alert set" : "Alert Me on Matching Vehicles"}
        </button>
      </div>
      {error && <p className="mt-2 w-full text-sm text-red-600">{error}</p>}

      {showAuth && (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 backdrop-blur-md"
          onClick={() => setShowAuth(false)}
        >
          <div
            className="relative grid w-full max-w-[900px] md:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowAuth(false)}
              className="absolute text-lg text-black top-4 right-4 hover:text-gray-700 transition-colors z-10"
              aria-label="Close dialog"
            >
              ✕
            </button>
            <AuthDialog onClose={() => setShowAuth(false)} />
          </div>
        </div>
      )}
    </>
  )
}

// ─── Main Page ────────────────────────────────────────────────────
export default function GuestCarListing() {
  const location = useLocation()
  const stateFilters = useMemo(
    () => (location.state ?? {}) as Partial<AdvancedFilters>,
    [location.state]
  )

  // See the "Filter architecture" note above — these buckets are
  // deliberately disjoint in what they own. Variant is intentionally NOT
  // tracked (no UI for it here); model rides along with the make.
  //
  // splitStateFilters is the ONE place that turns an incoming search into
  // { dialogOwned, quick }, used both for the initial state and for a new
  // search arriving while /cars is already mounted.
  // Coming back from a car's page (Back button) the list is put as it was: same filters, same number of cars loaded,
  // scrolled to the car that was opened.
  const [saved] = useState(() => readSavedListing(location.key))
  const [filters, setFilters] = useState<Partial<AdvancedFilters>>(
    () => saved?.filters ?? splitStateFilters(stateFilters).dialogOwned
  )
  const [quickFilters, setQuickFilters] = useState<QuickFilters>(
    () => saved?.quickFilters ?? splitStateFilters(stateFilters).quick
  )
  const [visibleCount, setVisibleCount] = useState(() => saved?.count ?? ITEMS_PER_PAGE)
  const [filterDialogOpen, setFilterDialogOpen] = useState(false)

  // Adjust-during-render pattern (not useEffect) — handles /cars already
  // being mounted when a NEW Hero search arrives, which the useState
  // initializers above only cover on first mount.
  const [prevStateFilters, setPrevStateFilters] = useState(stateFilters)
  if (stateFilters !== prevStateFilters) {
    setPrevStateFilters(stateFilters)
    const { dialogOwned, quick } = splitStateFilters(stateFilters)
    setFilters(dialogOwned)
    setQuickFilters(quick)
    setVisibleCount(ITEMS_PER_PAGE)
  }

  // What the search API actually receives — recombines the two remaining
  // buckets (the model is included only together with its make). Quick's simple Year, when present, wins over any Dialog-owned
  // range (mirrors the exact same fallback Hero's own
  // buildNavigationFilters uses: yearFrom = yearFrom || year). Since
  // `filters` never holds a simple-Year mirror, there's no ambiguity about
  // which one is "real" here.
  const mergedFilters: Partial<AdvancedFilters> = {
    ...filters,
    ...(quickFilters.make ? { make: quickFilters.make } : {}),
    ...(quickFilters.make && quickFilters.model ? { model: quickFilters.model } : {}),
    ...(quickFilters.year ? { yearFrom: quickFilters.year, yearTo: quickFilters.year } : {}),
    ...(quickFilters.price ? { priceFrom: quickFilters.price, priceTo: quickFilters.price } : {}),
    ...(quickFilters.mileage ? { mileageFrom: quickFilters.mileage, mileageTo: quickFilters.mileage } : {}),
    ...(quickFilters.gearboxes?.length ? { gearboxes: quickFilters.gearboxes } : {}),
    ...(quickFilters.bodyTypes?.length ? { bodyTypes: quickFilters.bodyTypes } : {}),
  }

  const { data: ads = [], isLoading, error } = useAds(mergedFilters, { forVisitorCountry: true })

  const currentAds = ads.slice(0, visibleCount)
  const hasMore = visibleCount < ads.length

  // More cars load as the end of the list comes into view.
  const observer = useRef<IntersectionObserver | null>(null)
  const sentinel = useCallback(
    (node: HTMLDivElement | null) => {
      observer.current?.disconnect()
      if (!node || !hasMore) return
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) setVisibleCount((n) => n + ITEMS_PER_PAGE)
        },
        { rootMargin: "700px 0px" }
      )
      observer.current.observe(node)
    },
    // visibleCount: look again after every batch (the end may still be on screen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasMore, visibleCount]
  )

  // Remember what is needed to come back to this spot when a car is opened.
  const rememberSpot = (e: React.MouseEvent) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-ad-name]")
    if (!card) return
    const state: SavedListing = {
      count: visibleCount,
      filters,
      quickFilters,
      name: card.dataset.adName ?? "",
      offset: (card.firstElementChild ?? card).getBoundingClientRect().top, // the wrapper itself has no box of its own
    }
    try {
      sessionStorage.setItem(LISTING_KEY + location.key, JSON.stringify(state))
    } catch {
      // storage full or blocked: the list simply opens at the top
    }
  }

  // Back from a car: scroll to the car that was opened, once the list is on screen (after the app's own
  // scroll-to-top on a page change).
  const restored = useRef(false)
  useEffect(() => {
    const spot = saved
    if (restored.current || !spot?.name || isLoading || ads.length === 0) return
    restored.current = true
    let tries = 0
    const go = () => {
      const el = document.querySelector<HTMLElement>(`[data-ad-name="${CSS.escape(spot.name)}"]`)
      const box = el?.firstElementChild ?? el
      if (box) window.scrollTo(0, box.getBoundingClientRect().top + window.scrollY - spot.offset)
      if (++tries < 4) setTimeout(go, 80) // pictures loading can shift the page a little
    }
    requestAnimationFrame(() => requestAnimationFrame(go))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, ads.length])

  // What the Dialog sees, and what its "N filters" badge counts, are built
  // from this ONE object — that's what guarantees they can never disagree.
  // `filters` is already pure (no make/model/variant/gearboxes/bodyTypes/
  // simple-Year), so gearboxes/bodyTypes are the only keys that need to be
  // layered on from quickFilters (their one legitimate dual-citizen case).
  const dialogView: Partial<AdvancedFilters> = {
    ...filters,
    make: quickFilters.make,
    model: quickFilters.model,
    gearboxes: quickFilters.gearboxes,
    bodyTypes: quickFilters.bodyTypes,
  }

  const activeFilterCount = countDialogFilters(dialogView)

  // Dialog Apply — replaces ONLY the Dialog-owned bucket. Gearboxes/
  // bodyTypes get mirrored into quickFilters (dual-citizens); make/year/
  // price/mileage (quick-owned) are left completely untouched, since a
  // Dialog action must never clear Quick-Search state.
  const handleDialogSearch = (newDialogFilters: Partial<AdvancedFilters>) => {
    const { gearboxes, bodyTypes, make, model, ...restDialogFilters } = newDialogFilters
    setFilters(restDialogFilters)
    setQuickFilters((prev) => ({
      ...prev,
      make: make || undefined,
      model: make ? model || undefined : undefined,
      gearboxes: gearboxes?.length ? gearboxes : [],
      bodyTypes: bodyTypes?.length ? bodyTypes : [],
    }))
    setVisibleCount(ITEMS_PER_PAGE)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const updateQuickFilter = (updates: Partial<QuickFilters>) => {
    // a different make has different models, so the model is dropped with it
    setQuickFilters((prev) => ({ ...prev, ...updates, ...("make" in updates && updates.make !== prev.make ? { model: undefined } : {}) }))
    setVisibleCount(ITEMS_PER_PAGE)
  }

  const toggleQuickArrayFilter = (key: "gearboxes" | "bodyTypes", value: string) => {
    setQuickFilters((prev) => {
      const arr = prev[key] ?? []
      return {
        ...prev,
        [key]: arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value],
      }
    })
    setVisibleCount(ITEMS_PER_PAGE)
  }

  const clearQuickFilter = (key: QuickFilterKey) => {
    const clearMap: Record<QuickFilterKey, Partial<QuickFilters>> = {
      make:     { make: undefined, model: undefined },
      price:    { price: undefined },
      year:     { year: undefined },
      mileage:  { mileage: undefined },
      gearbox:  { gearboxes: [] },
      bodyType: { bodyTypes: [] },
    }
    setQuickFilters((prev) => ({ ...prev, ...clearMap[key] }))
    setVisibleCount(ITEMS_PER_PAGE)
  }

  return (
    <div className="min-h-screen bg-white">
      <GuestListingHero />

      {/* ── Quick filter pills + Filters and sort button ── */}
      <div className="bg-white">
        <QuickFiltersRow
          quickFilters={quickFilters}
          onUpdate={updateQuickFilter}
          onToggleArray={toggleQuickArrayFilter}
          onClear={clearQuickFilter}
          onOpenDialog={() => setFilterDialogOpen(true)}
          activeFilterCount={activeFilterCount}
        />
      </div>

      {/* ── Results grid ── */}
      <div className="mx-auto max-w-none lg:w-[76%] px-4 pb-16 sm:px-6">
        <div className="mb-6 flex flex-wrap items-start gap-x-[34px] gap-y-4 pt-6">
          <div>
            <h1 className="font-['Karla',sans-serif] text-[28px] font-medium leading-normal text-black sm:text-[34px] lg:text-[40px]">
              {buildSearchHeading(mergedFilters)}
            </h1>
            <p className="font-['Karla',sans-serif] text-[17px] font-normal text-black">
              {isLoading ? (
                <span className="inline-block h-4 w-24 animate-pulse rounded bg-black/10 align-middle" />
              ) : (
                `${ads.length.toLocaleString()} Result${ads.length === 1 ? "" : "s"}`
              )}
            </p>
          </div>
          <div className="lg:mt-[7px]">
            <SaveSearchActions filters={mergedFilters} />
          </div>
        </div>

        {isLoading && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: ITEMS_PER_PAGE }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white ring-1 ring-black/[0.06]">
              <Car className="h-7 w-7 text-[#FC7844]" />
            </div>
            <p className="mb-1 text-sm font-semibold text-[#212123]">We couldn't load the inventory</p>
            <p className="text-xs text-black/45">Check your connection and refresh the page to try again.</p>
          </div>
        )}

        {!isLoading && !error && ads.length === 0 && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-white shadow-sm ring-1 ring-black/[0.06]">
              <Car className="h-10 w-10 text-black/20" />
            </div>
            <p className="mb-1 text-base font-bold text-[#212123]">No cars match these filters</p>
            <p className="mb-6 text-sm text-black/45">Widen your search or clear the filters to see the full range.</p>
            <button
              onClick={() => { setFilters({}); setQuickFilters({}); setVisibleCount(ITEMS_PER_PAGE) }}
              className="rounded-xl bg-[#212123] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#111113]"
            >
              Clear all filters
            </button>
          </div>
        )}

        {!isLoading && !error && currentAds.length > 0 && (
          <>
            <div onClickCapture={rememberSpot} className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {currentAds.map((car) => (
                <div key={car.name} data-ad-name={car.name} className="contents">
                  <GuestListingCarCard car={car} />
                </div>
              ))}
            </div>
            {hasMore && (
              <div ref={sentinel} className="flex justify-center py-8">
                <div className="size-6 animate-spin rounded-full border-2 border-[#FC7844] border-t-transparent" />
              </div>
            )}
          </>
        )}
      </div>

      {/* ── "Filters and sort" popup ── */}
      <FiltersSortDialog
        open={filterDialogOpen}
        onClose={() => setFilterDialogOpen(false)}
        onSearch={handleDialogSearch}
        initialFilters={dialogView as Partial<DialogFilters>}
      />
    </div>
  )
}