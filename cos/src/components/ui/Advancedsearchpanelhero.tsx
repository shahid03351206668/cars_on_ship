// components/ui/Advancedsearchpanelhero.tsx
import { useState, useCallback, useMemo } from "react"
import { ChevronDown, ChevronUp, RotateCcw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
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
} from "@/hooks/useVehicles"
import type { BodyType, Colour } from "@/api/vehicles"
import { useAllAds } from "@/hooks/useAllAds"
import {
  computeFilterCounts,
  withExactCount,
  withUpperBucketCount,
  withCount,
} from "@/utils/filterCounts"
import { SearchableSelectField } from "@/components/ui/Searchableselectfield"

// ─── Base URL from env ────────────────────────────────────────────────────────

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ""

// ─── Filter State ─────────────────────────────────────────────────────────────

export interface HeroAdvancedFilters {
  yearFrom: string
  yearTo: string
  fromCountry: string
  toCountry: string
  priceFrom: string
  priceTo: string
  mileageFrom: string
  mileageTo: string
  eta: string
  fromPort: string
  toPort: string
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
}

const EMPTY_FILTERS: HeroAdvancedFilters = {
  yearFrom: "", yearTo: "",
  priceFrom: "", priceTo: "",
  fromCountry: "", toCountry: "",
  mileageFrom: "", mileageTo: "",
  eta: "", fromPort: "", toPort: "",
  fromPostingDate: "", toPostingDate: "",
  vehicleStatuses: [], gearboxes: [],
  bodyTypes: [], colours: [], doors: [], seats: [],
  fuelTypes: [], accelerations: [], driveTypes: [],
  bootSpaces: [], sellerTypes: [],
  engineSizeFrom: "", engineSizeTo: "",
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function splitLabelCount(full: string): { label: string; count: string | null } {
  const match = full.match(/^(.*?)\s*\((\d[\d,]*)\)$/)
  if (!match) return { label: full, count: null }
  return { label: match[1].trim(), count: `(${match[2]})` }
}

/**
 * Resolves an ERPNext attach-field path to a full URL.
 * - Already absolute (http/https) → returned as-is
 * - Relative path like /files/Muscle Car.png → prepended with VITE_API_BASE_URL
 */
function resolveAttachUrl(path: string | undefined | null): string | undefined {
  if (!path) return undefined
  if (path.startsWith("http://") || path.startsWith("https://")) return path
  return `${API_BASE_URL}${path}`
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHeader({
  title, open, onToggle,
}: {
  title: string; open: boolean; onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex items-center justify-between w-full text-[15px] font-bold text-gray-900 select-none"
    >
      <span>{title}</span>
      {open
        ? <ChevronUp className="w-4 h-4 text-gray-700 shrink-0 ml-2" />
        : <ChevronDown className="w-4 h-4 text-gray-700 shrink-0 ml-2" />}
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border border-gray-200 rounded-lg bg-white px-4 py-3.5">
      <SectionHeader title={title} open={open} onToggle={() => setOpen(!open)} />
      {open && <div>{children}</div>}
    </div>
  )
}

function CheckboxItem({
  label, checked, onToggle, swatchColor,
}: {
  value: string
  label: string
  checked: boolean
  onToggle: () => void
  swatchColor?: string
}) {
  const { label: name, count } = splitLabelCount(label)
  return (
    <label className="flex items-start gap-2 cursor-pointer py-1.5 group">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="mt-0.5 accent-[#FC7844] w-3.5 h-3.5 shrink-0 cursor-pointer"
      />
      {swatchColor !== undefined && (
        <span
          className="w-5 h-5 rounded-full shrink-0 border border-black mt-0.5"
          style={{ backgroundColor: swatchColor || "#ccc" }}
        />
      )}
      <span className="flex flex-col leading-tight min-w-0">
        <span className={`text-[13px] ${checked ? "font-semibold text-[#FC7844]" : "text-gray-700 group-hover:text-gray-900"}`}>
          {name}
        </span>
        {count && (
          <span className="text-[11px] text-black mt-0.5">{count}</span>
        )}
      </span>
    </label>
  )
}

function ShowMoreBtn({
  expanded, onToggle, filterName,
}: {
  expanded: boolean; onToggle: () => void; filterName: string
}) {
  const name = filterName.toLowerCase()
  return (
    <div className="flex justify-center mt-3 pt-2.5 border-t border-gray-100">
      <button
        type="button"
        onClick={onToggle}
        className="group inline-flex items-center gap-1 text-[13px] font-medium text-[#FC7844] hover:text-[#e86a35] transition-colors duration-150 select-none"
      >
        {expanded ? (
          <><span>Less {name}</span><ChevronUp className="w-3.5 h-3.5" /></>
        ) : (
          <><span>More {name}</span><ChevronDown className="w-3.5 h-3.5 group-hover:translate-y-0.5 transition-transform duration-150" /></>
        )}
      </button>
    </div>
  )
}

function CheckboxGroup({
  items, selected, onToggle, cols = 4, loading, filterName = "options",
}: {
  items: { value: string; label: string }[]
  selected: string[]
  onToggle: (v: string) => void
  cols?: 2 | 3 | 4
  loading?: boolean
  filterName?: string
}) {
  const [expanded, setExpanded] = useState(false)

  if (loading) {
    return (
      <div className="grid grid-cols-4 gap-3 mt-4">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-8 bg-gray-100 rounded animate-pulse" />
        ))}
      </div>
    )
  }

  const colClass = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" }[cols]
  const oneRowCount = cols
  const needsToggle = items.length > oneRowCount
  const visibleItems = expanded || !needsToggle
    ? items
    : items.filter((item, idx) => idx < oneRowCount || selected.includes(item.value))

  return (
    <div className="mt-4">
      <div className={`grid ${colClass} gap-x-4 gap-y-1`}>
        {visibleItems.map((item) => (
          <CheckboxItem
            key={item.value}
            value={item.value}
            label={item.label}
            checked={selected.includes(item.value)}
            onToggle={() => onToggle(item.value)}
          />
        ))}
      </div>
      {needsToggle && (
        <ShowMoreBtn expanded={expanded} onToggle={() => setExpanded((v) => !v)} filterName={filterName} />
      )}
    </div>
  )
}

