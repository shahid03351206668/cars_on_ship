import { useState, useRef, useEffect, useLayoutEffect } from "react"
import { useViewerCurrency } from "@/lib/useMoney"
import { ChevronDown } from "lucide-react"
import {
  useMakes, useModels, useGearboxes, useBodyTypes, useYears,
} from "../../hooks/useVehicles"
import type { Make, Model } from "../../api/vehicles"
import type { CarFilterKey, CarFilters } from "../../lib/carFilters"

// ─── Car Filter Bar ────────────────────────────────────────

export default function CarFilterBar({
  carFilters,
  setCarFilters,
}: {
  carFilters: CarFilters
  setCarFilters: React.Dispatch<React.SetStateAction<CarFilters>>
}) {
  const filterCurrency = useViewerCurrency()
  const [openFilter, setOpenFilter] = useState<CarFilterKey | null>(null)
  const filterBarRef = useRef<HTMLDivElement>(null)

  // Ref to whichever desktop dropdown panel is currently open (only one
  // can be open at a time), plus the horizontal correction we apply to
  // keep it from overflowing past the surrounding content area.
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [dropdownOffset, setDropdownOffset] = useState(0)

  const { data: makes } = useMakes()
  const { data: models } = useModels(carFilters.make ?? "")
  const { data: gearboxes } = useGearboxes()
  const { data: bodyTypes } = useBodyTypes()
  const { data: years } = useYears()

  const [draftPrice, setDraftPrice] = useState<{ from: string; to: string }>({ from: "", to: "" })
  const [draftYear, setDraftYear] = useState<{ from: string; to: string }>({ from: "", to: "" })
  const [draftMileage, setDraftMileage] = useState<{ from: string; to: string }>({ from: "", to: "" })

  useEffect(() => {
    if (!openFilter) return
    const handler = (e: MouseEvent) => {
      if (!filterBarRef.current?.contains(e.target as Node)) setOpenFilter(null)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [openFilter])

  // Lock body scroll while the mobile bottom sheet is open, so touching
  // or swiping anywhere on the page can't scroll the page behind it.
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

  // ── Keep the open dropdown fully inside the surrounding content area ──
  // The desktop panel is positioned with plain `left-0` / `right-0` off
  // its own trigger pill, so a pill sitting near the left of the row
  // (e.g. "Make and model", right after "Current Status") can have its
  // `right-0`-aligned panel expand leftward straight past the edge of
  // the content area — overlapping whatever sits to the left of it
  // (the Filters sidebar). We measure the panel's actual rendered
  // position after each open (and on resize) and nudge it back on-screen
  // with a transform if it's crossing either boundary, instead of
  // relying on the static left-0/right-0 class alone.
  useLayoutEffect(() => {
    if (!openFilter) {
      setDropdownOffset(0)
      return
    }

    const measure = () => {
      const el = dropdownRef.current
      if (!el) return

      // Reset any previous offset before measuring the panel's natural
      // (unshifted) position, otherwise we'd compound corrections.
      el.style.transform = ""
      const rect = el.getBoundingClientRect()
      const margin = 8

      // Left boundary: the filter bar's own container — this is roughly
      // where the sidebar/main-content divide sits, so clamping here is
      // what actually stops the panel from creeping into the sidebar.
      const leftBoundary = filterBarRef.current?.getBoundingClientRect().left ?? margin
      const rightBoundary = window.innerWidth - margin

      let shift = 0
      if (rect.left < leftBoundary + margin) {
        shift = (leftBoundary + margin) - rect.left
      } else if (rect.right > rightBoundary) {
        shift = rightBoundary - rect.right
      }

      setDropdownOffset(shift)
    }

    // Measure after this frame's layout has settled (panel just mounted).
    measure()
    window.addEventListener("resize", measure)
    window.addEventListener("scroll", measure, true)
    return () => {
      window.removeEventListener("resize", measure)
      window.removeEventListener("scroll", measure, true)
    }
  }, [openFilter])

  const toggleFilter = (key: CarFilterKey) => {
    setOpenFilter((prev) => {
      const next = prev === key ? null : key
      if (next === "price") {
        setDraftPrice({ from: carFilters.priceFrom ?? "", to: carFilters.priceTo ?? "" })
      } else if (next === "year") {
        setDraftYear({ from: carFilters.yearFrom ?? "", to: carFilters.yearTo ?? "" })
      } else if (next === "mileage") {
        setDraftMileage({ from: carFilters.mileageFrom ?? "", to: carFilters.mileageTo ?? "" })
      }
      return next
    })
  }

  const updateFilter = (updates: Partial<CarFilters>) =>
    setCarFilters((prev) => ({ ...prev, ...updates }))

  const toggleArrayFilter = (key: "gearboxes" | "bodyTypes", value: string) =>
    setCarFilters((prev) => {
      const arr = prev[key] ?? []
      return {
        ...prev,
        [key]: arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value],
      }
    })

  const clearFilter = (key: CarFilterKey) => {
    const clearMap: Record<CarFilterKey, Partial<CarFilters>> = {
      makeModel: { make: undefined, model: undefined },
      price:     { priceFrom: undefined, priceTo: undefined },
      year:      { yearFrom: undefined, yearTo: undefined },
      mileage:   { mileageFrom: undefined, mileageTo: undefined },
      gearbox:   { gearboxes: [] },
      bodyType:  { bodyTypes: [] },
    }
    setCarFilters((prev) => ({ ...prev, ...clearMap[key] }))
  }

  const isActive = (key: CarFilterKey): boolean => ({
    makeModel: !!(carFilters.make || carFilters.model),
    price:     !!(carFilters.priceFrom || carFilters.priceTo),
    year:      !!(carFilters.yearFrom || carFilters.yearTo),
    mileage:   !!(carFilters.mileageFrom || carFilters.mileageTo),
    gearbox:   !!carFilters.gearboxes?.length,
    bodyType:  !!carFilters.bodyTypes?.length,
  }[key])

  const labels: Record<CarFilterKey, string> = {
    makeModel: carFilters.make
      ? carFilters.model ? `${carFilters.make} · ${carFilters.model}` : carFilters.make
      : "Make and model",
    price: carFilters.priceFrom || carFilters.priceTo
      ? `${filterCurrency} ${carFilters.priceFrom ?? 0} – ${filterCurrency} ${carFilters.priceTo ?? "∞"}`
      : "Price",
    year: carFilters.yearFrom || carFilters.yearTo
      ? `${carFilters.yearFrom ?? "Any"} – ${carFilters.yearTo ?? "Any"}`
      : "Year",
    mileage: carFilters.mileageFrom || carFilters.mileageTo
      ? `${carFilters.mileageFrom ?? 0} – ${carFilters.mileageTo ?? "∞"} mi`
      : "Mileage",
    gearbox:  carFilters.gearboxes?.length ? carFilters.gearboxes.join(", ") : "Gear box",
    bodyType: carFilters.bodyTypes?.length ? carFilters.bodyTypes.join(", ") : "Body type",
  }

  const filterBtnClass = (key: CarFilterKey) =>
    `flex items-center gap-1.5 text-[14px] font-medium px-4 py-2 rounded-xl h-[42px] border-[0.79px] transition-all whitespace-nowrap ${
      isActive(key) || openFilter === key
        ? "bg-[#212123] text-white border-gray-900"
        : "bg-[#F4F4F4] text-black border-[#727272] hover:border-[#727272]"
    }`

  const inputClass =
    "w-full bg-white border border-gray-200 text-gray-700 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#FC7844] placeholder-gray-400"

  const selectClass =
    "w-full appearance-none bg-white border border-gray-200 text-gray-700 text-sm rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-[#FC7844] cursor-pointer"

  const dropdownItemClass = (active: boolean) =>
    `w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center gap-2 ${
      active ? "bg-[#FC7844] text-white" : "text-gray-700 hover:bg-gray-100"
    }`

  const yearOptions = (years ?? []).map((y) => ({
    value: String(y.name),
    label: String(y.year ?? y.name),
  }))

  const applyBtn = (onClick: () => void) => (
    <button
      onClick={onClick}
      className="w-full bg-[#FC7844] hover:bg-[#e86a35] text-white text-sm font-medium py-2 rounded-lg transition-colors mt-1"
    >
      Apply
    </button>
  )

  const filterConfigs: { key: CarFilterKey; align: "left" | "right"; content: React.ReactNode }[] = [
    {
      key: "makeModel",
      align: "right",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-64">
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">Make</label>
            <div className="relative">
              <select
                value={carFilters.make ?? ""}
                onChange={(e) => updateFilter({ make: e.target.value || undefined, model: undefined })}
                className={selectClass}
              >
                <option value="">All</option>
                {makes?.map((m: Make) => (
                  <option key={m.name} value={m.name}>{m.name}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">Model</label>
            <div className="relative">
              <select
                value={carFilters.model ?? ""}
                onChange={(e) => updateFilter({ model: e.target.value || undefined })}
                disabled={!carFilters.make}
                className={`${selectClass} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <option value="">All</option>
                {models?.map((m: Model) => (
                  <option key={m.name} value={m.name}>{m.name}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
          {applyBtn(() => setOpenFilter(null))}
        </div>
      ),
    },
    {
      key: "price",
      align: "right",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">From Price ({filterCurrency})</label>
            <input
              type="number"
              placeholder="e.g. 5000"
              value={draftPrice.from}
              onChange={(e) => setDraftPrice((p) => ({ ...p, from: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">To Price ({filterCurrency})</label>
            <input
              type="number"
              placeholder="e.g. 30000"
              value={draftPrice.to}
              onChange={(e) => setDraftPrice((p) => ({ ...p, to: e.target.value }))}
              className={inputClass}
            />
          </div>
          {applyBtn(() => {
            updateFilter({ priceFrom: draftPrice.from || undefined, priceTo: draftPrice.to || undefined })
            setOpenFilter(null)
          })}
        </div>
      ),
    },
    {
      key: "year",
      align: "right",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">From Year</label>
            <div className="relative">
              <select
                value={draftYear.from}
                onChange={(e) => setDraftYear((p) => ({ ...p, from: e.target.value }))}
                className={selectClass}
              >
                <option value="">Any</option>
                {yearOptions.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">To Year</label>
            <div className="relative">
              <select
                value={draftYear.to}
                onChange={(e) => setDraftYear((p) => ({ ...p, to: e.target.value }))}
                className={selectClass}
              >
                <option value="">Any</option>
                {yearOptions.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
          {applyBtn(() => {
            updateFilter({ yearFrom: draftYear.from || undefined, yearTo: draftYear.to || undefined })
            setOpenFilter(null)
          })}
        </div>
      ),
    },
    {
      key: "mileage",
      align: "right",
      content: (
        <div className="flex flex-col gap-3 w-full sm:w-56">
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">From Mileage</label>
            <input
              type="number"
              placeholder="e.g. 0"
              value={draftMileage.from}
              onChange={(e) => setDraftMileage((p) => ({ ...p, from: e.target.value }))}
              className={inputClass}
            />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">To Mileage</label>
            <input
              type="number"
              placeholder="e.g. 100000"
              value={draftMileage.to}
              onChange={(e) => setDraftMileage((p) => ({ ...p, to: e.target.value }))}
              className={inputClass}
            />
          </div>
          {applyBtn(() => {
            updateFilter({ mileageFrom: draftMileage.from || undefined, mileageTo: draftMileage.to || undefined })
            setOpenFilter(null)
          })}
        </div>
      ),
    },
    {
      key: "gearbox",
      align: "right",
      content: (
        <div className="flex flex-col gap-1 w-full sm:w-48">
          <label className="text-xs text-gray-500 mb-1 block">Gear Box Type</label>
          <button
            onClick={() => { updateFilter({ gearboxes: [] }); setOpenFilter(null) }}
            className={dropdownItemClass(!carFilters.gearboxes?.length)}
          >
            All
          </button>
          {gearboxes?.map((g) => (
            <button
              key={g.name}
              onClick={() => toggleArrayFilter("gearboxes", g.name)}
              className={dropdownItemClass(!!carFilters.gearboxes?.includes(g.name))}
            >
              <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                carFilters.gearboxes?.includes(g.name) ? "bg-white border-white" : "border-gray-400"}`}
              >
                {carFilters.gearboxes?.includes(g.name) && (
                  <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none">
                    <path d="M1.5 5l2.5 2.5 4.5-4" stroke="#FC7844" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                )}
              </span>
              {g.name}
            </button>
          ))}
          {applyBtn(() => setOpenFilter(null))}
        </div>
      ),
    },
    {
      key: "bodyType",
      align: "right",
      content: (
        <div className="flex flex-col gap-1 w-full sm:w-52">
          <label className="text-xs text-gray-500 mb-1 block">Body Type</label>
          <div className="max-h-60 overflow-y-auto flex flex-col gap-0.5 pr-1">
            <button
              onClick={() => { updateFilter({ bodyTypes: [] }); setOpenFilter(null) }}
              className={dropdownItemClass(!carFilters.bodyTypes?.length)}
            >
              All
            </button>
            {bodyTypes?.map((b) => (
              <button
                key={b.name}
                onClick={() => toggleArrayFilter("bodyTypes", b.name)}
                className={dropdownItemClass(!!carFilters.bodyTypes?.includes(b.name))}
              >
                <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                  carFilters.bodyTypes?.includes(b.name) ? "bg-white border-white" : "border-gray-400"}`}
                >
                  {carFilters.bodyTypes?.includes(b.name) && (
                    <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none">
                      <path d="M1.5 5l2.5 2.5 4.5-4" stroke="#FC7844" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  )}
                </span>
                {b.name}
              </button>
            ))}
          </div>
          {applyBtn(() => setOpenFilter(null))}
        </div>
      ),
    },
  ]

  return (
    <div ref={filterBarRef} className="flex flex-wrap items-center gap-2">
      {filterConfigs.map(({ key, align, content }) => (
        <div key={key} className="relative">
          <button onClick={() => toggleFilter(key)} className={filterBtnClass(key)}>
            {labels[key]}
            {isActive(key) ? (
              <span
                onClick={(e) => { e.stopPropagation(); clearFilter(key) }}
                className="ml-0.5 text-white/80 hover:text-white text-base leading-none"
              >
                ×
              </span>
            ) : (
              <ChevronDown className={`w-3 h-3 transition-transform duration-150 ${openFilter === key ? "rotate-180" : ""}`} />
            )}
          </button>

          {openFilter === key && (
            <>
              {/* Mobile (< sm): full-width bottom sheet, ignores `align`
                  since a bottom sheet doesn't need left/right positioning */}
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

              {/* Desktop (sm+): floating dropdown with left/right alignment
                  as a starting position, then nudged back on-screen via
                  `dropdownOffset` (see the useLayoutEffect above) so it
                  can never spill past the content area's edges regardless
                  of which pill in the row is opened. */}
              <div
                ref={dropdownRef}
                style={{ transform: dropdownOffset ? `translateX(${dropdownOffset}px)` : undefined }}
                className={`hidden sm:block absolute top-full mt-2 z-50 bg-white border border-gray-200 rounded-xl shadow-2xl p-4 max-w-[calc(100vw-2rem)] animate-in fade-in slide-in-from-top-1 duration-150 ${
                  align === "right" ? "right-0" : "left-0"
                }`}
              >
                {content}
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  )
}