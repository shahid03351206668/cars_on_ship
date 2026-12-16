// src/components/vehicle-filters/FiltersSortDialog.tsx
//
// Standalone "Filter and sort" popup for the Guest Car Listing page.
//
// IMPORTANT: this component owns its OWN local state (a plain useState
// object scoped only to the fields it actually renders). It deliberately
// does NOT use useVehicleFilterState, because that hook is a shared/global
// store also used by the Hero's VehicleFilterPanel — reusing it here caused
// Make/Model/Year/Variant picked on other pages to silently leak into this
// dialog's active-filter count, even though none of those fields are
// rendered here. Local state fixes that: there is no Make/Model/Variant key
// in this component's state at all, so nothing from elsewhere can leak in.
//
// Fields shown: Year, Mileage, ETA, Vehicle Status, Price Range, Gearbox,
// Engine Size, Body Type, Country, Port, Posted Date, Colour, Doors, Seats,
// Fuel Type, Acceleration, Drive Type, Boot Space, Seller Type — rendered as
// a wide accordion: one section open at a time, collapsed sections show a
// one-line summary of their current selection (or "Selection" if empty).
//
// Still does NOT import, wrap, or modify VehicleFilterPanel.tsx in any way.
//
// NOTE: Price Range now uses plain number inputs (PriceInputRangeRow from
// FilterFormControls) instead of the searchable-select + bucketed-count
// version (RangeRow). Client doesn't want counts against price right now.
// Search for "PRICE" to find every spot this was changed — the old
// select-based priceOptions is commented out below rather than deleted, in
// case we bring it back.

import { useEffect, useMemo, useState } from "react"
import { useViewerCurrency } from "@/lib/useMoney"
import { ChevronDown, X, RotateCcw, Search } from "lucide-react"
import {
  usePorts, useVehicleStatuses, useGearboxes, useBodyTypes, useColours,
  useDoorOptions, useSeatOptions, useFuelTypes, useAccelerationRanges,
  useDriveTypes, useBootSpaces, useSellerTypes, useCountries, useCities, useYears,
  useMakes, useModels,
} from "@/hooks/useVehicles"
import { useAllAds } from "@/hooks/useAllAds"
import type { BodyType } from "@/api/vehicles"
import type { AdvancedFilters } from "@/components/AdvancedSearchPanel"
import {
  computeFilterCounts, withExactCount, withUpperBucketCount, withCount,
} from "@/utils/filterCounts"
import {
  CheckboxGroup, ColourCheckboxGroup, BodyTypeCheckboxGroup,
  LabeledSearchableSelect, RangeRow, PriceInputRangeRow, DateRangeRow,
} from "@/components/vehicle-filters/FilterFormControls"

// Only the fields this dialog actually renders. No make/model/variant here
// on purpose — those belong to the Hero's quick bar only.
//
// Fields are required (not optional) because FilterFormControls' inputs
// (RangeRow, CheckboxGroup, etc.) expect plain `string`/`string[]` props,
// never `undefined` — same reason VehicleFilterState's fields are required
// and backed by EMPTY_VEHICLE_FILTERS rather than being a Partial.
export interface DialogFilters {
  make: string
  model: string
  yearFrom: string
  yearTo: string
  mileageFrom: string
  mileageTo: string
  eta: string
  vehicleStatuses: string[]
  priceFrom: string
  priceTo: string
  gearboxes: string[]
  engineSizeFrom: string
  engineSizeTo: string
  bodyTypes: string[]
  fromCountry: string
  toCountry: string
  fromCity: string
  toCity: string
  fromPort: string
  toPort: string
  fromPostingDate: string
  toPostingDate: string
  colours: string[]
  doors: string[]
  seats: string[]
  fuelTypes: string[]
  accelerations: string[]
  driveTypes: string[]
  bootSpaces: string[]
  sellerTypes: string[]
}

export const EMPTY_DIALOG_FILTERS: DialogFilters = {
  make: "", model: "",
  yearFrom: "", yearTo: "",
  mileageFrom: "", mileageTo: "",
  eta: "",
  vehicleStatuses: [],
  priceFrom: "", priceTo: "",
  gearboxes: [],
  engineSizeFrom: "", engineSizeTo: "",
  bodyTypes: [],
  fromCountry: "", toCountry: "",
  fromCity: "", toCity: "",
  fromPort: "", toPort: "",
  fromPostingDate: "", toPostingDate: "",
  colours: [], doors: [], seats: [], fuelTypes: [],
  accelerations: [], driveTypes: [], bootSpaces: [], sellerTypes: [],
}

