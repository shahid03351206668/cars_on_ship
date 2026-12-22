import { useEffect, useRef, useState, useCallback } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, X } from "lucide-react"

export interface SearchableSelectOption {
  value: string
  label: string
}

export interface SearchableSelectFieldProps {
  label?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  options: SearchableSelectOption[]
  disabled?: boolean
  loading?: boolean
  separatorAfterIndex?: number
  /**
   * Adds a leading option with this label whose value is "" (no filter), and
   * shows it as the selection whenever nothing else is picked — e.g. "All".
   */
  allLabel?: string
  /**
   * Caps how many rows actually get rendered into the DOM, whether idle
   * or while searching. Large lists (e.g. 3000+ cities) rendering in
   * full make the dropdown laggy to open and scroll — 20 is plenty to
   * browse, and typing narrows it down further. Set higher for small
   * lists if you want, or Infinity to disable the cap entirely.
   */
  maxVisibleOptions?: number
  /** "hero" = home quick-bar field, "figma" = advanced-panel field. Omit for the original look. */
  variant?: "default" | "hero" | "figma" | "panel"
}

export function SearchableSelectField({
  label,
  value,
  onChange,
  placeholder,
  options: baseOptions,
  disabled,
  loading,
  separatorAfterIndex: baseSeparatorAfterIndex,
  allLabel,
  maxVisibleOptions = 20,
  variant = "default",
}: SearchableSelectFieldProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({})

  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const options = allLabel ? [{ value: "", label: allLabel }, ...baseOptions] : baseOptions
  const separatorAfterIndex =
    allLabel && baseSeparatorAfterIndex !== undefined ? baseSeparatorAfterIndex + 1 : baseSeparatorAfterIndex

  const filteredOptions = (() => {
  if (!searchTerm) return options

  const matches = options.filter((opt) =>
    opt.label.toLowerCase().startsWith(searchTerm.trim().toLowerCase())
  )

  // While actively searching, collapse duplicate values (e.g. a priority
  // maker that also appears in the normal list) down to a single entry,
  // keeping the first occurrence — which is the pinned/priority copy,
  // since it comes first in the options array.
  const seen = new Set<string>()
  return matches.filter((opt) => {
    if (seen.has(opt.value)) return false
    seen.add(opt.value)
    return true
  })
})()

  const selectedLabel = options.find((opt) => opt.value === value)?.label || (allLabel && !value ? allLabel : "")

  // Cap what actually gets mapped into <button> elements — filteredOptions
  // can still be the full (or full-matching) list for correctness
  // elsewhere, but the DOM only ever gets maxVisibleOptions rows.
  // Scrolling to the bottom of the list reveals the next batch.
  const [shownCount, setShownCount] = useState(maxVisibleOptions)
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null)
  const [endEl, setEndEl] = useState<HTMLDivElement | null>(null)
  const visibleOptions = filteredOptions.slice(0, shownCount)
  const hiddenCount = filteredOptions.length - visibleOptions.length

  // Start again from the first batch whenever the list is opened or the search changes.
  useEffect(() => {
    setShownCount(maxVisibleOptions)
  }, [isOpen, searchTerm, maxVisibleOptions])

  useEffect(() => {
    if (!listEl || !endEl || hiddenCount <= 0) return
    const io = new IntersectionObserver(
      (entries) => { if (entries[0]?.isIntersecting) setShownCount((n) => n + maxVisibleOptions) },
      { root: listEl, rootMargin: "80px 0px" }
    )
    io.observe(endEl)
    return () => io.disconnect()
  }, [listEl, endEl, hiddenCount, shownCount, maxVisibleOptions])

  // Calculate dropdown position from the trigger button
  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return
    const rect = buttonRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top
    const dropdownHeight = 240 // max-h-60 = 15rem = 240px
    const openUpward = spaceBelow < dropdownHeight && spaceAbove > spaceBelow

    setDropdownStyle({
      position: "fixed",
      left: rect.left,
      width: rect.width,
      zIndex: 99999,
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + 4, top: "auto" }
        : { top: rect.bottom + 4, bottom: "auto" }),
    })
  }, [])

  const handleOpen = () => {
    if (disabled || loading) return
    updatePosition()
    setIsOpen((o) => !o)
  }

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      // Keep open if clicking inside the trigger or the portal dropdown
      if (containerRef.current?.contains(target)) return
      const portalEl = document.getElementById("searchable-select-portal")
      if (portalEl?.contains(target)) return
      setIsOpen(false)
      setSearchTerm("")
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [isOpen])

  // Reposition on scroll / resize
  useEffect(() => {
    if (!isOpen) return
    const handler = () => updatePosition()
    window.addEventListener("scroll", handler, true)
    window.addEventListener("resize", handler)
    return () => {
      window.removeEventListener("scroll", handler, true)
      window.removeEventListener("resize", handler)
    }
  }, [isOpen, updatePosition])

  // Focus search input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 10)
    }
  }, [isOpen])

  const handleSelect = (optValue: string) => {
    onChange(optValue)
    setIsOpen(false)
    setSearchTerm("")
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange("")
    setSearchTerm("")
  }

  // The dropdown rendered into a portal at document.body
  const dropdown = isOpen
    ? createPortal(
        <div
          id="searchable-select-portal"
          style={dropdownStyle}
          className="bg-white border border-gray-200 rounded-md shadow-2xl max-h-60 flex flex-col"
        >
          {/* Search input */}
          <div className="p-2 border-b border-gray-100 shrink-0">
            <input
              ref={inputRef}
              type="text"
              placeholder="Search..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-md outline-none focus:outline-none focus:ring-0 focus:border-gray-400"
            />
          </div>

          {/* Options */}
<div ref={setListEl} className="overflow-y-auto flex-1 min-h-0">
  {loading ? (
    <div className="p-3 text-sm text-center text-gray-500">Loading...</div>
  ) : filteredOptions.length === 0 ? (
    <div className="p-3 text-sm text-center text-gray-500">No results found</div>
  ) : (
    <>
      {visibleOptions.map((opt, index) => (
        <div key={`${opt.value}-${index}`}>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault()
              handleSelect(opt.value)
            }}
            className={`w-full text-left px-3 py-2 text-sm transition-colors outline-none focus:outline-none ${
              value === opt.value
                ? "bg-orange-50 text-[#FC7844] font-medium"
                : "text-gray-700 hover:bg-gray-50"
            }`}
          >
            {(() => {
              // A trailing "(123)" count shows in grey, on the same row.
              const parts = opt.label.match(/^(.*?)\s*(\([\d,]+\))$/)
              return parts ? (
                <>
                  {parts[1]} <span className="text-[#9898A2] font-normal">{parts[2]}</span>
                </>
              ) : (
                opt.label
              )
            })()}
          </button>

          {/* Divider after priority items — only shown while not searching */}
          {!searchTerm &&
            separatorAfterIndex !== undefined &&
            index === separatorAfterIndex - 1 &&
            index < visibleOptions.length - 1 && (
              <div className="my-1.5 mx-2 border-t-2" style={{ borderColor: "#FC7844" }} />
            )}
        </div>
      ))}

      {/* Long lists render a batch at a time: reaching this marker at the bottom loads the next batch. */}
      {hiddenCount > 0 && <div ref={setEndEl} className="h-4" />}
    </>
  )}
