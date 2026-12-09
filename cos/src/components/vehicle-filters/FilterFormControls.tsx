// src/components/vehicle-filters/FilterFormControls.tsx
//
// Presentational building blocks used by VehicleFilterPanel's advanced
// section. Extracted 1:1 from the old AdvancedSearchPanelHero so styling,
// spacing, and interaction behavior are byte-for-byte identical.

import { useState } from "react"
import { Check, ChevronDown, ChevronUp, X } from "lucide-react"
import type { Colour } from "@/api/vehicles"
import { SearchableSelectField } from "@/components/ui/Searchableselectfield"
import { splitLabelCount, resolveAttachUrl } from "./filterFormatting"
import { useFilterVariant } from "./filterVariant"

// Shared look for plain inputs in the "figma" variant (price / date fields).
const FIGMA_INPUT =
  "w-full h-[38px] bg-white border border-[#999DA5] text-[#2E2E2E] text-[14px] rounded-[7px] px-[15px] outline-none focus:outline-none focus:ring-0 disabled:opacity-40 disabled:cursor-not-allowed transition-all"

function FigmaCheckbox({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <span className="relative w-5 h-5 shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="peer w-5 h-5 m-0 bg-white border-2 border-[#9898A2] rounded-[2px] appearance-none cursor-pointer"
      />
      <Check
        strokeWidth={3}
        className="absolute inset-0 m-auto w-3.5 h-3.5 text-[#F0652E] opacity-0 peer-checked:opacity-100 pointer-events-none"
      />
    </span>
  )
}

// ─── Section ──────────────────────────────────────────────────────────────────

function SectionHeader({
  title, open, onToggle,
}: {
  title: string; open: boolean; onToggle: () => void
}) {
  const figma = useFilterVariant() === "figma"
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex items-center justify-between w-full select-none ${
        figma ? "text-[18px] font-medium text-[#212123]" : "text-[15px] font-bold text-gray-900"
      }`}
    >
      <span>{title}</span>
      {figma
        ? (open
            ? <ChevronUp strokeWidth={1.5} className="w-6 h-6 text-black shrink-0 ml-2 mr-1" />
            : <ChevronDown strokeWidth={1.5} className="w-6 h-6 text-black shrink-0 ml-2 mr-1" />)
        : (open
            ? <ChevronUp className="w-4 h-4 text-gray-700 shrink-0 ml-2" />
            : <ChevronDown className="w-4 h-4 text-gray-700 shrink-0 ml-2" />)}
    </button>
  )
}

export function Section({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const figma = useFilterVariant() === "figma"
  return (
    <div className={figma
      ? "border border-[#D8D8D8] rounded-[8px] bg-white p-[11px]"
      : "border border-gray-200 rounded-lg bg-white px-4 py-3.5"}
    >
      <SectionHeader title={title} open={open} onToggle={() => setOpen(!open)} />
      {open && <div>{children}</div>}
    </div>
  )
}

// Options always list in ascending order (numbers by value: 7 before 14).
const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" })

// ─── Checkbox primitives ────────────────────────────────────────────────────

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
  const figma = useFilterVariant() === "figma"
  if (figma) {
    return (
      <label className="flex items-start gap-[15px] cursor-pointer">
        <FigmaCheckbox checked={checked} onToggle={onToggle} />
        {swatchColor !== undefined && (
          <span
            className="w-8 h-8 -mt-1.5 rounded-full shrink-0 border border-black/20"
            style={{ backgroundColor: swatchColor || "#ccc" }}
          />
        )}
        <span className="min-w-0 text-[14px] leading-tight text-[#212123]">
          {name}
          {count && <span className="ml-1.5 text-[#9898A2]">{count}</span>}
        </span>
      </label>
    )
  }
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
      <span className="min-w-0 leading-tight">
        <span className={`text-[13px] ${checked ? "font-semibold text-[#FC7844]" : "text-gray-700 group-hover:text-gray-900"}`}>
          {name}
        </span>
        {count && <span className="ml-1.5 text-[12px] text-[#9898A2]">{count}</span>}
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
  const figma = useFilterVariant() === "figma"
  return (
    <div className="flex justify-center mt-3 pt-2.5 border-t border-gray-100">
      <button
        type="button"
        onClick={onToggle}
        className={`group inline-flex items-center gap-1 text-[13px] font-medium transition-colors duration-150 select-none ${
          figma ? "text-[#F0652E] hover:text-[#d9561f]" : "text-[#FC7844] hover:text-[#e86a35]"
        }`}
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

export function CheckboxGroup({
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
  const figma = useFilterVariant() === "figma"
  // Defensive fallback: if a caller ever passes `selected` as undefined
  // (e.g. from a merge bug upstream), fall back to an empty array instead
  // of crashing on `.includes()` below.
  const safeSelected = selected ?? []

  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-8 bg-gray-100 rounded animate-pulse" />
        ))}
      </div>
    )
  }

  const sortedItems = [...items].sort(byLabel)

  // Mobile always shows at most 2 columns, however many columns are
  // requested for larger screens — a 3 or 4-col grid squeezes each item's
  // checkbox + label + count into too little width on a phone, causing
  // overlap/wrapping. From `sm` (640px) up, the requested column count
  // applies as before.
  const colClass = {
    2: "grid-cols-2",
    3: "grid-cols-2 sm:grid-cols-3",
    4: "grid-cols-2 sm:grid-cols-4",
  }[cols]
  const oneRowCount = cols
  const needsToggle = sortedItems.length > oneRowCount
  const visibleItems = expanded || !needsToggle
    ? sortedItems
    : sortedItems.filter((item, idx) => idx < oneRowCount || safeSelected.includes(item.value))

  return (
    <div className={figma ? "mt-6" : "mt-4"}>
      <div className={`grid ${colClass} ${figma ? "gap-x-4 gap-y-5 sm:pl-[30px]" : "gap-x-4 gap-y-1"}`}>
        {visibleItems.map((item) => (
          <CheckboxItem
            key={item.value}
            value={item.value}
            label={item.label}
            checked={safeSelected.includes(item.value)}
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

export function ColourCheckboxGroup({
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
  const figma = useFilterVariant() === "figma"
  // Defensive fallback — see CheckboxGroup above for why this matters.
  const safeSelected = selected ?? []

  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-8 bg-gray-100 rounded animate-pulse" />
        ))}
      </div>
    )
  }

  const oneRowCount = 4
  const sortedColours = [...colours].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }))
  const needsToggle = sortedColours.length > oneRowCount
  const visibleColours = expanded || !needsToggle
    ? sortedColours
    : sortedColours.filter((c, idx) => idx < oneRowCount || safeSelected.includes(c.name))

  return (
    <div className={figma ? "mt-6" : "mt-4"}>
      {/* 2 columns on mobile (was a fixed 4 — swatch + checkbox + label
          overlapped/wrapped badly on phone widths), 4 from sm up. */}
      <div className={`grid grid-cols-2 sm:grid-cols-4 ${figma ? "gap-x-4 gap-y-5 sm:pl-[30px]" : "gap-x-4 gap-y-1"}`}>
        {visibleColours.map((c) => {
          const n = countMap[c.name]
          const label = n ? `${c.name} (${n.toLocaleString()})` : c.name
          return (
            <CheckboxItem
              key={c.name}
              value={c.name}
              label={label}
              checked={safeSelected.includes(c.name)}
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

// ─── Body Type card grid ───────────────────────────────────────────────────

function BodyTypeCheckboxItem({
  label, checked, onToggle, iconUrl,
}: {
  value: string
  label: string
  checked: boolean
  onToggle: () => void
  iconUrl?: string
}) {
  const { label: name, count } = splitLabelCount(label)
  const [imgError, setImgError] = useState(false)
  const figma = useFilterVariant() === "figma"

  return (
    <label
      className={`
        flex items-center cursor-pointer select-none transition-all duration-150
        ${figma
          ? `gap-4 h-[72px] rounded-[8px] border px-4 bg-white ${checked ? "border-[#F0652E]" : "border-[#999DA5]"}`
          : `gap-3 rounded-lg border px-3 py-2.5 ${checked
              ? "border-[#FC7844] bg-[#FFF5F0]"
              : "border-gray-200 bg-white hover:border-gray-300"}`
        }
      `}
    >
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

      <span
        className={`flex-1 min-w-0 truncate leading-tight ${
          figma
            ? "text-[16px] text-[#212123]"
            : `text-[13px] ${checked ? "font-semibold text-[#FC7844]" : "font-normal text-gray-800"}`
        }`}
        title={name}
      >
        {name}
      </span>

      {count && (
        <span className={`shrink-0 ${figma ? "text-[16px] text-[#9898A2]" : "text-[12px] text-gray-400"}`}>{count}</span>
      )}

      {figma ? (
        <FigmaCheckbox checked={checked} onToggle={onToggle} />
      ) : (
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="accent-[#FC7844] w-4 h-4 shrink-0 cursor-pointer"
        />
      )}
    </label>
  )
}

export function BodyTypeCheckboxGroup({
  items, selected, onToggle, loading,
}: {
  items: { value: string; label: string; icon?: string }[]
  selected: string[]
  onToggle: (v: string) => void
  loading?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const figma = useFilterVariant() === "figma"
  // Defensive fallback — see CheckboxGroup above for why this matters.
  const safeSelected = selected ?? []

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 mt-4">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-[52px] bg-gray-100 rounded-lg animate-pulse" />
        ))}
      </div>
    )
  }

  const initialCount = 8
  const needsToggle = items.length > initialCount
  const visibleItems = expanded || !needsToggle
    ? items
    : items.filter((item, idx) => idx < initialCount || safeSelected.includes(item.value))

  return (
    <div className={figma ? "mt-6" : "mt-4"}>
      {/* Single column on mobile — each card packs an icon, label, count,
          and checkbox, which was cramped/overlapping at a fixed 2 columns
          on phone widths. 2 columns from sm up, as before. */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${figma ? "gap-x-6 gap-y-2.5 sm:max-w-[912px]" : "gap-x-4 gap-y-2.5"}`}>
        {visibleItems.map((item) => (
          <BodyTypeCheckboxItem
            key={item.value}
            value={item.value}
            label={item.label}
            checked={safeSelected.includes(item.value)}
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

// ─── Select / date fields ───────────────────────────────────────────────────

const rangeGridClass = (figma: boolean) =>
  figma
    ? "grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-[25px] mt-[7px]"
    : "grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-5 mt-3"

// One shared layout for every select field: two per row, each exactly half the
// width — a lone select keeps that same half width.
export const SELECT_GRID_CLASS = "grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-[25px] mt-[7px]"

export function LabeledSearchableSelect({
  label, value, onChange, placeholder, options, disabled, loading, allLabel,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  options: { value: string; label: string }[]
  disabled?: boolean
  loading?: boolean
  allLabel?: string
}) {
  const figma = useFilterVariant() === "figma"
  return (
    <div className="flex-1 min-w-0">
      {label && (
        <p className={figma
          ? "mb-1 text-[18px] font-normal text-[#212123]"
          : "mb-1.5 text-[14px] font-normal text-gray-800"}
        >
          {label}
        </p>
      )}
      <SearchableSelectField
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        options={[...options].sort(byLabel)}
        disabled={disabled}
        loading={loading}
        allLabel={allLabel}
        variant={figma ? "figma" : "default"}
      />
    </div>
  )
}

// ─── Price input field (plain number input, no select/count) ──────────────
// Price Range used to reuse RangeRow (LabeledSearchableSelect + bucketed
// count options). Client wants free-text min/max instead — no count
// against price. Kept as its own pair of components, styled identically to
// LabeledSearchableSelect's wrapper/label, so Year/Mileage/Engine Size
// (which still use RangeRow) are completely unaffected.
// PRICE: may bring the select/count version back later — do not delete
// LabeledSearchableSelect/RangeRow, just stop using them for Price Range.

export function LabeledPriceInput({
  label, value, onChange, placeholder, disabled,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  disabled?: boolean
}) {
  const figma = useFilterVariant() === "figma"
  return (
    <div className="flex-1 min-w-0">
      {label && (
        <p className={figma
          ? "mb-1 text-[18px] font-normal text-[#212123]"
          : "mb-1.5 text-[14px] font-normal text-gray-800"}
        >
          {label}
        </p>
      )}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={figma
          ? FIGMA_INPUT
          : "w-full bg-white border border-gray-300 text-gray-700 text-sm rounded-md px-3 py-2.5 outline-none focus:outline-none focus:ring-0 focus:border-gray-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all"}
        style={{ WebkitTapHighlightColor: "transparent" }}
      />
    </div>
  )
}

export function PriceInputRangeRow({
  fromValue, onFromChange, fromPlaceholder,
  toValue, onToChange, toPlaceholder,
  fromLabel = "From", toLabel = "To",
}: {
  fromValue: string; onFromChange: (v: string) => void; fromPlaceholder: string
  toValue: string; onToChange: (v: string) => void; toPlaceholder: string
  fromLabel?: string; toLabel?: string
}) {
  const figma = useFilterVariant() === "figma"
  return (
    <div className={rangeGridClass(figma)}>
      <LabeledPriceInput label={fromLabel} value={fromValue} onChange={onFromChange} placeholder={fromPlaceholder} />
      <LabeledPriceInput label={toLabel} value={toValue} onChange={onToChange} placeholder={toPlaceholder} />
    </div>
  )
}

export function DateField({
  label, value, onChange, placeholder, disabled,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  disabled?: boolean
}) {
  const figma = useFilterVariant() === "figma"
  return (
    <div className="flex-1 min-w-0">
      {label && (
        <p className={figma
          ? "mb-1 text-[18px] font-normal text-[#212123]"
          : "mb-1.5 text-[14px] font-normal text-gray-800"}
        >
          {label}
        </p>
      )}
      <div className="relative">
        <input
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          className={figma
            ? `${FIGMA_INPUT} pr-9`
            : "w-full bg-white border border-gray-300 text-gray-700 text-sm rounded-md px-3 py-2.5 pr-9 focus:outline-none focus:ring-1 focus:ring-[#FC7844] focus:border-[#FC7844] disabled:opacity-40 disabled:cursor-not-allowed transition-all"}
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

export function RangeRow({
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
  const figma = useFilterVariant() === "figma"
  return (
    <div className={rangeGridClass(figma)}>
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

export function DateRangeRow({
  fromValue, onFromChange, fromPlaceholder,
  toValue, onToChange, toPlaceholder,
  fromLabel = "From", toLabel = "To",
}: {
  fromValue: string; onFromChange: (v: string) => void; fromPlaceholder: string
  toValue: string; onToChange: (v: string) => void; toPlaceholder: string
  fromLabel?: string; toLabel?: string
}) {
  const figma = useFilterVariant() === "figma"
  return (
    <div className={rangeGridClass(figma)}>
      <DateField label={fromLabel} value={fromValue} onChange={onFromChange} placeholder={fromPlaceholder} />
      <DateField label={toLabel} value={toValue} onChange={onToChange} placeholder={toPlaceholder} />
    </div>
  )
}