type MultiKey =
  | "vehicleStatuses" | "gearboxes" | "bodyTypes" | "colours" | "doors"
  | "seats" | "fuelTypes" | "accelerations" | "driveTypes" | "bootSpaces" | "sellerTypes"

type SectionKey =
  | "makeModel" | "year" | "mileage" | "eta" | "vehicleStatus" | "price" | "gearbox" | "engineSize"
  | "bodyType" | "country" | "city" | "port" | "postedDate" | "colour" | "doors" | "seats"
  | "fuelType" | "acceleration" | "driveType" | "bootSpace" | "sellerType"

interface FiltersSortDialogProps {
  open: boolean
  onClose: () => void
  onSearch: (filters: Partial<AdvancedFilters>) => void
  /**
   * Prefill for fields that overlap with the quick-filter pills (Year,
   * Price, Mileage, Gearbox, Body Type). Only pass keys that exist on
   * DialogFilters — Make/Model/Variant have no equivalent here and should
   * never be included.
   */
  initialFilters?: Partial<DialogFilters>
}

const RAW_ETA_LABELS: Record<string, string> = {
  "7": "Coming in 7 days",
  "14": "Coming in 14 days",
  "30": "Coming in 30 days",
  "60": "Coming in 60 days",
}

// Which accordion sections hold a selected filter — they open on their own when
// the dialog opens, so the visitor sees what is already applied.
function sectionsWithSelection(f: DialogFilters): Set<SectionKey> {
  const open = new Set<SectionKey>()
  if (f.make || f.model) open.add("makeModel")
  if (f.priceFrom || f.priceTo) open.add("price")
  if (f.fromCountry || f.toCountry) open.add("country")
  if (f.fromCity || f.toCity) open.add("city")
  if (f.fromPort || f.toPort) open.add("port")
  if (f.yearFrom || f.yearTo) open.add("year")
  if (f.eta) open.add("eta")
  if (f.vehicleStatuses.length) open.add("vehicleStatus")
  if (f.mileageFrom || f.mileageTo) open.add("mileage")
  if (f.gearboxes.length) open.add("gearbox")
  if (f.bodyTypes.length) open.add("bodyType")
  if (f.colours.length) open.add("colour")
  if (f.doors.length) open.add("doors")
  if (f.seats.length) open.add("seats")
  if (f.fuelTypes.length) open.add("fuelType")
  if (f.accelerations.length) open.add("acceleration")
  if (f.engineSizeFrom || f.engineSizeTo) open.add("engineSize")
  if (f.driveTypes.length) open.add("driveType")
  if (f.bootSpaces.length) open.add("bootSpace")
  if (f.sellerTypes.length) open.add("sellerType")
  if (f.fromPostingDate || f.toPostingDate) open.add("postedDate")
  return open
}

const arraySummary = (arr?: string[]) => (arr && arr.length > 0 ? arr.join(", ") : "Selection")
const rangeSummary = (from?: string, to?: string, suffix = "") =>
  from || to ? `${from ?? "Any"} - ${to ?? "Any"}${suffix}` : "Selection"

function AccordionSection({
  title,
  summary,
  isOpen,
  onToggle,
  children,
}: {
  title: string
  summary: string
  isOpen: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3.5">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-black">{title}</p>
          {!isOpen && <p className="mt-0.5 truncate text-sm text-gray-400">{summary}</p>}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-black transition-transform duration-150 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>
      {isOpen && <div className="mt-4">{children}</div>}
    </div>
  )
}

