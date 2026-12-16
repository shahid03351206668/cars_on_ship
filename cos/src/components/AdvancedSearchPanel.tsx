import { useState, useCallback, useMemo } from "react"
import { ChevronDown, ChevronLeft, RotateCcw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  useMakes,
  useModels,
  useVariants,
  useYears,
  usePorts,
  useVehicleStatuses,
  useGearboxes,
  useBodyTypes,
  useColours,
  useDoorOptions,
  useSeatOptions,
  useFuelTypes,
  useAccelerationRanges,
  useDriveTypes,
  useBootSpaces,
  useSellerTypes,
  useCountries,
  useCities,
} from "@/hooks/useVehicles"
import type { BodyType, Colour } from "@/api/vehicles"
import { useAllAds } from "@/hooks/useAllAds"
import {
  computeFilterCounts,
  withExactCount,
  withUpperBucketCount,
  withCount,
} from "@/utils/filterCounts"
import { SearchableSelectField } from "./ui/Searchableselectfield"

// ─── Design token ─────────────────────────────────────────────
const TEXT = "#2E2E2E"

// ─── Filter State ─────────────────────────────────────────────

export interface AdvancedFilters {
  make: string
  model: string
  variant: string
  yearFrom: string
  yearTo: string
  priceFrom: string
  priceTo: string
  mileageFrom: string
  mileageTo: string
  eta: string
  fromPort: string
  toPort: string
  fromCountry: string
  toCountry: string
  fromCity: string
  toCity: string
  fromPostingDate: string
  toPostingDate: string
  vehicleStatuses: string[]
  gearboxes: string[]
  bodyTypes: string[]
  colours: string[]
  doors: string[]
  seats: string[]
  fuelTypes: string[]
  accelerations: string[]
  driveTypes: string[]
  bootSpaces: string[]
  sellerTypes: string[]
  engineSizeFrom: string
  engineSizeTo: string
  limit?: number
}

const EMPTY_FILTERS: AdvancedFilters = {
  make: "", model: "", variant: "",
  yearFrom: "", yearTo: "",
  priceFrom: "", priceTo: "",
  mileageFrom: "", mileageTo: "",
  eta: "",
  fromPort: "", toPort: "",
  fromCountry: "", toCountry: "",
  fromCity: "", toCity: "",
  fromPostingDate: "", toPostingDate: "",
  vehicleStatuses: [], gearboxes: [],
  bodyTypes: [], colours: [], doors: [], seats: [],
  fuelTypes: [], accelerations: [], driveTypes: [],
  bootSpaces: [], sellerTypes: [],
  engineSizeFrom: "", engineSizeTo: "",
}

// ─── Helpers ──────────────────────────────────────────────────

function splitLabelCount(full: string): { name: string; count: string | null } {
  const m = full.match(/^(.*?)\s*\((\d[\d,]*)\)$/)
  if (!m) return { name: full, count: null }
  return { name: m[1].trim(), count: `(${m[2]})` }
}

// ─── Collapsible Section ───────────────────────────────────────

