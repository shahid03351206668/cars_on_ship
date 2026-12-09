// src/components/vehicle-filters/VehicleFilterPanel.tsx
//
// Single, reusable, centralized filter component.
//
// Replaces:
//   - HeroSection's inline Year/Make/Model/Variant search bar + advancedOpen
//     click-outside logic
//   - AdvancedSearchPanelHero.tsx (the entire component)
//
// Owns exactly one instance of useVehicleFilterState, so Year/Make/Model/
// Variant picked in the quick bar and everything picked in the advanced
// panel live in the same state object — no more syncing two sources of
// truth. All markup/classNames are preserved 1:1 from the original files.
//
// NOTE: Variant logic (field, data fetch, state) is commented out below —
// client doesn't need it right now but we may bring it back later. Search
// for "VARIANT" to find every spot it was disabled.
//
// NOTE: Price Range now uses plain number inputs (LabeledPriceInput /
// PriceInputRangeRow) instead of the searchable-select + bucketed-count
// version. Client doesn't want counts against price right now. Search for
// "PRICE" to find every spot this was changed — the old select-based
// priceOptions is commented out below rather than deleted, in case we
// bring it back.

import { pickOnShipStatus } from "@/lib/vehicleStatus"
import { PRIORITY_MAKES } from "@/constants/priorityMakes"
import { useEffect, useMemo, useRef, useState } from "react"
import { BookmarkCheck, ChevronDown, ChevronUp, RotateCcw, Search } from "lucide-react"
import { SearchableSelectField } from "@/components/ui/Searchableselectfield"
import {
  useYears, useMakes, useModels, /* VARIANT: useVariants, */
  usePorts, useVehicleStatuses, useGearboxes, useBodyTypes, useColours,
  useDoorOptions, useSeatOptions, useFuelTypes, useAccelerationRanges,
  useDriveTypes, useBootSpaces, useSellerTypes, useCountries,
} from "@/hooks/useVehicles"
import { useAllAds } from "@/hooks/useAllAds"
import { useVehicleFilterState } from "@/hooks/useVehicleFilterState"
import { ADVANCED_ONLY_KEYS, EMPTY_VEHICLE_FILTERS, type VehicleFilterState } from "@/types/vehicleFilters"
import type { Make, Model, BodyType } from "@/api/vehicles"
import type { AdvancedFilters } from "@/components/AdvancedSearchPanel"
import {
  computeFilterCounts, withExactCount, withUpperBucketCount, withCount,
} from "@/utils/filterCounts"
import {
  Section, CheckboxGroup, ColourCheckboxGroup, BodyTypeCheckboxGroup,
  LabeledSearchableSelect, RangeRow, PriceInputRangeRow, DateRangeRow, SELECT_GRID_CLASS,
} from "./FilterFormControls"
import { FilterVariantContext } from "./filterVariant"
import SavedSearchesDropdown from "./SavedSearchesDropdown"

interface VehicleFilterPanelProps {
  /** Called with the merged filter object, ready to hand to navigate("/cars", { state }) */
  onSearch: (filters: Partial<AdvancedFilters>) => void
  /** Pre-fill state, e.g. when reopening on the /cars listing page */
  initialFilters?: Partial<VehicleFilterState>
  /** Scroll height cap for the advanced panel's field list */
  maxHeight?: string
  /** Set false to render just the advanced panel (no Year/Make/Model/Variant bar) */
  showQuickBar?: boolean
}

// "Landed" must match the Vehicle Status record name; the on-ship one is
// looked up from the records (see pickOnShipStatus).
const VEHICLE_STATUS_LANDED = "Landed"