function ColourCheckboxGroup({
  colours, selected, onToggle, countMap, loading, filterName = "colours",
}: {
  colours: Colour[]
  selected: string[]
  onToggle: (v: string) => void
  countMap: Record<string, number>
  loading?: boolean
  filterName?: string
}) {
  const [expanded, setExpanded] = useState(false)

  if (loading) {
    return (
      <div className="grid grid-cols-4 gap-3 mt-4">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-8 bg-gray-100 rounded animate-pulse" />
        ))}
      </div>
    )
  }

  const oneRowCount = 4
  const needsToggle = colours.length > oneRowCount
  const visibleColours = expanded || !needsToggle
    ? colours
    : colours.filter((c, idx) => idx < oneRowCount || selected.includes(c.name))

  return (
    <div className="mt-4">
      <div className="grid grid-cols-4 gap-x-4 gap-y-1">
        {visibleColours.map((c) => {
          const n = countMap[c.name]
          const label = n ? `${c.name} (${n.toLocaleString()})` : c.name
          return (
            <CheckboxItem
              key={c.name}
              value={c.name}
              label={label}
              checked={selected.includes(c.name)}
              onToggle={() => onToggle(c.name)}
              swatchColor={c.color_code || "#cccccc"}
            />
          )
        })}
      </div>
      {needsToggle && (
        <ShowMoreBtn expanded={expanded} onToggle={() => setExpanded((v) => !v)} filterName={filterName} />
      )}
    </div>
  )
}