function SectionHeader({ title, open, onToggle }: { title: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full select-none items-center justify-between"
    >
      <span className="text-[15px] font-bold" style={{ color: TEXT }}>{title}</span>
      <ChevronDown
        className={`ml-2 h-4 w-4 shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        style={{ color: TEXT }}
      />
    </button>
  )
}

function Section({ title, children, defaultOpen = false }: {
  title: string
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3.5">
      <SectionHeader title={title} open={open} onToggle={() => setOpen((v) => !v)} />
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="pt-3">{children}</div>
        </div>
      </div>
    </div>
  )
}

// ─── Fields ───────────────────────────────────────────────────

function SelectField({
  label, value, onChange, placeholder, options, disabled, loading,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  options: { value: string; label: string }[]
  disabled?: boolean
  loading?: boolean
}) {
  if (loading) {
    return (
      <div className="min-w-0 flex-1">
        {label && <p className="mb-1.5 text-[11px] font-medium" style={{ color: TEXT }}>{label}</p>}
        <div className="h-10 animate-pulse rounded-md bg-gray-100" />
      </div>
    )
  }
  return (
    <div className="min-w-0 flex-1">
      {label && <p className="mb-1.5 text-[11px] font-medium" style={{ color: TEXT }}>{label}</p>}
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full appearance-none rounded-md border border-gray-300 bg-white px-3 py-2.5 pr-9 text-[11px] transition-all focus:border-[#FC7844] focus:outline-none focus:ring-1 focus:ring-[#FC7844] disabled:cursor-not-allowed disabled:opacity-40"
          style={{ color: TEXT }}
        >
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      </div>
    </div>
  )
}

// ─── Price input field (plain number input, no select/count) ──────────────
// Price Range used to reuse SelectField + bucketed count options (see
// commented-out priceOptions below). Client wants a free-text min/max
// instead — no count against price for now. Styled identically to
// SelectField's wrapper/label so nothing else visually shifts; the only
// differences are a plain <input type="number"> instead of <select> and no
// dropdown chevron icon (doesn't apply to a text input).
// PRICE: may bring the select/count version back later — SelectField and
// priceOptions are left in place, just unused for Price Range.

function PriceInputField({
  label, value, onChange, placeholder, disabled,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  disabled?: boolean
}) {
  return (
    <div className="min-w-0 flex-1">
      {label && <p className="mb-1.5 text-[11px] font-medium" style={{ color: TEXT }}>{label}</p>}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full rounded-md border border-gray-300 bg-white px-3 py-2.5 text-[11px] outline-none focus:outline-none focus:ring-0 focus:border-gray-400 disabled:cursor-not-allowed disabled:opacity-40 transition-all"
        style={{ color: TEXT, WebkitTapHighlightColor: "transparent" }}
      />
    </div>
  )
}

function PriceInputRangeRow({
  fromValue, onFromChange, toValue, onToChange,
  fromLabel = "From", toLabel = "To", placeholder = "Any",
}: {
  fromValue: string; onFromChange: (v: string) => void
  toValue: string; onToChange: (v: string) => void
  fromLabel?: string; toLabel?: string; placeholder?: string
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <PriceInputField label={fromLabel} value={fromValue} onChange={onFromChange} placeholder={placeholder} />
      <PriceInputField label={toLabel} value={toValue} onChange={onToChange} placeholder={placeholder} />
    </div>
  )
}

function DateField({
  label, value, onChange, disabled,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <div className="min-w-0 flex-1">
      {label && <p className="mb-1.5 text-[11px] font-medium" style={{ color: TEXT }}>{label}</p>}
      <div className="relative">
        <input
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full rounded-md border border-gray-300 bg-white px-3 py-2.5 pr-9 text-[11px] transition-all focus:border-[#FC7844] focus:outline-none focus:ring-1 focus:ring-[#FC7844] disabled:cursor-not-allowed disabled:opacity-40"
          style={{ color: TEXT }}
        />
        {value && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onChange("") }}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-gray-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Checkbox group ────────────────────────────────────────────

function CheckboxGroup({
  items, selected, onToggle, cols = 2, loading,
}: {
  items: { value: string; label: string }[]
  selected: string[]
  onToggle: (v: string) => void
  cols?: 2 | 3
  loading?: boolean
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {[...Array(4)].map((_, i) => <div key={i} className="h-6 animate-pulse rounded bg-gray-100" />)}
      </div>
    )
  }
  const colClass = cols === 3 ? "grid-cols-3" : "grid-cols-2"
  return (
    <div className={`grid ${colClass} gap-x-4 gap-y-1`}>
      {items.map((item) => {
        const { name, count } = splitLabelCount(item.label)
        const checked = selected.includes(item.value)
        return (
          <label key={item.value} className="group flex cursor-pointer items-center gap-2 py-1.5">
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggle(item.value)}
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 accent-[#FC7844]"
            />
            <span
              className={`text-[11px] ${checked ? "font-semibold text-[#FC7844]" : ""}`}
              style={checked ? undefined : { color: TEXT }}
            >
              {name}
            </span>
            {count && <span className="text-[11px] text-gray-400">{count}</span>}
          </label>
        )
      })}
    </div>
  )
}

// ─── Colour group ──────────────────────────────────────────────

function ColourCheckboxGroup({
  colours, selected, onToggle, countMap, loading,
}: {
  colours: Colour[]
  selected: string[]
  onToggle: (v: string) => void
  countMap: Record<string, number>
  loading?: boolean
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {[...Array(6)].map((_, i) => <div key={i} className="h-7 animate-pulse rounded bg-gray-100" />)}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
      {colours.map((c) => {
        const checked = selected.includes(c.name)
        const n = countMap[c.name]
        return (
          <label key={c.name} className="flex cursor-pointer items-center gap-2 py-1.5">
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggle(c.name)}
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 accent-[#FC7844]"
            />
            <span
              className="h-5 w-5 shrink-0 rounded-full border border-gray-300"
              style={{ backgroundColor: c.color_code || "#ccc" }}
            />
            <span
              className={`truncate text-[11px] ${checked ? "font-semibold text-[#FC7844]" : ""}`}
              style={checked ? undefined : { color: TEXT }}
            >
              {c.name}
            </span>
            {n ? <span className="text-[11px] text-gray-400">({n.toLocaleString()})</span> : null}
          </label>
        )
      })}
    </div>
  )
}

// ─── Range rows ───────────────────────────────────────────────

function SelectRangeRow({
  fromValue, onFromChange, fromOptions, fromLoading,
  toValue, onToChange, toOptions, toLoading,
  fromLabel = "From", toLabel = "To", placeholder = "Any",
}: {
  fromValue: string; onFromChange: (v: string) => void
  fromOptions: { value: string; label: string }[]; fromLoading?: boolean
  toValue: string; onToChange: (v: string) => void
  toOptions: { value: string; label: string }[]; toLoading?: boolean
  fromLabel?: string; toLabel?: string; placeholder?: string
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <SelectField label={fromLabel} value={fromValue} onChange={onFromChange} placeholder={placeholder} options={fromOptions} loading={fromLoading} />
      <SelectField label={toLabel} value={toValue} onChange={onToChange} placeholder={placeholder} options={toOptions} loading={toLoading} />
    </div>
  )
}

function DateRangeRow({
  fromValue, onFromChange, toValue, onToChange,
}: {
  fromValue: string; onFromChange: (v: string) => void
  toValue: string; onToChange: (v: string) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <DateField label="From" value={fromValue} onChange={onFromChange} />
      <DateField label="To" value={toValue} onChange={onToChange} />
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────

interface Props {
  onSearch: (filters: AdvancedFilters) => void
  onClose?: () => void
  onToggle?: (open: boolean) => void
  initialFilters?: Partial<AdvancedFilters>
  /** Fill the height of the section it sits in (no 90vh cap) so it lines up with the content beside it. */
  fillHeight?: boolean
}

export default function AdvancedSearchPanel({ onSearch, onClose, onToggle, initialFilters, fillHeight = false }: Props) {
  const [filters, setFilters] = useState<AdvancedFilters>({ ...EMPTY_FILTERS, ...initialFilters })

  // Adjust state during render when initialFilters changes (e.g. a new
  // search arrives from the Hero while this panel instance is already
  // mounted). React-recommended pattern — done in render body, not useEffect.
  // initialFiltersVersion bumps on every change and is used as a `key`
  // suffix on each <Section>, forcing only sections to remount and
  // re-evaluate defaultOpen when a genuinely new search comes in — sections
  // the user toggled manually in between are left untouched.
  const [prevInitialFilters, setPrevInitialFilters] = useState(initialFilters)
  const [initialFiltersVersion, setInitialFiltersVersion] = useState(0)
  if (initialFilters !== prevInitialFilters) {
    setPrevInitialFilters(initialFilters)
    setFilters({ ...EMPTY_FILTERS, ...initialFilters })
    setInitialFiltersVersion((v) => v + 1)
  }

  const isSectionActive = (keys: (keyof AdvancedFilters)[]): boolean =>
    keys.some((k) => {
      const v = filters[k]
      return Array.isArray(v) ? v.length > 0 : Boolean(v)
    })

  const [panelOpen, setPanelOpen] = useState(true)
  const togglePanel = (next: boolean) => { setPanelOpen(next); onToggle?.(next) }

  // ── Hooks ────────────────────────────────────────────────────
  const { data: makes,           isLoading: makesLoading    } = useMakes()
  const { data: models,          isLoading: modelsLoading   } = useModels(filters.make)
  const { data: variants,        isLoading: variantsLoading } = useVariants(filters.model, filters.yearFrom)
  const { data: years,           isLoading: yearsLoading    } = useYears()
const { data: fromPortsData,   isLoading: fromPortsLoading } = usePorts(filters.fromCountry)
  const { data: toPortsData,     isLoading: toPortsLoading   } = usePorts(filters.toCountry)
  const { data: vehicleStatuses, isLoading: vsLoading       } = useVehicleStatuses()
  const { data: gearboxes,       isLoading: gbLoading       } = useGearboxes()
  const { data: bodyTypes,       isLoading: btLoading       } = useBodyTypes()
  const { data: colours,         isLoading: colLoading      } = useColours()
  const { data: doors,           isLoading: doLoading       } = useDoorOptions()
  const { data: seats,           isLoading: seLoading       } = useSeatOptions()
  const { data: fuelTypes,       isLoading: ftLoading       } = useFuelTypes()
  const { data: accelerations,   isLoading: acLoading       } = useAccelerationRanges()
  const { data: driveTypes,      isLoading: dtLoading       } = useDriveTypes()
  const { data: bootSpaces,      isLoading: bsLoading       } = useBootSpaces()
  const { data: sellerTypes,     isLoading: stLoading       } = useSellerTypes()
  const { data: countries,       isLoading: ctLoading       } = useCountries()
  const { data: fromCities,      isLoading: fromCitiesLoading } = useCities(filters.fromCountry)
  const { data: toCities,        isLoading: toCitiesLoading   } = useCities(filters.toCountry)

  const { data: allAds = [] } = useAllAds()
  const counts = useMemo(() => computeFilterCounts(allAds, filters), [allAds, filters])

  const set = useCallback(<K extends keyof AdvancedFilters>(key: K, val: AdvancedFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: val })), [])

  const toggleMulti = useCallback((key: keyof AdvancedFilters, val: string) =>
    setFilters((f) => {
      const arr = f[key] as string[]
      return { ...f, [key]: arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val] }
    }), [])

  const reset = () => setFilters(EMPTY_FILTERS)

  // The City section only makes sense for cars that have already landed, so it shows only while a "Landed" status is ticked.
  const showCity = filters.vehicleStatuses.some((st) => /land/i.test(st))
  const applyFilters = () => onSearch(showCity ? filters : { ...filters, fromCity: "", toCity: "" })

  // ── Option arrays ─────────────────────────────────────────────
  const yearOptions = (years ?? []).map((y) => ({
    value: String(y.year),
    label: withExactCount(String(y.year), counts.years, String(y.year)),
  }))

const fromPortOptions = (fromPortsData ?? []).map((p) => ({
    value: p.name, label: withExactCount(p.name, counts.fromPorts, p.name),
  }))
  const toPortOptions = (toPortsData ?? []).map((p) => ({
    value: p.name, label: withExactCount(p.name, counts.toPorts, p.name),
  }))

  const countryOptions = (countries ?? []).map((c) => ({ value: c.name, label: c.name }))
  const fromCityOptions = (fromCities ?? []).map((c) => ({ value: c.name, label: c.name }))
  const toCityOptions = (toCities ?? []).map((c) => ({ value: c.name, label: c.name }))

  // PRICE: bucket-count select options disabled — Price Range is now a
  // plain input, not a select. No count is shown against price right now.
  // May bring this back if we switch back to a dropdown/slider later.
  // const priceOptions = [500, 1000, 2000, 3000, 5000, 8000, 10000, 15000, 20000, 30000, 50000].map((p) => ({
  //   value: String(p),
  //   label: withUpperBucketCount(`£${p.toLocaleString()}`, counts.prices, String(p)),
  // }))

  const mileageOptions = [
    { value: "10000", label: "10,000 km" }, { value: "30000", label: "30,000 km" },
    { value: "50000", label: "50,000 km" }, { value: "80000", label: "80,000 km" },
    { value: "100000", label: "100,000 km" }, { value: "150000", label: "150,000 km" },
    { value: "200000", label: "200,000 km" },
  ].map((m) => ({ value: m.value, label: withUpperBucketCount(m.label, counts.mileages, m.value) }))

  const engineOptions = [
    { value: "660", label: "660cc" }, { value: "1000", label: "1,000cc" },
    { value: "1300", label: "1,300cc" }, { value: "1500", label: "1,500cc" },
    { value: "2000", label: "2,000cc" }, { value: "2500", label: "2,500cc" },
    { value: "3000", label: "3,000cc" }, { value: "3500", label: "3,500cc" },
    { value: "4000", label: "4,000cc+" },
  ].map((e) => ({ value: e.value, label: withUpperBucketCount(e.label, counts.engineSizes, e.value) }))

  const etaOptions = [
    { value: "7", label: "Coming in 7 days" }, { value: "14", label: "Coming in 14 days" },
    { value: "30", label: "Coming in 30 days" }, { value: "60", label: "Coming in 60 days" },
  ].map((e) => ({ value: e.value, label: withExactCount(e.label, counts.etaOptions, e.value) }))

  const mkItems = (src: { name: string }[] | undefined, cm: Record<string, number>) =>
    (src ?? []).map((x) => ({ value: x.name, label: withCount(x.name, cm, x.name) }))

  const activeCount = Object.entries(filters).reduce((acc, [, v]) =>
    Array.isArray(v) ? acc + v.length : acc + (v ? 1 : 0), 0)

  // ── Collapsed ─────────────────────────────────────────────────
  if (!panelOpen) {
    return (
      <div className="flex h-fit w-14 shrink-0 flex-col overflow-hidden rounded-xl bg-white shadow-sm transition-all duration-300 ease-in-out">
        <div className="flex items-center justify-center px-3 py-3">
          <button
            type="button"
            onClick={() => togglePanel(true)}
            aria-label="Expand filters"
            aria-expanded={false}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 transition-colors hover:bg-gray-50"
          >
            <ChevronLeft className="h-4 w-4 rotate-180" style={{ color: TEXT }} />
            {activeCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FC7844] px-1 text-[9px] font-bold text-white">
                {activeCount}
              </span>
            )}
          </button>
        </div>
      </div>
    )
  }

  // ── Expanded ──────────────────────────────────────────────────
  return (
    <div className={`flex h-full w-full flex-col overflow-hidden rounded-xl bg-white shadow-sm transition-all duration-300 ease-in-out ${fillHeight ? "max-h-[90vh] dwide:max-h-none" : "max-h-[90vh] md:max-h-[90vh] xl:max-h-[90vh]"}`}>

      {/* Classy, brand-colored scrollbar for the filter body */}
      <style>{`
        .advanced-filter-scrollbar {
          scrollbar-width: thin;
          scrollbar-color: #FC7844 #E5E7EB;
        }
        .advanced-filter-scrollbar::-webkit-scrollbar {
          width: 4px !important;
          height: 4px !important;
        }
        .advanced-filter-scrollbar::-webkit-scrollbar-track {
          background-color: #E5E7EB !important;
          border-radius: 2px;
        }
        .advanced-filter-scrollbar::-webkit-scrollbar-thumb {
          background-color: #FC7844 !important;
          border-radius: 2px;
        }
        .advanced-filter-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: #e86a35 !important;
        }
        .advanced-filter-scrollbar::-webkit-scrollbar-button {
          display: none !important;
          width: 0 !important;
          height: 0 !important;
          -webkit-appearance: none;
        }
        .advanced-filter-scrollbar::-webkit-scrollbar-corner {
          background: transparent;
        }
      `}</style>

      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-gray-100 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : togglePanel(false))}
            aria-label="Collapse filters"
            aria-expanded={true}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 transition-colors hover:bg-gray-50"
          >
            <ChevronLeft className="h-4 w-4" style={{ color: TEXT }} />
          </button>
          <span className="text-lg font-bold" style={{ color: TEXT }}>Filters</span>
        </div>
        <button onClick={reset} className="text-sm font-medium text-[#FC7844] transition-colors hover:text-[#e86a35]">
          Reset all
        </button>
      </div>

      {/* Scrollable body */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 advanced-filter-scrollbar">

        <Section
          key={`makeModel-${initialFiltersVersion}`}
          title="Make and model"
          defaultOpen={isSectionActive(["make", "model", "variant"])}
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchableSelectField
              label="Make"
              value={filters.make}
              onChange={(v) => { set("make", v); set("model", ""); set("variant", "") }}
              placeholder="All"
              allLabel="All"
              options={(makes ?? []).map((m) => ({ value: m.name, label: m.name }))}
              loading={makesLoading}
            />
            <SearchableSelectField
              label="Model"
              value={filters.model}
              onChange={(v) => { set("model", v); set("variant", "") }}
              placeholder="All"
              allLabel="All"
              options={(models ?? []).map((m) => ({ value: m.name, label: m.name }))}
              disabled={!filters.make || modelsLoading}
              loading={modelsLoading}
            />
          </div>
          {filters.model && (
            <div className="mt-3">
              <SearchableSelectField
                label="Variant"
                value={filters.variant}
                onChange={(v) => set("variant", v)}
                placeholder="Any"
                options={(variants ?? []).map((m) => ({ value: m.name, label: m.name }))}
                disabled={variantsLoading}
                loading={variantsLoading}
              />
            </div>
          )}
        </Section>

        <Section
          key={`year-${initialFiltersVersion}`}
          title="Year"
          defaultOpen={isSectionActive(["yearFrom", "yearTo"])}
        >
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelectField
              label="From Year"
              value={filters.yearFrom}
              onChange={(v) => { set("yearFrom", v); set("variant", "") }}
              placeholder="Any"
              options={yearOptions}
              loading={yearsLoading}
            />
            <SearchableSelectField
              label="To Year"
              value={filters.yearTo}
              onChange={(v) => set("yearTo", v)}
              placeholder="Any"
              options={yearOptions}
              loading={yearsLoading}
            />
          </div>
        </Section>

        <Section
          key={`price-${initialFiltersVersion}`}
          title="Price Range"
          defaultOpen={isSectionActive(["priceFrom", "priceTo"])}
        >
          <PriceInputRangeRow
            fromValue={filters.priceFrom} onFromChange={(v) => set("priceFrom", v)}
            toValue={filters.priceTo} onToChange={(v) => set("priceTo", v)}
          />
        </Section>

        <Section
          key={`country-${initialFiltersVersion}`}
          title="Country"
          defaultOpen={isSectionActive(["fromCountry", "toCountry"])}
        >
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelectField
              label="From Country"
              value={filters.fromCountry}
              onChange={(v) => { set("fromCountry", v); set("fromPort", ""); set("fromCity", "") }}
              placeholder="Any"
              options={countryOptions}
              disabled={ctLoading}
              loading={ctLoading}
            />
            <SearchableSelectField
              label="To Country"
              value={filters.toCountry}
              onChange={(v) => { set("toCountry", v); set("toPort", ""); set("toCity", "") }}
              placeholder="Any"
              options={countryOptions}
              disabled={ctLoading}
              loading={ctLoading}
            />
          </div>
        </Section>

        <Section
          key={`port-${initialFiltersVersion}`}
          title="Port"
          defaultOpen={isSectionActive(["fromPort", "toPort"])}
        >
          <div className="grid grid-cols-2 gap-3">
            <SearchableSelectField
              label="From"
              value={filters.fromPort}
              onChange={(v) => set("fromPort", v)}
              placeholder={!filters.fromCountry ? "Select country first" : "Any"}
              options={fromPortOptions}
              disabled={!filters.fromCountry || fromPortsLoading}
              loading={fromPortsLoading}
            />
            <SearchableSelectField
              label="To"
              value={filters.toPort}
              onChange={(v) => set("toPort", v)}
              placeholder={!filters.toCountry ? "Select country first" : "Any"}
              options={toPortOptions}
              disabled={!filters.toCountry || toPortsLoading}
              loading={toPortsLoading}
            />
          </div>
        </Section>

        {showCity && (
          <Section
            key={`city-${initialFiltersVersion}`}
            title="City"
            defaultOpen={isSectionActive(["fromCity", "toCity"])}
          >
            <div className="grid grid-cols-2 gap-3">
              <SearchableSelectField
                label="From"
                value={filters.fromCity}
                onChange={(v) => set("fromCity", v)}
                placeholder={!filters.fromCountry ? "Select country first" : "Any"}
                options={fromCityOptions}
                disabled={!filters.fromCountry || fromCitiesLoading}
                loading={fromCitiesLoading}
              />
              <SearchableSelectField
                label="To"
                value={filters.toCity}
                onChange={(v) => set("toCity", v)}
                placeholder={!filters.toCountry ? "Select country first" : "Any"}
                options={toCityOptions}
                disabled={!filters.toCountry || toCitiesLoading}
                loading={toCitiesLoading}
              />
            </div>
          </Section>
        )}

        <Section
          key={`eta-${initialFiltersVersion}`}
          title="ETA"
          defaultOpen={isSectionActive(["eta"])}
        >
          <SelectField
            value={filters.eta} onChange={(v) => set("eta", v)}
            placeholder="Any" options={etaOptions}
          />
        </Section>

        <Section
          key={`vehicleStatus-${initialFiltersVersion}`}
          title="Vehicle Status"
          defaultOpen={isSectionActive(["vehicleStatuses"])}
        >
          <CheckboxGroup
            items={mkItems(vehicleStatuses, counts.vehicleStatuses)}
            selected={filters.vehicleStatuses}
            onToggle={(v) => toggleMulti("vehicleStatuses", v)}
            cols={2} loading={vsLoading}
          />
        </Section>

        <Section
          key={`mileage-${initialFiltersVersion}`}
          title="Mileage"
          defaultOpen={isSectionActive(["mileageFrom", "mileageTo"])}
        >
          <SelectRangeRow
            fromValue={filters.mileageFrom} onFromChange={(v) => set("mileageFrom", v)} fromOptions={mileageOptions}
            toValue={filters.mileageTo} onToChange={(v) => set("mileageTo", v)} toOptions={mileageOptions}
          />
        </Section>

        <Section
          key={`gearbox-${initialFiltersVersion}`}
          title="Gearbox"
          defaultOpen={isSectionActive(["gearboxes"])}
        >
          <CheckboxGroup
            items={mkItems(gearboxes, counts.gearboxes)}
            selected={filters.gearboxes}
            onToggle={(v) => toggleMulti("gearboxes", v)}
            cols={2} loading={gbLoading}
          />
        </Section>

        <Section
          key={`engineSize-${initialFiltersVersion}`}
          title="Engine Size"
          defaultOpen={isSectionActive(["engineSizeFrom", "engineSizeTo"])}
        >
          <SelectRangeRow
            fromValue={filters.engineSizeFrom} onFromChange={(v) => set("engineSizeFrom", v)} fromOptions={engineOptions}
            toValue={filters.engineSizeTo} onToChange={(v) => set("engineSizeTo", v)} toOptions={engineOptions}
            placeholder="Any"
          />
        </Section>

        <Section
          key={`bodyType-${initialFiltersVersion}`}
          title="Body Type"
          defaultOpen={isSectionActive(["bodyTypes"])}
        >
          <CheckboxGroup
            items={(bodyTypes ?? []).map((b: BodyType) => ({ value: b.name, label: withCount(b.name, counts.bodyTypes, b.name) }))}
            selected={filters.bodyTypes}
            onToggle={(v) => toggleMulti("bodyTypes", v)}
            cols={2} loading={btLoading}
          />
        </Section>

        <Section
          key={`colour-${initialFiltersVersion}`}
          title="Colour"
          defaultOpen={isSectionActive(["colours"])}
        >
          <ColourCheckboxGroup
            colours={colours ?? []}
            selected={filters.colours}
            onToggle={(v) => toggleMulti("colours", v)}
            countMap={counts.colours}
            loading={colLoading}
          />
        </Section>

        <Section
          key={`doors-${initialFiltersVersion}`}
          title="Doors"
          defaultOpen={isSectionActive(["doors"])}
        >
          <CheckboxGroup
            items={mkItems(doors, counts.doors)}
            selected={filters.doors}
            onToggle={(v) => toggleMulti("doors", v)}
            cols={3} loading={doLoading}
          />
        </Section>

        <Section
          key={`seats-${initialFiltersVersion}`}
          title="Seats"
          defaultOpen={isSectionActive(["seats"])}
        >
          <CheckboxGroup
            items={mkItems(seats, counts.seats)}
            selected={filters.seats}
            onToggle={(v) => toggleMulti("seats", v)}
            cols={3} loading={seLoading}
          />
        </Section>

        <Section
          key={`fuelType-${initialFiltersVersion}`}
          title="Fuel Type"
          defaultOpen={isSectionActive(["fuelTypes"])}
        >
          <CheckboxGroup
            items={mkItems(fuelTypes, counts.fuelTypes)}
            selected={filters.fuelTypes}
            onToggle={(v) => toggleMulti("fuelTypes", v)}
            cols={2} loading={ftLoading}
          />
        </Section>

        <Section
          key={`acceleration-${initialFiltersVersion}`}
          title="Acceleration (0–62mph)"
          defaultOpen={isSectionActive(["accelerations"])}
        >
          <CheckboxGroup
            items={mkItems(accelerations, counts.accelerations)}
            selected={filters.accelerations}
            onToggle={(v) => toggleMulti("accelerations", v)}
            cols={2} loading={acLoading}
          />
        </Section>

        <Section
          key={`driveType-${initialFiltersVersion}`}
          title="Drive Type"
          defaultOpen={isSectionActive(["driveTypes"])}
        >
          <CheckboxGroup
            items={mkItems(driveTypes, counts.driveTypes)}
            selected={filters.driveTypes}
            onToggle={(v) => toggleMulti("driveTypes", v)}
            cols={2} loading={dtLoading}
          />
        </Section>

        <Section
          key={`bootSpace-${initialFiltersVersion}`}
          title="Boot Space"
          defaultOpen={isSectionActive(["bootSpaces"])}
        >
          <CheckboxGroup
            items={mkItems(bootSpaces, counts.bootSpaces)}
            selected={filters.bootSpaces}
            onToggle={(v) => toggleMulti("bootSpaces", v)}
            cols={2} loading={bsLoading}
          />
        </Section>

        <Section
          key={`sellerType-${initialFiltersVersion}`}
          title="Seller Type"
          defaultOpen={isSectionActive(["sellerTypes"])}
        >
          <CheckboxGroup
            items={mkItems(sellerTypes, counts.sellerTypes)}
            selected={filters.sellerTypes}
            onToggle={(v) => toggleMulti("sellerTypes", v)}
            cols={2} loading={stLoading}
          />
        </Section>

        <Section
          key={`postedDate-${initialFiltersVersion}`}
          title="Posted Date"
          defaultOpen={isSectionActive(["fromPostingDate", "toPostingDate"])}
        >
          <DateRangeRow
            fromValue={filters.fromPostingDate} onFromChange={(v) => set("fromPostingDate", v)}
            toValue={filters.toPostingDate} onToChange={(v) => set("toPostingDate", v)}
          />
        </Section>

      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center gap-3 border-t border-gray-100 bg-gray-50 px-5 py-4">
        <Button
          variant="outline" size="sm" onClick={reset}
          className="flex h-11 items-center gap-1.5 rounded-xl border-gray-200 px-4 text-sm text-gray-500 hover:border-[#FC7844] hover:text-[#FC7844]"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Reset</span>
        </Button>
        <Button
          size="sm" onClick={applyFilters}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FC7844] px-4 text-sm font-medium text-white hover:bg-[#e86a35]"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Apply</span>
          {activeCount > 0 && (
            <span className="rounded bg-white/20 px-1 text-[10px] text-white">{activeCount}</span>
          )}
        </Button>
      </div>
    </div>
  )
}