import { useEffect, useMemo, useRef, useState } from "react"
import { useCities } from "@/api/frappe-rest-api"

// A searchable list of cities (of one country when `country` is given). The list is fetched once (and cached), and only the first matches are drawn,
// so it stays quick however many cities there are. A city can only be chosen from the list, never typed freely.
const MAX_SHOWN = 50

export default function CitySelect({
  value,
  onChange,
  inputClassName,
  placeholder = "Select To City",
  country,
  disabled = false,
  ariaLabel = "To City",
}: {
  value: string
  onChange: (city: string) => void
  inputClassName: string
  placeholder?: string
  /** Only this country's cities are offered. */
  country?: string
  /** Read-only: nothing can be typed or chosen (used until a country is selected). */
  disabled?: boolean
  ariaLabel?: string
}) {
  const cities = useCities(country || undefined, !disabled)
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState("")
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", away)
    return () => document.removeEventListener("mousedown", away)
  }, [])

  // names are lowercased once, not on every key press
  const indexed = useMemo(() => (cities.data ?? []).map((c) => ({ ...c, key: c.name.toLowerCase() })), [cities.data])

  const { shown, total } = useMemo(() => {
    const q = term.trim().toLowerCase()
    const hits = q ? indexed.filter((c) => c.key.includes(q)) : indexed
    // cities that start with what was typed come first
    if (q) hits.sort((a, b) => Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)) || a.key.localeCompare(b.key))
    return { shown: hits.slice(0, MAX_SHOWN), total: hits.length }
  }, [indexed, term])

  return (
    <div className="relative" ref={box}>
      <input
        type="text"
        value={open && !disabled ? term : value}
        disabled={disabled}
        onChange={(e) => {
          setTerm(e.target.value)
          setOpen(true)
        }}
        onFocus={() => {
          setTerm("")
          setOpen(true)
        }}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder={cities.isLoading ? "Loading cities…" : placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
        className={inputClassName}
      />
      {value && !open && !disabled && (
        <button
          type="button"
          aria-label={`Clear ${ariaLabel}`}
          onClick={() => onChange("")}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-[18px] leading-none text-gray-400 hover:text-gray-700"
        >
          ×
        </button>
      )}
      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {cities.isError ? (
            <div className="px-3 py-2 text-center text-[13px] text-red-600">We couldn't load the cities. Please try again.</div>
          ) : shown.length === 0 ? (
            <div className="px-3 py-2 text-center text-[13px] text-gray-500">{cities.isLoading ? "Loading cities…" : "No cities found"}</div>
          ) : (
            <>
              {shown.map((c) => (
                <div
                  key={c.name}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    onChange(c.name)
                    setOpen(false)
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-[13px] transition-colors ${
                    value === c.name ? "bg-orange-50 font-semibold text-orange-700" : "text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <span className="truncate">{c.name}</span>
                  {c.country && <span className="shrink-0 text-[11px] text-gray-400">{c.country}</span>}
                </div>
              ))}
              {total > MAX_SHOWN && <div className="px-3 py-2 text-center text-[12px] text-gray-400">Showing {MAX_SHOWN} of {total} — type to narrow the list</div>}
            </>
          )}
        </div>
      )}
    </div>
  )
}