// ─── Body Type Card Item ──────────────────────────────────────────────────────
function BodyTypeCheckboxItem({
  label,
  checked,
  onToggle,
  iconUrl,
}: {
  value: string
  label: string
  checked: boolean
  onToggle: () => void
  iconUrl?: string
}) {
  const { label: name, count } = splitLabelCount(label)
  const [imgError, setImgError] = useState(false)

  return (
    <label
      className={`
        flex items-center gap-3 cursor-pointer select-none
        rounded-lg border px-3 py-2.5 transition-all duration-150
        ${checked
          ? "border-[#FC7844] bg-[#FFF5F0]"
          : "border-gray-200 bg-white hover:border-gray-300"
        }
      `}
    >
      {/* Icon */}
      <div className="w-11 h-8 flex items-center justify-center shrink-0">
        {iconUrl && !imgError ? (
          <img
            src={iconUrl}
            alt={name}
            className="max-w-full max-h-full object-contain"
            style={{ filter: checked ? "none" : "grayscale(30%)" }}
            onError={() => setImgError(true)}
          />
        ) : (
          /* Fallback: generic car silhouette */
          <svg
            viewBox="0 0 56 28"
            className="w-9 h-6 text-gray-300"
            fill="currentColor"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="M52 16H50.5L46 8.5C45.1 7 43.5 6 41.7 6H14.3C12.5 6 10.9 7 10 8.5L5.5 16H4C2.9 16 2 16.9 2 18V21C2 22.1 2.9 23 4 23H6.1C6.6 25.3 8.6 27 11 27C13.4 27 15.4 25.3 15.9 23H40.1C40.6 25.3 42.6 27 45 27C47.4 27 49.4 25.3 49.9 23H52C53.1 23 54 22.1 54 21V18C54 16.9 53.1 16 52 16ZM14.3 8H41.7C42.7 8 43.6 8.5 44.2 9.4L48.2 16H7.8L11.8 9.4C12.4 8.5 13.3 8 14.3 8ZM11 25C9.3 25 8 23.7 8 22C8 20.3 9.3 19 11 19C12.7 19 14 20.3 14 22C14 23.7 12.7 25 11 25ZM45 25C43.3 25 42 23.7 42 22C42 20.3 43.3 19 45 19C46.7 19 48 20.3 48 22C48 23.7 46.7 25 45 25Z" />
          </svg>
        )}
      </div>

      {/* Name */}
      <span
        className={`flex-1 min-w-0 truncate text-[13px] leading-tight ${
          checked ? "font-semibold text-[#FC7844]" : "font-normal text-gray-800"
        }`}
        title={name}
      >
        {name}
      </span>

      {/* Count */}
      {count && (
        <span className="text-[12px] text-gray-400 shrink-0">{count}</span>
      )}

      {/* Checkbox */}
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="accent-[#FC7844] w-4 h-4 shrink-0 cursor-pointer"
      />
    </label>
  )
}

// ─── Body Type Checkbox Group (card grid with icons) ──────────────────────────

function BodyTypeCheckboxGroup({
  items,
  selected,
  onToggle,
  loading,
}: {
  items: { value: string; label: string; icon?: string }[]
  selected: string[]
  onToggle: (v: string) => void
  loading?: boolean
}) {
  const [expanded, setExpanded] = useState(false)

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 mt-4">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-[52px] bg-gray-100 rounded-lg animate-pulse" />
        ))}
      </div>
    )
  }

  // Show first 8 rows by default; always keep selected items visible
  const initialCount = 8
  const needsToggle = items.length > initialCount
  const visibleItems = expanded || !needsToggle
    ? items
    : items.filter((item, idx) => idx < initialCount || selected.includes(item.value))

  return (
    <div className="mt-4">
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        {visibleItems.map((item) => (
          <BodyTypeCheckboxItem
            key={item.value}
            value={item.value}
            label={item.label}
            checked={selected.includes(item.value)}
            onToggle={() => onToggle(item.value)}
            iconUrl={resolveAttachUrl(item.icon)}
          />
        ))}
      </div>
      {needsToggle && (
        <ShowMoreBtn
          expanded={expanded}
          onToggle={() => setExpanded((v) => !v)}
          filterName="body types"
        />
      )}
    </div>
  )
}

// ─── SearchableSelectField wrapper with optional label ────────────────────────