</div>
        </div>,
        document.body
      )
    : null

  return (
    <div className="flex-1 min-w-0" ref={containerRef}>
      {label && (
        <p className="mb-1 text-[10px] font-medium text-gray-800 uppercase tracking-wide">
          {label}
        </p>
      )}

      <button
        ref={buttonRef}
        type="button"
        onClick={handleOpen}
        disabled={disabled || loading}
        className={`w-full text-left outline-none focus:outline-none focus-visible:outline-none active:outline-none disabled:cursor-not-allowed transition-all flex items-center justify-between ${
          variant === "panel"
            ? "h-[46px] px-3 text-[14px] rounded-[9px] border border-[#E4E4E4] bg-[#F4F4F4]"
            : variant === "hero"
            ? `h-[46px] px-3 text-[14px] rounded-[9px] border ${disabled ? "bg-[#F4F4F4] border-[#E4E4E4]" : "bg-white border-[#D8D8D8]"}`
            : variant === "figma"
              ? "h-[38px] px-[15px] text-[14px] rounded-[7px] border border-[#999DA5] bg-white"
              : "bg-white border border-black text-gray-900 text-sm rounded-md px-3 py-2"
        }`}
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        <span className={`truncate ${variant !== "default" ? "text-[#2E2E2E]" : selectedLabel ? "text-gray-900" : "text-gray-800"}`}>
          {selectedLabel || placeholder}
        </span>
        <div className="flex items-center gap-1 shrink-0 ml-2">
          {value && !allLabel && (
            <span
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
                handleClear(e as unknown as React.MouseEvent)
              }}
              className="text-gray-800 hover:text-gray-600 transition-colors p-0.5 cursor-pointer"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`transition-transform ${isOpen ? "rotate-180" : ""} ${
              variant !== "default" ? "w-6 h-6 text-black" : "w-3.5 h-3.5 text-gray-800"
            }`}
            strokeWidth={variant !== "default" ? 1.5 : undefined}
          />
        </div>
      </button>

      {dropdown}
    </div>
  )
}