export default function VehicleFilterPanel({
  onSearch,
  initialFilters,
  maxHeight = "65vh",
  showQuickBar = true,
}: VehicleFilterPanelProps) {
  const {
    filters, set, setYear, setMake, setModel, /* VARIANT: setVariant, */
    toggleMulti, resetAdvanced, activeAdvancedCount, buildNavigationFilters,
  } = useVehicleFilterState(initialFilters)

  const [advancedOpen, setAdvancedOpen] = useState(false)
  // The dropdown's own Make / Model — kept apart from the top bar's, so opening
  // the dropdown never changes what the top bar shows.
  const [advMake, setAdvMake] = useState('')
  const [advModel, setAdvModel] = useState('')
  const [savedOpen, setSavedOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const savedRef = useRef<HTMLDivElement>(null)

  // Capture phase: the wrapper stops mousedown from bubbling, which would
  // otherwise swallow clicks elsewhere inside the panel.
  useEffect(() => {
    if (!savedOpen) return
    const handler = (e: MouseEvent) => {
      if (!savedRef.current?.contains(e.target as Node)) setSavedOpen(false)
    }
    document.addEventListener("mousedown", handler, true)
    return () => document.removeEventListener("mousedown", handler, true)
  }, [savedOpen])

  // ── Quick bar data ─────────────────────────────────────────────────────
  const { data: years, isLoading: yearsLoading } = useYears()
  const { data: makes, isLoading: makesLoading } = useMakes()
  const { data: models, isLoading: modelsLoading } = useModels(filters.make)
  const { data: advModels, isLoading: advModelsLoading } = useModels(advMake)
  // VARIANT: const { data: variants, isLoading: variantsLoading } = useVariants(filters.model, filters.year)

  const yearOptions = (years ?? []).map((y) => ({ value: String(y.name), label: String(y.year ?? y.name) }))
  const priorityMakeOptions = PRIORITY_MAKES.flatMap((name) => {
    const match = (makes ?? []).find((m: Make) => m.name.toLowerCase() === name.toLowerCase())
    return match ? [{ value: match.name, label: match.name }] : []
  })
  const fullMakeOptions = (makes ?? []).map((m: Make) => ({ value: m.name, label: m.name }))
  const makeOptions = [...priorityMakeOptions, ...fullMakeOptions]
  const modelOptions = (models ?? []).map((m: Model) => ({ value: m.name, label: m.name }))
  const advModelOptions = (advModels ?? []).map((m: Model) => ({ value: m.name, label: m.name }))
  // VARIANT: const variantOptions = (variants ?? []).map((v: { name: string; variant?: string }) => ({
  // VARIANT:   value: v.name,
  // VARIANT:   label: v.variant ?? v.name,
  // VARIANT: }))

  // ── Advanced panel data ─────────────────────────────────────────────────
  // usePorts requires a country to fire at all (enabled: !!country) — must
  // be called once per side with that side's own country, not once with no
  // argument (which permanently disabled the query and meant Port never hit
  // the network, regardless of country selection).
  const { data: fromPortsData, isLoading: fromPortsLoading } = usePorts(filters.fromCountry)
  const { data: toPortsData,   isLoading: toPortsLoading }   = usePorts(filters.toCountry)
  const { data: vehicleStatuses, isLoading: vsLoading }    = useVehicleStatuses()
  const { data: gearboxes,       isLoading: gbLoading }    = useGearboxes()
  const { data: bodyTypes,       isLoading: btLoading }    = useBodyTypes()
  const { data: colours,         isLoading: colLoading }   = useColours()
  const { data: doors,           isLoading: doLoading }    = useDoorOptions()
  const { data: seats,           isLoading: seLoading }    = useSeatOptions()
  const { data: fuelTypes,       isLoading: ftLoading }    = useFuelTypes()
  const { data: accelerations,   isLoading: acLoading }    = useAccelerationRanges()
  const { data: driveTypes,      isLoading: dtLoading }    = useDriveTypes()
  const { data: bootSpaces,      isLoading: bsLoading }    = useBootSpaces()
  const { data: sellerTypes,     isLoading: stLoading }    = useSellerTypes()
  const { data: countries,       isLoading: ctLoading }    = useCountries()

  const { data: allAds = [] } = useAllAds()
  const counts = useMemo(() => computeFilterCounts(allAds, filters), [allAds, filters])

  // ── Close advanced panel on outside click ───────────────────────────────
  useEffect(() => {
    if (!advancedOpen) return
    const handler = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setAdvancedOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [advancedOpen])

  // Searching from the dropdown ("Apply"): whatever is set INSIDE the dropdown
  // wins; Make / Model / Year left empty there fall back to what the top bar
  // has. (A top-bar Model is dropped if the dropdown picked a different Make,
  // since it belongs to the other Make.) Searching from the top bar itself
  // uses only the top bar's Make / Model / Year.
  const topBarFilters = (): Partial<AdvancedFilters> => {
    const nav = buildNavigationFilters() as unknown as Record<string, unknown>
    for (const k of ADVANCED_ONLY_KEYS) nav[k] = (EMPTY_VEHICLE_FILTERS as unknown as Record<string, unknown>)[k]
    nav.yearFrom = filters.year || undefined
    nav.yearTo = filters.year || undefined
    return nav as Partial<AdvancedFilters>
  }
  const dropdownFilters = (): Partial<AdvancedFilters> => {
    const make = advMake || filters.make
    const model = advModel || (advMake && advMake !== filters.make ? '' : filters.model)
    const hasRange = !!(filters.yearFrom || filters.yearTo)
    return {
      ...buildNavigationFilters(),
      make: make || undefined,
      model: model || undefined,
      variant: undefined,
      yearFrom: hasRange ? filters.yearFrom || undefined : filters.year || undefined,
      yearTo: hasRange ? filters.yearTo || undefined : filters.year || undefined,
    }
  }

  const handleQuickSearch = () => onSearch(topBarFilters())
  const handleApply = () => {
    onSearch(dropdownFilters())
    setAdvancedOpen(false)
  }
  const handleResetAdvanced = () => {
    resetAdvanced()
    setAdvMake('')
    setAdvModel('')
  }
  // Landed Cars / On Ship pill buttons — keep whatever Year/Make/Model/Variant
  // (and any advanced filters) the user already picked, but force the
  // Vehicle Status filter to exactly this one value.
  const handleStatusQuickSearch = (status: string) => {
    onSearch({ ...buildNavigationFilters(), vehicleStatuses: [status] })
  }

  // ── Option lists for the advanced panel (unchanged from the original) ──
  const advYearOptions = (years ?? []).map((y) => ({
    value: String(y.year),
    label: withExactCount(String(y.year), counts.years, String(y.year)),
  }))

  const fromPortOptions = (fromPortsData ?? []).map((p) => ({
    value: p.name,
    label: withExactCount(p.name, counts.fromPorts, p.name),
  }))
  const toPortOptions = (toPortsData ?? []).map((p) => ({
    value: p.name,
    label: withExactCount(p.name, counts.toPorts, p.name),
  }))

  const fromCountryOptions = (countries ?? []).map((c) => ({ value: c.name, label: c.name }))
  const toCountryOptions = fromCountryOptions

  // PRICE: bucket-count select options disabled — Price Range is now a
  // plain input, not a select. No count is shown against price right now.
  // May bring this back if we switch back to a dropdown/slider later.
  // const priceOptions = [500, 1000, 2000, 3000, 5000, 8000, 10000, 15000, 20000, 30000, 50000].map(
  //   (p) => ({
  //     value: String(p),
  //     label: withUpperBucketCount(`$${p.toLocaleString()}`, counts.prices, String(p)),
  //   })
  // )

  const mileageOptions = [
    { value: "10000",  label: "10,000 km" },
    { value: "30000",  label: "30,000 km" },
    { value: "50000",  label: "50,000 km" },
    { value: "80000",  label: "80,000 km" },
    { value: "100000", label: "100,000 km" },
    { value: "150000", label: "150,000 km" },
    { value: "200000", label: "200,000 km" },
  ].map((m) => ({ value: m.value, label: withUpperBucketCount(m.label, counts.mileages, m.value) }))

  const engineOptions = [
    { value: "660",  label: "660cc" },
    { value: "1000", label: "1,000cc" },
    { value: "1300", label: "1,300cc" },
    { value: "1500", label: "1,500cc" },
    { value: "2000", label: "2,000cc" },
    { value: "2500", label: "2,500cc" },
    { value: "3000", label: "3,000cc" },
    { value: "3500", label: "3,500cc" },
    { value: "4000", label: "4,000cc+" },
  ].map((e) => ({ value: e.value, label: withUpperBucketCount(e.label, counts.engineSizes, e.value) }))

  const etaOptions = [
    { value: "7",  label: "Coming in 7 days" },
    { value: "14", label: "Coming in 14 days" },
    { value: "30", label: "Coming in 30 days" },
    { value: "60", label: "Coming in 60 days" },
  ].map((e) => ({ value: e.value, label: withExactCount(e.label, counts.etaOptions, e.value) }))

  const mkItems = (src: { name: string }[] | undefined, cm: Record<string, number>) =>
    (src ?? []).map((x) => ({ value: x.name, label: withCount(x.name, cm, x.name) }))

  const vsItems = mkItems(vehicleStatuses, counts.vehicleStatuses)
  const gbItems = mkItems(gearboxes,       counts.gearboxes)
  const btItems = (bodyTypes ?? []).map((b: BodyType) => ({
    value: b.name,
    label: withCount(b.name, counts.bodyTypes, b.name),
    icon: b.icon ?? undefined,
  }))
  const doItems = mkItems(doors,         counts.doors)
  const seItems = mkItems(seats,         counts.seats)
  const ftItems = mkItems(fuelTypes,     counts.fuelTypes)
  const acItems = mkItems(accelerations, counts.accelerations)
  const dtItems = mkItems(driveTypes,    counts.driveTypes)
  const bsItems = mkItems(bootSpaces,    counts.bootSpaces)
  const stItems = mkItems(sellerTypes,   counts.sellerTypes)

  // Quick-bar pill buttons (On Ship / Landed Cars) — Figma: white, 8px radius, Karla 17px.
  const pillClass =
    "flex-1 sm:flex-none h-[36px] sm:px-[21px] rounded-[8px] bg-white text-[#111113] text-[16px] sm:text-[17px] font-normal font-['Karla',sans-serif] hover:bg-gray-100 transition-colors flex items-center justify-center"
  const quickLabelClass = "block mb-[6px] text-[15px] font-normal text-[#212123]"

  return (
    <div
      ref={wrapperRef}
      className="relative z-20 w-full max-w-[1048px] px-4 mt-[10px] sm:px-0 pb-0 mx-auto md:[@media(min-height:940px)]:top-[-180px] "
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {/* White container behind the quick bar while the advanced panel is
          open — together with the panel below it, it reads as one white card
          wrapping the orange search bar and the sections (see Figma 331:1359). */}
      {showQuickBar && advancedOpen && (
        <div
          aria-hidden="true"
          className="absolute z-10 bottom-0 left-1 right-1 sm:-left-3 sm:-right-3 xl:-left-[31px] xl:-right-[31px] -top-3 xl:-top-[26px] bg-white rounded-t-[24px] shadow-2xl"
        />
      )}
      {showQuickBar && (
        <div className="bg-[#F0652E] rounded-[16px] px-4 sm:px-[21px] pt-[13px] pb-[22px] relative z-20">
          {/* Title / status pills / advance-search toggle.
              Mobile: stacked (title, then buttons row, then advance-search
              right-aligned below). Desktop (sm+): everything on one row. */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-3">
            <span className="text-[18px] sm:text-[20px] font-normal text-white tracking-[-0.8px] whitespace-nowrap">
              Search Your Vehicle
            </span>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
              <div className="flex items-center gap-[11px]">
                <button onClick={() => handleStatusQuickSearch(pickOnShipStatus(vehicleStatuses))} className={pillClass}>
                  On Ship Cars
                </button>
                <button onClick={() => handleStatusQuickSearch(VEHICLE_STATUS_LANDED)} className={pillClass}>
                  Landed Cars
                </button>
              </div>
              <button
                onClick={() => { setAdvancedOpen(!advancedOpen); setSavedOpen(false) }}
                className="self-end sm:self-auto shrink-0 h-[36px] min-w-[168px] px-[18px] flex items-center justify-between gap-3 whitespace-nowrap rounded-[8px] border border-white text-white text-[16px] font-normal"
              >
                Advance Search
                {advancedOpen ? (
                  <ChevronUp strokeWidth={1.5} className="w-5 h-5" />
                ) : (
                  <ChevronDown strokeWidth={1.5} className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          <div className="bg-white rounded-[12px] px-4 sm:px-[23px] pt-[18px] pb-3">
          <div className="grid items-end grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:gap-x-[10px]">

            {/* Make */}
            <div>
              <label className={quickLabelClass}>Make</label>
              <SearchableSelectField
                variant="hero"
                value={filters.make}
                onChange={setMake}
                placeholder="All"
                allLabel="All"
                options={makeOptions}
                loading={makesLoading}
                disabled={advancedOpen}
                separatorAfterIndex={priorityMakeOptions.length}
              />
            </div>

            {/* Model */}
            <div>
              <label className={quickLabelClass}>Model</label>
              <SearchableSelectField
                variant="hero"
                value={filters.model}
                onChange={setModel}
                placeholder="All"
                allLabel="All"
                options={modelOptions}
                disabled={!filters.make || advancedOpen}
                loading={modelsLoading}
              />
            </div>

            {/* Year */}
            <div>
              <label className={quickLabelClass}>Year</label>
              <SearchableSelectField
                variant="hero"
                value={filters.year}
                onChange={setYear}
                placeholder="Select Year"
                options={yearOptions}
                loading={yearsLoading}
                disabled={advancedOpen}
              />
            </div>

            {/* VARIANT: field disabled — client doesn't need it right now, may bring back later.
            <div>
              <label className={`block mb-1.5 text-[18px] font-light transition-colors ${labelColor}`}>
                Variant
              </label>
              <SearchableSelectField
                value={filters.variant}
                onChange={setVariant}
                placeholder={!filters.year ? "Select Year first" : !filters.model ? "Select Model first" : "Select Variant"}
                options={variantOptions}
                disabled={!filters.model || !filters.year}
                loading={variantsLoading}
              />
            </div>
            */}

            {/* Search button — right-aligned instead of full-width on mobile,
                matching the Figma mobile spec (sits under the Year field). */}
            <button
              onClick={handleQuickSearch}
              aria-label="Search"
              className="justify-self-end sm:justify-self-auto flex items-center justify-center bg-[#F0652E] hover:bg-[#d9561f] text-white rounded-[8px] transition-colors duration-200 w-[53px] h-[46px]"
            >
              <Search className="w-5 h-5" />
            </button>
          </div>

          <div ref={savedRef} className="relative mt-[9px]">
            <button
              type="button"
              aria-expanded={savedOpen}
              onClick={() => { setSavedOpen((o) => !o); setAdvancedOpen(false) }}
              className="flex items-center gap-1.5 text-[16px] font-semibold text-[#212123] font-['Karla',sans-serif]"
            >
              <BookmarkCheck className="w-5 h-5" />
              Saved Searches
            </button>
            {savedOpen && (
              <SavedSearchesDropdown
                onApply={(f) => { setSavedOpen(false); onSearch(f) }}
              />
            )}
          </div>
          </div>
        </div>
      )}

      {/* Advanced Panel */}
      {advancedOpen && (
        <FilterVariantContext.Provider value="figma">
        <div
          className={`${showQuickBar ? "absolute left-1 right-1 sm:-left-3 sm:-right-3 xl:-left-[31px] xl:-right-[31px] top-full z-[9999] rounded-b-[24px]" : "relative"} animate-in fade-in slide-in-from-top-1 duration-150 overflow-hidden shadow-2xl pointer-events-auto`}
        >
          <div className={`flex flex-col bg-white overflow-hidden ${showQuickBar ? "rounded-b-[24px]" : "border border-[#D8D8D8] rounded-[12px]"}`}>
            <div
              className={`flex-1 overflow-y-auto overscroll-contain space-y-[14px] ${showQuickBar ? "px-3 xl:px-5 pt-[23px] pb-5" : "p-[10px]"}`}
              style={{ maxHeight }}
            >
              {/* Make and Model — first, open by default; the dropdown's own, separate from the top bar. */}
              <Section title="Make and Model" defaultOpen>
                <div className={SELECT_GRID_CLASS}>
                  <LabeledSearchableSelect
                    label="Make"
                    value={advMake}
                    onChange={(v) => { setAdvMake(v); setAdvModel('') }}
                    placeholder="All"
                    allLabel="All"
                    options={fullMakeOptions}
                    loading={makesLoading}
                  />
                  <LabeledSearchableSelect
                    label="Model"
                    value={advModel}
                    onChange={setAdvModel}
                    placeholder="All"
                    allLabel="All"
                    options={advModelOptions}
                    disabled={!advMake}
                    loading={advModelsLoading}
                  />
                </div>
              </Section>

              {/* Year */}
              <Section title="Year">
                <RangeRow
                  fromValue={filters.yearFrom} onFromChange={(v) => set("yearFrom", v)}
                  fromOptions={advYearOptions} fromPlaceholder="From"
                  toValue={filters.yearTo}    onToChange={(v) => set("yearTo", v)}
                  toOptions={advYearOptions}  toPlaceholder="To"
                />
              </Section>

              {/* Mileage */}
              <Section title="Mileage">
                <RangeRow
                  fromValue={filters.mileageFrom} onFromChange={(v) => set("mileageFrom", v)}
                  fromOptions={mileageOptions}    fromPlaceholder="Min km"
                  toValue={filters.mileageTo}     onToChange={(v) => set("mileageTo", v)}
                  toOptions={mileageOptions}      toPlaceholder="Max km"
                />
              </Section>

              {/* ETA */}
              <Section title="ETA">
                <div className={SELECT_GRID_CLASS}>
                  <LabeledSearchableSelect
                    value={filters.eta}
                    onChange={(v) => set("eta", v)}
                    placeholder="Arrival time"
                    options={etaOptions}
                  />
                </div>
              </Section>

              {/* Vehicle Status */}
              <Section title="Vehicle Status">
                <CheckboxGroup
                  items={vsItems} selected={filters.vehicleStatuses}
                  onToggle={(v) => toggleMulti("vehicleStatuses", v)}
                  loading={vsLoading} filterName="vehicle statuses"
                />
              </Section>

              {/* Price Range */}
              <Section title="Price Range">
                <PriceInputRangeRow
                  fromValue={filters.priceFrom} onFromChange={(v) => set("priceFrom", v)}
                  fromPlaceholder="Min Price"
                  toValue={filters.priceTo}     onToChange={(v) => set("priceTo", v)}
                  toPlaceholder="Max Price"
                />
              </Section>

              {/* Gearbox */}
              <Section title="Gearbox">
                <CheckboxGroup
                  items={gbItems} selected={filters.gearboxes}
                  onToggle={(v) => toggleMulti("gearboxes", v)}
                  loading={gbLoading} filterName="gearbox options"
                />
              </Section>

              {/* Engine Size */}
              <Section title="Engine Size">
                <RangeRow
                  fromValue={filters.engineSizeFrom} onFromChange={(v) => set("engineSizeFrom", v)}
                  fromOptions={engineOptions}         fromPlaceholder="Min cc"
                  toValue={filters.engineSizeTo}      onToChange={(v) => set("engineSizeTo", v)}
                  toOptions={engineOptions}           toPlaceholder="Max cc"
                />
              </Section>

              {/* Body Type */}
              <Section title="Body Type">
                <BodyTypeCheckboxGroup
                  items={btItems}
                  selected={filters.bodyTypes}
                  onToggle={(v) => toggleMulti("bodyTypes", v)}
                  loading={btLoading}
                />
              </Section>

              

              {/* Country */}
              <Section title="Country">
                <div className={SELECT_GRID_CLASS}>
                  <LabeledSearchableSelect
                    label="From Country"
                    value={filters.fromCountry}
                    onChange={(v) => { set("fromCountry", v); set("fromPort", "") }}
                    placeholder="Origin Country"
                    options={fromCountryOptions}
                    disabled={ctLoading}
                    loading={ctLoading}
                  />
                  <LabeledSearchableSelect
                    label="To Country"
                    value={filters.toCountry}
                    onChange={(v) => { set("toCountry", v); set("toPort", "") }}
                    placeholder="Destination Country"
                    options={toCountryOptions}
                    disabled={ctLoading}
                    loading={ctLoading}
                  />
                </div>
              </Section>

              {/* Port */}
              <Section title="Port">
                <div className={SELECT_GRID_CLASS}>
                  <LabeledSearchableSelect
                    label="From Port"
                    value={filters.fromPort}
                    onChange={(v) => set("fromPort", v)}
                    placeholder={!filters.fromCountry ? "Select country first" : "Departure Port"}
                    options={fromPortOptions}
                    disabled={!filters.fromCountry || fromPortsLoading}
                    loading={fromPortsLoading}
                  />
                  <LabeledSearchableSelect
                    label="To Port"
                    value={filters.toPort}
                    onChange={(v) => set("toPort", v)}
                    placeholder={!filters.toCountry ? "Select country first" : "Destination Port"}
                    options={toPortOptions}
                    disabled={!filters.toCountry || toPortsLoading}
                    loading={toPortsLoading}
                  />
                </div>
              </Section>

              {/* Posted Date */}
              <Section title="Posted Date">
                <DateRangeRow
                  fromValue={filters.fromPostingDate} onFromChange={(v) => set("fromPostingDate", v)}
                  fromPlaceholder="From Date"
                  toValue={filters.toPostingDate}     onToChange={(v) => set("toPostingDate", v)}
                  toPlaceholder="To Date"
                />
              </Section>

              {/* Colour */}
              <Section title="Colour">
                <ColourCheckboxGroup
                  colours={colours ?? []} selected={filters.colours}
                  onToggle={(v) => toggleMulti("colours", v)}
                  countMap={counts.colours} loading={colLoading} filterName="colours"
                />
              </Section>

              {/* Doors */}
              <Section title="Doors">
                <CheckboxGroup
                  items={doItems} selected={filters.doors}
                  onToggle={(v) => toggleMulti("doors", v)}
                  loading={doLoading} filterName="door options"
                />
              </Section>

              {/* Seats */}
              <Section title="Seats">
                <CheckboxGroup
                  items={seItems} selected={filters.seats}
                  onToggle={(v) => toggleMulti("seats", v)}
                  loading={seLoading} filterName="seat options"
                />
              </Section>

              {/* Fuel Type */}
              <Section title="Fuel Type">
                <CheckboxGroup
                  items={ftItems} selected={filters.fuelTypes}
                  onToggle={(v) => toggleMulti("fuelTypes", v)}
                  loading={ftLoading} filterName="fuel types"
                />
              </Section>

              {/* Acceleration */}
              <Section title="Acceleration (0–62mph)">
                <CheckboxGroup
                  items={acItems} selected={filters.accelerations}
                  onToggle={(v) => toggleMulti("accelerations", v)}
                  loading={acLoading} filterName="acceleration ranges"
                />
              </Section>

              {/* Drive Type */}
              <Section title="Drive Type">
                <CheckboxGroup
                  items={dtItems} selected={filters.driveTypes}
                  onToggle={(v) => toggleMulti("driveTypes", v)}
                  loading={dtLoading} filterName="drive types"
                />
              </Section>

              {/* Boot Space */}
              <Section title="Boot Space">
                <CheckboxGroup
                  items={bsItems} selected={filters.bootSpaces}
                  onToggle={(v) => toggleMulti("bootSpaces", v)}
                  loading={bsLoading} filterName="boot space options"
                />
              </Section>

              {/* Seller Type */}
              <Section title="Seller Type">
                <CheckboxGroup
                  items={stItems} selected={filters.sellerTypes}
                  onToggle={(v) => toggleMulti("sellerTypes", v)}
                  loading={stLoading} filterName="seller types"
                />
              </Section>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-t border-[#E9E9EC] bg-white shrink-0">
              <button
                type="button"
                onClick={handleResetAdvanced}
                className="flex h-[46px] items-center gap-2 rounded-[10px] border border-[#D8D8D8] bg-white px-5 text-[16px] font-medium text-[#212123] transition-colors hover:border-[#F0652E] hover:bg-[#FFF4EF] hover:text-[#F0652E]"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setAdvancedOpen(false)}
                className="h-[46px] rounded-[10px] border border-[#D8D8D8] bg-white px-6 text-[16px] font-medium text-[#212123] transition-colors hover:bg-[#F4F4F4]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="flex h-[46px] min-w-[160px] flex-1 items-center justify-center gap-2.5 rounded-[10px] bg-[#F0652E] px-6 text-[17px] font-semibold text-white shadow-[0_6px_16px_rgba(240,101,46,0.35)] transition-all hover:bg-[#d9561f] hover:shadow-[0_8px_20px_rgba(240,101,46,0.45)] active:scale-[0.99]"
              >
                <Search className="h-[18px] w-[18px] shrink-0" strokeWidth={2.25} />
                Apply
                {activeAdvancedCount > 0 && (
                  <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-white px-1.5 text-[12px] font-bold text-[#F0652E]">
                    {activeAdvancedCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
        </FilterVariantContext.Provider>
      )}
    </div>
  )
}