function LabeledSearchableSelect({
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
  return (
    <div className="flex-1 min-w-0">
      {label && (
        <p className="mb-1.5 text-[14px] font-normal text-gray-800">{label}</p>
      )}
      <SearchableSelectField
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        options={options}
        disabled={disabled}
        loading={loading}
      />
    </div>
  )
}

function DateField({
  label, value, onChange, placeholder, disabled,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  disabled?: boolean
}) {
  return (
    <div className="flex-1 min-w-0">
      {label && (
        <p className="mb-1.5 text-[14px] font-normal text-gray-800">{label}</p>
      )}
      <div className="relative">
        <input
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          className="w-full bg-white border border-gray-300 text-gray-700 text-sm rounded-md px-3 py-2.5 pr-9 focus:outline-none focus:ring-1 focus:ring-[#FC7844] focus:border-[#FC7844] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
        />
        {value && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onChange("") }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

function RangeRow({
  fromValue, onFromChange, fromOptions, fromPlaceholder, fromLoading,
  toValue, onToChange, toOptions, toPlaceholder, toLoading,
  fromLabel = "From", toLabel = "To",
}: {
  fromValue: string; onFromChange: (v: string) => void
  fromOptions: { value: string; label: string }[]
  fromPlaceholder: string
  fromLoading?: boolean
  toValue: string; onToChange: (v: string) => void
  toOptions: { value: string; label: string }[]
  toPlaceholder: string
  toLoading?: boolean
  fromLabel?: string
  toLabel?: string
}) {
  return (
    <div className="grid grid-cols-2 gap-5 mt-3">
      <LabeledSearchableSelect
        label={fromLabel}
        value={fromValue} onChange={onFromChange}
        placeholder={fromPlaceholder} options={fromOptions}
        loading={fromLoading}
      />
      <LabeledSearchableSelect
        label={toLabel}
        value={toValue} onChange={onToChange}
        placeholder={toPlaceholder} options={toOptions}
        loading={toLoading}
      />
    </div>
  )
}

function DateRangeRow({
  fromValue, onFromChange, fromPlaceholder,
  toValue, onToChange, toPlaceholder,
  fromLabel = "From", toLabel = "To",
}: {
  fromValue: string; onFromChange: (v: string) => void; fromPlaceholder: string
  toValue: string; onToChange: (v: string) => void; toPlaceholder: string
  fromLabel?: string; toLabel?: string
}) {
  return (
    <div className="grid grid-cols-2 gap-5 mt-3">
      <DateField label={fromLabel} value={fromValue} onChange={onFromChange} placeholder={fromPlaceholder} />
      <DateField label={toLabel} value={toValue} onChange={onToChange} placeholder={toPlaceholder} />
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface Props {
  onSearch: (filters: HeroAdvancedFilters) => void
  onClose: () => void
  onReset?: () => void
  initialFilters?: Partial<HeroAdvancedFilters>
  maxHeight?: string
}

export default function AdvancedSearchPanelHero({
  onSearch, onClose, onReset, initialFilters, maxHeight = "70vh",
}: Props) {
  const [filters, setFilters] = useState<HeroAdvancedFilters>({
    ...EMPTY_FILTERS,
    ...initialFilters,
  })

  const { data: years } = useYears()
  const { data: ports,           isLoading: portsLoading } = usePorts()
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

  const counts = useMemo(
    () => computeFilterCounts(allAds, filters),
    [allAds, filters]
  )

  const set = useCallback(
    <K extends keyof HeroAdvancedFilters>(key: K, val: HeroAdvancedFilters[K]) =>
      setFilters((f) => ({ ...f, [key]: val })),
    []
  )

  const toggleMulti = useCallback(
    (key: keyof HeroAdvancedFilters, val: string) =>
      setFilters((f) => {
        const arr = f[key] as string[]
        return { ...f, [key]: arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val] }
      }),
    []
  )

  const reset = () => { setFilters(EMPTY_FILTERS); onReset?.() }

  // ── Option lists ─────────────────────────────────────────────────────────

  const yearOptions = (years ?? []).map((y) => ({
    value: String(y.year),
    label: withExactCount(String(y.year), counts.years, String(y.year)),
  }))

  const fromPortOptions = (ports ?? []).map((p) => ({
    value: p.name,
    label: withExactCount(p.name, counts.fromPorts, p.name),
  }))
  const toPortOptions = (ports ?? []).map((p) => ({
    value: p.name,
    label: withExactCount(p.name, counts.toPorts, p.name),


  }))


  const fromCountryOptions = (countries ?? []).map((c) => ({
    value: c.name,
    label: c.name,
  }))
  const toCountryOptions = fromCountryOptions

  const priceOptions = [500, 1000, 2000, 3000, 5000, 8000, 10000, 15000, 20000, 30000, 50000].map(
    (p) => ({
      value: String(p),
      label: withUpperBucketCount(`$${p.toLocaleString()}`, counts.prices, String(p)),
    })
  )

  const mileageOptions = [
    { value: "10000",  label: "10,000 km" },
    { value: "30000",  label: "30,000 km" },
    { value: "50000",  label: "50,000 km" },
    { value: "80000",  label: "80,000 km" },
    { value: "100000", label: "100,000 km" },
    { value: "150000", label: "150,000 km" },
    { value: "200000", label: "200,000 km" },
  ].map((m) => ({
    value: m.value,
    label: withUpperBucketCount(m.label, counts.mileages, m.value),
  }))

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
  ].map((e) => ({
    value: e.value,
    label: withUpperBucketCount(e.label, counts.engineSizes, e.value),
  }))

  const etaOptions = [
    { value: "7",  label: "Coming in 7 days" },
    { value: "14", label: "Coming in 14 days" },
    { value: "30", label: "Coming in 30 days" },
    { value: "60", label: "Coming in 60 days" },
  ].map((e) => ({
    value: e.value,
    label: withExactCount(e.label, counts.etaOptions, e.value),
  }))

  const mkItems = (src: { name: string }[] | undefined, cm: Record<string, number>) =>
    (src ?? []).map((x) => ({ value: x.name, label: withCount(x.name, cm, x.name) }))

  const vsItems = mkItems(vehicleStatuses, counts.vehicleStatuses)
  const gbItems = mkItems(gearboxes,       counts.gearboxes)

  // ── Body types: include the icon field from the API response ──────────────
  const btItems = (bodyTypes ?? []).map((b: BodyType) => ({
    value: b.name,
    label: withCount(b.name, counts.bodyTypes, b.name),
    icon: b.icon ?? undefined, // e.g. "/files/Muscle Car.png"
  }))

  const doItems = mkItems(doors,        counts.doors)
  const seItems = mkItems(seats,        counts.seats)
  const ftItems = mkItems(fuelTypes,    counts.fuelTypes)
  const acItems = mkItems(accelerations,counts.accelerations)
  const dtItems = mkItems(driveTypes,   counts.driveTypes)
  const bsItems = mkItems(bootSpaces,   counts.bootSpaces)
  const stItems = mkItems(sellerTypes,  counts.sellerTypes)

  const activeCount = Object.entries(filters).reduce((acc, [, v]) => {
    if (Array.isArray(v)) return acc + v.length
    return acc + (v ? 1 : 0)
  }, 0)

  return (
    <div className="flex flex-col bg-white border border-gray-100 shadow-2xl overflow-hidden">
      <div
        className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-3"
        style={{ maxHeight }}
      >
        {/* Year */}
        <Section title="Year">
          <RangeRow
            fromValue={filters.yearFrom} onFromChange={(v) => set("yearFrom", v)}
            fromOptions={yearOptions}    fromPlaceholder="From"
            toValue={filters.yearTo}    onToChange={(v) => set("yearTo", v)}
            toOptions={yearOptions}     toPlaceholder="To"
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
          <div className="grid grid-cols-2 gap-5 mt-3">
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
            cols={4} loading={vsLoading} filterName="vehicle statuses"
          />
        </Section>

        {/* Price Range */}
        <Section title="Price Range">
          <RangeRow
            fromValue={filters.priceFrom} onFromChange={(v) => set("priceFrom", v)}
            fromOptions={priceOptions}    fromPlaceholder="Min Price"
            toValue={filters.priceTo}     onToChange={(v) => set("priceTo", v)}
            toOptions={priceOptions}      toPlaceholder="Max Price"
          />
        </Section>

        {/* Gearbox */}
        <Section title="Gearbox">
          <CheckboxGroup
            items={gbItems} selected={filters.gearboxes}
            onToggle={(v) => toggleMulti("gearboxes", v)}
            cols={4} loading={gbLoading} filterName="gearbox options"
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

        {/* Body Type — card grid with icons */}
        <Section title="Body Type">
          <BodyTypeCheckboxGroup
            items={btItems}
            selected={filters.bodyTypes}
            onToggle={(v) => toggleMulti("bodyTypes", v)}
            loading={btLoading}
          />
        </Section>

        {/* Port */}
        <Section title="Port">
          <div className="grid grid-cols-2 gap-5 mt-3">
            <LabeledSearchableSelect
              label="From Port"
              value={filters.fromPort}
              onChange={(v) => set("fromPort", v)}
              placeholder="Departure Port"
              options={fromPortOptions}
              disabled={portsLoading}
              loading={portsLoading}
            />
            <LabeledSearchableSelect
              label="To Port"
              value={filters.toPort}
              onChange={(v) => set("toPort", v)}
              placeholder="Destination Port"
              options={toPortOptions}
              disabled={portsLoading}
              loading={portsLoading}
            />
          </div>
        </Section>
        {/* Country */}
        <Section title="Country">
          <div className="grid grid-cols-2 gap-5 mt-3">
            <LabeledSearchableSelect
              label="From Country"
              value={filters.fromCountry}
              onChange={(v) => set("fromCountry", v)}
              placeholder="Origin Country"
              options={fromCountryOptions}
              disabled={ctLoading}
              loading={ctLoading}
            />
            <LabeledSearchableSelect
              label="To Country"
              value={filters.toCountry}
              onChange={(v) => set("toCountry", v)}
              placeholder="Destination Country"
              options={toCountryOptions}
              disabled={ctLoading}
              loading={ctLoading}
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
            cols={4} loading={doLoading} filterName="door options"
          />
        </Section>

        {/* Seats */}
        <Section title="Seats">
          <CheckboxGroup
            items={seItems} selected={filters.seats}
            onToggle={(v) => toggleMulti("seats", v)}
            cols={4} loading={seLoading} filterName="seat options"
          />
        </Section>

        {/* Fuel Type */}
        <Section title="Fuel Type">
          <CheckboxGroup
            items={ftItems} selected={filters.fuelTypes}
            onToggle={(v) => toggleMulti("fuelTypes", v)}
            cols={4} loading={ftLoading} filterName="fuel types"
          />
        </Section>

        {/* Acceleration */}
        <Section title="Acceleration (0–62mph)">
          <CheckboxGroup
            items={acItems} selected={filters.accelerations}
            onToggle={(v) => toggleMulti("accelerations", v)}
            cols={4} loading={acLoading} filterName="acceleration ranges"
          />
        </Section>

        {/* Drive Type */}
        <Section title="Drive Type">
          <CheckboxGroup
            items={dtItems} selected={filters.driveTypes}
            onToggle={(v) => toggleMulti("driveTypes", v)}
            cols={4} loading={dtLoading} filterName="drive types"
          />
        </Section>

        {/* Boot Space */}
        <Section title="Boot Space">
          <CheckboxGroup
            items={bsItems} selected={filters.bootSpaces}
            onToggle={(v) => toggleMulti("bootSpaces", v)}
            cols={4} loading={bsLoading} filterName="boot space options"
          />
        </Section>

        {/* Seller Type */}
        <Section title="Seller Type">
          <CheckboxGroup
            items={stItems} selected={filters.sellerTypes}
            onToggle={(v) => toggleMulti("sellerTypes", v)}
            cols={4} loading={stLoading} filterName="seller types"
          />
        </Section>
      </div>

      {/* Footer */}
      <div className="flex items-center gap-2 px-5 py-3.5 border-t border-gray-100 bg-gray-50 shrink-0">
        <Button
          variant="outline" size="sm" onClick={reset}
          className="flex items-center gap-1.5 text-[18px] border-black text-gray-500 hover:text-[#FC7844] hover:border-[#FC7844] px-3 py-2 rounded"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>Reset</span>
        </Button>
        <Button
          variant="outline" size="sm" onClick={onClose}
          className="text-[18px] border-black text-gray-500 hover:text-gray-700 px-3 py-2 rounded"
        >
          Cancel
        </Button>
        <Button
          size="sm" onClick={() => onSearch(filters)}
          className="flex-1 flex items-center justify-center gap-1.5 bg-[#FC7844] hover:bg-[#e86a35] text-white text-[18px] px-3 py-2 rounded"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          Apply
          {activeCount > 0 && (
            <span className="bg-white/20 text-white text-[10px] px-1.5 py-0.5 rounded shrink-0">
              {activeCount}
            </span>
          )}
        </Button>
      </div>
    </div>
  )
}