export default function FiltersSortDialog({
  open,
  onClose,
  onSearch,
  initialFilters,
}: FiltersSortDialogProps) {
  const [filters, setFilters] = useState<DialogFilters>(EMPTY_DIALOG_FILTERS)
  const filterCurrency = useViewerCurrency()
  const [openSections, setOpenSections] = useState<Set<SectionKey>>(new Set(["price"]))

  // Fresh prefill every time the dialog opens — starts from the empty
  // defaults, then layers on only the compatible fields the caller passes
  // in (Year/Price/Mileage/Gearbox/Body Type).
  //
  // IMPORTANT: `{ ...EMPTY_DIALOG_FILTERS, ...initialFilters }` is NOT safe
  // on its own — if initialFilters has an explicit `key: undefined` (e.g.
  // GuestCarListing's dialogView sets `gearboxes: quickFilters.gearboxes`,
  // which is frequently literally `undefined`), the spread OVERWRITES
  // EMPTY_DIALOG_FILTERS' `[]` default with `undefined`, since the key is
  // still present on the object even though its value is undefined. That
  // silently turned `filters.gearboxes` / `filters.bodyTypes` into
  // `undefined`, which crashed with "Cannot read properties of undefined
  // (reading 'includes')" the moment the Gearbox or Body Type section was
  // opened. Stripping undefined-valued keys before merging closes that gap
  // for every field, not just these two.
  useEffect(() => {
    if (!open) return
    const definedOnly = initialFilters
      ? (Object.fromEntries(
          Object.entries(initialFilters).filter(([, v]) => v !== undefined)
        ) as Partial<DialogFilters>)
      : {}
    const merged = { ...EMPTY_DIALOG_FILTERS, ...definedOnly }
    setFilters(merged)
    // Sections with a filter already selected start open; with none selected,
    // Price is open as before.
    const withSelection = sectionsWithSelection(merged)
    setOpenSections(withSelection.size > 0 ? withSelection : new Set<SectionKey>(["price"]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = <K extends keyof DialogFilters>(key: K, value: DialogFilters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }))

  const toggleMulti = (key: MultiKey, value: string) =>
    setFilters((prev) => {
      const arr = prev[key]
      return {
        ...prev,
        [key]: arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value],
      }
    })

  const toggleSection = (key: SectionKey) =>
    setOpenSections((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const resetAll = () => setFilters(EMPTY_DIALOG_FILTERS)

  const { data: years } = useYears()
  const { data: makes, isLoading: makesLoading } = useMakes()
  const { data: models, isLoading: modelsLoading } = useModels(filters.make)
  const { data: fromPortsData, isLoading: fromPortsLoading } = usePorts(filters.fromCountry)
  const { data: toPortsData,   isLoading: toPortsLoading }   = usePorts(filters.toCountry)
  const { data: vehicleStatuses, isLoading: vsLoading }  = useVehicleStatuses()
  const { data: gearboxes,       isLoading: gbLoading }  = useGearboxes()
  const { data: bodyTypes,       isLoading: btLoading }  = useBodyTypes()
  const { data: colours,         isLoading: colLoading } = useColours()
  const { data: doors,           isLoading: doLoading }  = useDoorOptions()
  const { data: seats,           isLoading: seLoading }  = useSeatOptions()
  const { data: fuelTypes,       isLoading: ftLoading }  = useFuelTypes()
  const { data: accelerations,   isLoading: acLoading }  = useAccelerationRanges()
  const { data: driveTypes,      isLoading: dtLoading }  = useDriveTypes()
  const { data: bootSpaces,      isLoading: bsLoading }  = useBootSpaces()
  const { data: sellerTypes,     isLoading: stLoading }  = useSellerTypes()
  const { data: countries,       isLoading: ctLoading }  = useCountries()
  const { data: fromCities,      isLoading: fromCitiesLoading } = useCities(filters.fromCountry)
  const { data: toCities,        isLoading: toCitiesLoading }   = useCities(filters.toCountry)

  const { data: allAds = [] } = useAllAds()
  const counts = useMemo(() => computeFilterCounts(allAds, filters), [allAds, filters])

  if (!open) return null

  // City is only offered (and applied) while a "Landed" status is ticked.
  const showCity = filters.vehicleStatuses.some((st) => /land/i.test(st))

  const handleApply = () => {
    onSearch((showCity ? filters : { ...filters, fromCity: "", toCity: "" }) as Partial<AdvancedFilters>)
    onClose()
  }

  // ── Option lists ────────────────────────────────────────────────────────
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

  const makeOptions = (makes ?? []).map((mk: { name: string }) => ({ value: mk.name, label: mk.name }))
  const modelOptions = (models ?? []).map((md: { name: string }) => ({ value: md.name, label: md.name }))
  const fromCountryOptions = (countries ?? []).map((c) => ({ value: c.name, label: c.name }))
  const toCountryOptions = fromCountryOptions
  const fromCityOptions = (fromCities ?? []).map((c) => ({ value: c.name, label: c.name }))
  const toCityOptions = (toCities ?? []).map((c) => ({ value: c.name, label: c.name }))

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

  // ── Collapsed-state summaries ───────────────────────────────────────────
  const priceSummary = filters.priceFrom || filters.priceTo
    ? `${filterCurrency} ${filters.priceFrom ?? "Any"} - ${filterCurrency} ${filters.priceTo ?? "Any"}`
    : "Selection"
  const makeModelSummary = [filters.make, filters.model].filter(Boolean).join(" ") || "All"
  const countrySummary = filters.fromCountry || filters.toCountry
    ? `${filters.fromCountry ?? "Any"} - ${filters.toCountry ?? "Any"}`
    : "Selection"
  const citySummary = filters.fromCity || filters.toCity
    ? `${filters.fromCity ?? "Any"} - ${filters.toCity ?? "Any"}`
    : "Selection"
  const portSummary = filters.fromPort || filters.toPort
    ? `${filters.fromPort ?? "Any"} - ${filters.toPort ?? "Any"}`
    : "Selection"
  const postedDateSummary = filters.fromPostingDate || filters.toPostingDate
    ? `${filters.fromPostingDate ?? "Any"} - ${filters.toPostingDate ?? "Any"}`
    : "Selection"
  const yearSummary = rangeSummary(filters.yearFrom, filters.yearTo)
  const mileageSummary = rangeSummary(filters.mileageFrom, filters.mileageTo, " km")
  const engineSizeSummary = rangeSummary(filters.engineSizeFrom, filters.engineSizeTo, "cc")
  const etaSummary = filters.eta ? (RAW_ETA_LABELS[filters.eta] ?? filters.eta) : "Selection"
  const vehicleStatusSummary = arraySummary(filters.vehicleStatuses)
  const gearboxSummary = arraySummary(filters.gearboxes)
  const bodyTypeSummary = arraySummary(filters.bodyTypes)
  const colourSummary = arraySummary(filters.colours)
  const doorsSummary = arraySummary(filters.doors)
  const seatsSummary = arraySummary(filters.seats)
  const fuelTypeSummary = arraySummary(filters.fuelTypes)
  const accelerationSummary = arraySummary(filters.accelerations)
  const driveTypeSummary = arraySummary(filters.driveTypes)
  const bootSpaceSummary = arraySummary(filters.bootSpaces)
  const sellerTypeSummary = arraySummary(filters.sellerTypes)

  const activeCount = Object.values(filters).filter((v) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v)
  ).length

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto bg-[#111113]/50 px-4 py-8 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative mx-auto flex w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between rounded-t-2xl border-b border-gray-100 bg-white px-6 py-4">
          <h2 className="text-xl font-bold text-black">Filter and sort</h2>
          <button
            onClick={onClose}
            aria-label="Close filters"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-[#212123]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Accordion field list */}
        <div className="space-y-3 px-6 py-4">
          <AccordionSection
            title="Year" summary={yearSummary}
            isOpen={openSections.has("year")} onToggle={() => toggleSection("year")}
          >
            <RangeRow
              fromValue={filters.yearFrom} onFromChange={(v) => set("yearFrom", v)}
              fromOptions={advYearOptions} fromPlaceholder="From"
              toValue={filters.yearTo}    onToChange={(v) => set("yearTo", v)}
              toOptions={advYearOptions}  toPlaceholder="To"
            />
          </AccordionSection>

          <AccordionSection
            title="Make and Model" summary={makeModelSummary}
            isOpen={openSections.has("makeModel")} onToggle={() => toggleSection("makeModel")}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <LabeledSearchableSelect
                label="Make"
                value={filters.make}
                onChange={(v) => { set("make", v); set("model", "") }}
                placeholder="All"
                allLabel="All"
                options={makeOptions}
                loading={makesLoading}
              />
              <LabeledSearchableSelect
                label="Model"
                value={filters.model}
                onChange={(v) => set("model", v)}
                placeholder="All"
                allLabel="All"
                options={modelOptions}
                disabled={!filters.make}
                loading={modelsLoading}
              />
            </div>
          </AccordionSection>

          <AccordionSection
            title="Mileage" summary={mileageSummary}
            isOpen={openSections.has("mileage")} onToggle={() => toggleSection("mileage")}
          >
            <RangeRow
              fromValue={filters.mileageFrom} onFromChange={(v) => set("mileageFrom", v)}
              fromOptions={mileageOptions}    fromPlaceholder="Min km"
              toValue={filters.mileageTo}     onToChange={(v) => set("mileageTo", v)}
              toOptions={mileageOptions}      toPlaceholder="Max km"
            />
          </AccordionSection>

          <AccordionSection
            title="ETA" summary={etaSummary}
            isOpen={openSections.has("eta")} onToggle={() => toggleSection("eta")}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <LabeledSearchableSelect
                value={filters.eta}
                onChange={(v) => set("eta", v)}
                placeholder="Arrival time"
                options={etaOptions}
              />
            </div>
          </AccordionSection>

          <AccordionSection
            title="Vehicle Status" summary={vehicleStatusSummary}
            isOpen={openSections.has("vehicleStatus")} onToggle={() => toggleSection("vehicleStatus")}
          >
            <CheckboxGroup
              items={vsItems} selected={filters.vehicleStatuses}
              onToggle={(v) => toggleMulti("vehicleStatuses", v)}
              cols={4} loading={vsLoading} filterName="vehicle statuses"
            />
          </AccordionSection>

          <AccordionSection
            title="Price Range" summary={priceSummary}
            isOpen={openSections.has("price")} onToggle={() => toggleSection("price")}
          >
            <PriceInputRangeRow
              fromValue={filters.priceFrom} onFromChange={(v) => set("priceFrom", v)}
              fromPlaceholder="Min Price"
              toValue={filters.priceTo}     onToChange={(v) => set("priceTo", v)}
              toPlaceholder="Max Price"
            />
          </AccordionSection>

          <AccordionSection
            title="Gearbox" summary={gearboxSummary}
            isOpen={openSections.has("gearbox")} onToggle={() => toggleSection("gearbox")}
          >
            <CheckboxGroup
              items={gbItems} selected={filters.gearboxes}
              onToggle={(v) => toggleMulti("gearboxes", v)}
              cols={4} loading={gbLoading} filterName="gearbox options"
            />
          </AccordionSection>

          <AccordionSection
            title="Engine Size" summary={engineSizeSummary}
            isOpen={openSections.has("engineSize")} onToggle={() => toggleSection("engineSize")}
          >
            <RangeRow
              fromValue={filters.engineSizeFrom} onFromChange={(v) => set("engineSizeFrom", v)}
              fromOptions={engineOptions}         fromPlaceholder="Min cc"
              toValue={filters.engineSizeTo}      onToChange={(v) => set("engineSizeTo", v)}
              toOptions={engineOptions}           toPlaceholder="Max cc"
            />
          </AccordionSection>

          <AccordionSection
            title="Body type" summary={bodyTypeSummary}
            isOpen={openSections.has("bodyType")} onToggle={() => toggleSection("bodyType")}
          >
            <BodyTypeCheckboxGroup
              items={btItems}
              selected={filters.bodyTypes}
              onToggle={(v) => toggleMulti("bodyTypes", v)}
              loading={btLoading}
            />
          </AccordionSection>

          <AccordionSection
            title="Country" summary={countrySummary}
            isOpen={openSections.has("country")} onToggle={() => toggleSection("country")}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <LabeledSearchableSelect
                label="From Country"
                value={filters.fromCountry}
                onChange={(v) => { set("fromCountry", v); set("fromPort", ""); set("fromCity", "") }}
                placeholder="Origin Country"
                options={fromCountryOptions}
                disabled={ctLoading}
                loading={ctLoading}
              />
              <LabeledSearchableSelect
                label="To Country"
                value={filters.toCountry}
                onChange={(v) => { set("toCountry", v); set("toPort", ""); set("toCity", "") }}
                placeholder="Destination Country"
                options={toCountryOptions}
                disabled={ctLoading}
                loading={ctLoading}
              />
            </div>
          </AccordionSection>

          {showCity && (
            <AccordionSection
              title="City" summary={citySummary}
              isOpen={openSections.has("city")} onToggle={() => toggleSection("city")}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <LabeledSearchableSelect
                  label="From City"
                  value={filters.fromCity}
                  onChange={(v) => set("fromCity", v)}
                  placeholder={!filters.fromCountry ? "Select country first" : "Origin City"}
                  options={fromCityOptions}
                  disabled={!filters.fromCountry || fromCitiesLoading}
                  loading={fromCitiesLoading}
                />
                <LabeledSearchableSelect
                  label="To City"
                  value={filters.toCity}
                  onChange={(v) => set("toCity", v)}
                  placeholder={!filters.toCountry ? "Select country first" : "Destination City"}
                  options={toCityOptions}
                  disabled={!filters.toCountry || toCitiesLoading}
                  loading={toCitiesLoading}
                />
              </div>
            </AccordionSection>
          )}

          <AccordionSection
            title="Port" summary={portSummary}
            isOpen={openSections.has("port")} onToggle={() => toggleSection("port")}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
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
          </AccordionSection>

          <AccordionSection
            title="Posted Date" summary={postedDateSummary}
            isOpen={openSections.has("postedDate")} onToggle={() => toggleSection("postedDate")}
          >
            <DateRangeRow
              fromValue={filters.fromPostingDate} onFromChange={(v) => set("fromPostingDate", v)}
              fromPlaceholder="From Date"
              toValue={filters.toPostingDate}     onToChange={(v) => set("toPostingDate", v)}
              toPlaceholder="To Date"
            />
          </AccordionSection>

          <AccordionSection
            title="Colour" summary={colourSummary}
            isOpen={openSections.has("colour")} onToggle={() => toggleSection("colour")}
          >
            <ColourCheckboxGroup
              colours={colours ?? []} selected={filters.colours}
              onToggle={(v) => toggleMulti("colours", v)}
              countMap={counts.colours} loading={colLoading} filterName="colours"
            />
          </AccordionSection>

          <AccordionSection
            title="Doors" summary={doorsSummary}
            isOpen={openSections.has("doors")} onToggle={() => toggleSection("doors")}
          >
            <CheckboxGroup
              items={doItems} selected={filters.doors}
              onToggle={(v) => toggleMulti("doors", v)}
              cols={4} loading={doLoading} filterName="door options"
            />
          </AccordionSection>

          <AccordionSection
            title="Seats" summary={seatsSummary}
            isOpen={openSections.has("seats")} onToggle={() => toggleSection("seats")}
          >
            <CheckboxGroup
              items={seItems} selected={filters.seats}
              onToggle={(v) => toggleMulti("seats", v)}
              cols={4} loading={seLoading} filterName="seat options"
            />
          </AccordionSection>

          <AccordionSection
            title="Fuel type" summary={fuelTypeSummary}
            isOpen={openSections.has("fuelType")} onToggle={() => toggleSection("fuelType")}
          >
            <CheckboxGroup
              items={ftItems} selected={filters.fuelTypes}
              onToggle={(v) => toggleMulti("fuelTypes", v)}
              cols={4} loading={ftLoading} filterName="fuel types"
            />
          </AccordionSection>

          <AccordionSection
            title="Acceleration (0–62mph)" summary={accelerationSummary}
            isOpen={openSections.has("acceleration")} onToggle={() => toggleSection("acceleration")}
          >
            <CheckboxGroup
              items={acItems} selected={filters.accelerations}
              onToggle={(v) => toggleMulti("accelerations", v)}
              cols={4} loading={acLoading} filterName="acceleration ranges"
            />
          </AccordionSection>

          <AccordionSection
            title="Drive Type" summary={driveTypeSummary}
            isOpen={openSections.has("driveType")} onToggle={() => toggleSection("driveType")}
          >
            <CheckboxGroup
              items={dtItems} selected={filters.driveTypes}
              onToggle={(v) => toggleMulti("driveTypes", v)}
              cols={4} loading={dtLoading} filterName="drive types"
            />
          </AccordionSection>

          <AccordionSection
            title="Boot Space" summary={bootSpaceSummary}
            isOpen={openSections.has("bootSpace")} onToggle={() => toggleSection("bootSpace")}
          >
            <CheckboxGroup
              items={bsItems} selected={filters.bootSpaces}
              onToggle={(v) => toggleMulti("bootSpaces", v)}
              cols={4} loading={bsLoading} filterName="boot space options"
            />
          </AccordionSection>

          <AccordionSection
            title="Seller Type" summary={sellerTypeSummary}
            isOpen={openSections.has("sellerType")} onToggle={() => toggleSection("sellerType")}
          >
            <CheckboxGroup
              items={stItems} selected={filters.sellerTypes}
              onToggle={(v) => toggleMulti("sellerTypes", v)}
              cols={4} loading={stLoading} filterName="seller types"
            />
          </AccordionSection>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-[#E9E9EC] bg-white px-6 py-4">
          <button
            type="button"
            onClick={resetAll}
            className="flex h-[46px] items-center gap-2 rounded-[10px] border border-[#D8D8D8] bg-white px-5 text-[16px] font-medium text-[#212123] transition-colors hover:border-[#F0652E] hover:bg-[#FFF4EF] hover:text-[#F0652E]"
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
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
            {activeCount > 0 && (
              <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-white px-1.5 text-[12px] font-bold text-[#F0652E]">
                {activeCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}