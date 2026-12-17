import { useState, useMemo, useEffect } from "react"
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react"

// ─── Types ─────────────────────────────────────────────────────

export interface ColumnDef<T> {
  key: string
  label: string
  sortable?: boolean
  align?: "left" | "right"
  render: (row: T) => React.ReactNode
}


interface ActionColumn<T> {
  key: string
  label: string
  actions: Array<{
    label: string
    onClick: (row: T) => void
    variant?: "primary" | "danger" | "success"
    className?: string
    // Per-row visibility — e.g. hide a "Message" button for rows whose
    // own record has messaging disabled, without hiding the whole column.
    hidden?: (row: T) => boolean
  }>
}


interface DataTableProps<T extends { id: string | number }> {
  columns: ColumnDef<T>[]
  data: T[]
  defaultPageSize?: number
  pageSizeOptions?: number[]
  onRowClick?: (row: T) => void
  emptyMessage?: string
  actions?: ActionColumn<T> | ActionColumn<T>[]
  /** Fill the height of the parent: the rows scroll inside the table under a fixed header, with no pagination - more rows load as you reach the bottom. */
  fillHeight?: boolean
  /** fillHeight mode: how many rows to show to begin with (to come back to a list that was scrolled down). */
  initialVisible?: number
}

// The thin orange scrollbar used across the dashboards.
const BRAND_SCROLLBAR =
  "[scrollbar-width:thin] [scrollbar-color:#FC7844_#E5E7EB] [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:rounded-sm [&::-webkit-scrollbar-track]:bg-[#E5E7EB] [&::-webkit-scrollbar-thumb]:rounded-sm [&::-webkit-scrollbar-thumb]:bg-[#FC7844] [&::-webkit-scrollbar-thumb:hover]:bg-[#e86a35]"

const INFINITE_BATCH = 30

// ─── Component ─────────────────────────────────────────────────

export default function DataTable<T extends { id: string | number }>({
  columns,
  data,
  defaultPageSize = 10,
  pageSizeOptions = [5, 10, 20, 50],
  onRowClick,
  emptyMessage = "No results found.",
  actions,
  fillHeight = false,
  initialVisible,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(defaultPageSize)
  // fillHeight mode: how many rows are shown so far, and the scroller / end-marker used to load more.
  const [visible, setVisible] = useState(Math.max(INFINITE_BATCH, initialVisible ?? 0))
  const [restoreRows, setRestoreRows] = useState(initialVisible)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const [endMarker, setEndMarker] = useState<HTMLDivElement | null>(null)
  const [prevData, setPrevData] = useState(data)
  if (data !== prevData) {
    setPrevData(data)
    setVisible(Math.max(INFINITE_BATCH, restoreRows ?? 0))
    setRestoreRows(undefined)
  }

  // Normalize actions to an array so callers can pass either a single
  // ActionColumn or multiple (e.g. "Action" + "Message Seller")
  const actionColumns: ActionColumn<T>[] = useMemo(() => {
    if (!actions) return []
    return Array.isArray(actions) ? actions : [actions]
  }, [actions])

  const sorted = useMemo(() => {
    if (!sortKey) return data
    return [...data].sort((a, b) => {
      const av = (a as Record<string, unknown>)[sortKey] ?? ""
      const bv = (b as Record<string, unknown>)[sortKey] ?? ""
      if (av === undefined || bv === undefined) return 0
      if (av < bv) return sortDir === "asc" ? -1 : 1
      if (av > bv) return sortDir === "asc" ? 1 : -1
      return 0
    })
  }, [data, sortKey, sortDir])

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize
  const paged = fillHeight ? sorted.slice(0, visible) : sorted.slice(start, start + pageSize)
  const hasMore = fillHeight && visible < sorted.length

  useEffect(() => {
    if (!hasMore || !scroller || !endMarker) return
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) setVisible((n) => n + INFINITE_BATCH) }, { root: scroller, rootMargin: "300px 0px" })
    io.observe(endMarker)
    return () => io.disconnect()
  }, [hasMore, scroller, endMarker, visible])

  // Pagination (and page-size selector) only make sense once there are
  // more records than fit on a single default page
  const showPagination = !fillHeight && sorted.length > 10

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir("asc")
    }
    setPage(1)
    setVisible(INFINITE_BATCH)
  }

  const handlePageSize = (n: number) => {
    setPageSize(n)
    setPage(1)
  }

  // Build page number array with ellipsis
  const pageNums: (number | "…")[] = useMemo(() => {
    const maxBtns = 5
    if (totalPages <= maxBtns + 2) {
      return Array.from({ length: totalPages }, (_, i) => i + 1)
    }
    const half = Math.floor(maxBtns / 2)
    let lo = Math.max(1, safePage - half)
    const hi = Math.min(totalPages, lo + maxBtns - 1)
    if (hi - lo < maxBtns - 1) lo = Math.max(1, hi - maxBtns + 1)
    const nums: (number | "…")[] = []
    if (lo > 1) { nums.push(1); if (lo > 2) nums.push("…") }
    for (let p = lo; p <= hi; p++) nums.push(p)
    if (hi < totalPages) { if (hi < totalPages - 1) nums.push("…"); nums.push(totalPages) }
    return nums
  }, [totalPages, safePage])

  const allColumns = [...columns, ...actionColumns]

  return (
    <div className={`overflow-hidden bg-white border border-gray-100 shadow-sm rounded-xl ${fillHeight ? "flex min-h-0 flex-1 flex-col" : ""}`}>
      {/* Table */}
      <div ref={fillHeight ? setScroller : undefined} className={fillHeight ? `min-h-0 flex-1 overflow-auto ${BRAND_SCROLLBAR}` : "overflow-x-auto"}>
        <table className={`w-full ${fillHeight ? "min-w-[640px]" : ""}`}>
          <thead>
            <tr className="text-md text-white bg-[#212123]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={col.sortable ? () => handleSort(col.key) : undefined}
                  className={[
                    "px-4 py-3 font-semibold whitespace-nowrap select-none",
                    fillHeight ? "sticky top-0 z-10 bg-[#212123]" : "",
                    col.align === "right" ? "text-right" : "text-left",
                    col.sortable ? "cursor-pointer hover:bg-gray-700 transition-colors" : "",
                  ].join(" ")}
                >
                  <span className="inline-flex items-center gap-1">
                    {col.label}
                    {col.sortable && (
                      <span className="flex flex-col gap-[1px] opacity-50">
                        <ChevronUp
                          className={`w-2.5 h-2.5 -mb-[2px] transition-opacity ${sortKey === col.key && sortDir === "asc" ? "opacity-100" : "opacity-40"}`}
                        />
                        <ChevronDown
                          className={`w-2.5 h-2.5 transition-opacity ${sortKey === col.key && sortDir === "desc" ? "opacity-100" : "opacity-40"}`}
                        />
                      </span>
                    )}
                  </span>
                </th>
              ))}
              {actionColumns.map((actionCol) => (
                <th
                  key={actionCol.key}
                  className={`px-4 py-3 font-semibold text-left text-white whitespace-nowrap ${fillHeight ? "sticky top-0 z-10 bg-[#212123]" : ""}`}
                >
                  {actionCol.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 ? (
              <tr>
                <td colSpan={allColumns.length} className="px-4 py-12 text-md text-center text-gray-400">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paged.map((row) => (
                <tr
                  key={row.id}
                  data-ad-name={String(row.id)}
                  onClick={() => onRowClick?.(row)}
                  className={[
                    "border-b border-gray-100 last:border-0 transition-colors text-md",
                    onRowClick ? "cursor-pointer hover:bg-orange-50/40" : "",
                  ].join(" ")}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={["px-4 text-md py-3", col.align === "right" ? "text-right" : ""].join(" ")}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                  {actionColumns.map((actionCol) => (
                    <td key={actionCol.key} className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {actionCol.actions.map((action, idx) => (
                          action.hidden?.(row) ? null :
                          <button
                            key={idx}
                            onClick={(e) => {
                              e.stopPropagation()
                              action.onClick(row)
                            }}
                            className={[
                              "px-3 py-1.5 text-md font-medium rounded-md transition-all whitespace-nowrap",
                              action.className
                                ? action.className
                                : action.variant === "danger"
                                  ? "bg-red-100 text-red-700 hover:bg-red-200"
                                  : action.variant === "success"
                                    ? "bg-green-100 text-green-700 hover:bg-green-200"
                                    : "bg-[#FC7844] text-white hover:bg-[#E66A36]",
                            ].join(" ")}
                          >
                            {action.label}
                          </button>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
        {hasMore && (
          <div ref={setEndMarker} className="flex justify-center py-5">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#FC7844] border-t-transparent" />
          </div>
        )}
      </div>

      {/* Pagination — only shown when there are more than 10 records */}
      {showPagination && (
        <div className="flex shrink-0 items-center justify-between px-4 py-3 border-t border-gray-100 bg-gray-50">
          {/* Info */}
          <p className="text-[11px] text-gray-400">
            {sorted.length === 0
              ? "No results"
              : `Showing ${start + 1}–${Math.min(start + pageSize, sorted.length)} of ${sorted.length}`}
          </p>

          {/* Page buttons */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              className="flex items-center justify-center w-7 h-7 text-gray-500 border border-gray-200 rounded-md disabled:opacity-30 hover:border-[#FC7844] hover:text-[#FC7844] transition-colors disabled:pointer-events-none"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            {pageNums.map((p, i) =>
              p === "…" ? (
                <span key={`ellipsis-${i}`} className="w-7 h-7 flex items-center justify-center text-[11px] text-gray-400">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={[
                    "w-7 h-7 text-[11px] rounded-md border transition-colors",
                    p === safePage
                      ? "bg-[#FC7844] border-[#FC7844] text-white font-medium"
                      : "border-gray-200 text-gray-500 hover:border-[#FC7844] hover:text-[#FC7844]",
                  ].join(" ")}
                >
                  {p}
                </button>
              )
            )}

            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              className="flex items-center justify-center w-7 h-7 text-gray-500 border border-gray-200 rounded-md disabled:opacity-30 hover:border-[#FC7844] hover:text-[#FC7844] transition-colors disabled:pointer-events-none"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Page size */}
          <div className="flex items-center gap-1.5 text-[11px] text-gray-400">
            Rows
            <select
              value={pageSize}
              onChange={(e) => handlePageSize(Number(e.target.value))}
              className="text-[11px] border border-gray-200 rounded-md px-1.5 py-1 text-gray-600 focus:outline-none focus:ring-1 focus:ring-[#FC7844]"
            >
              {pageSizeOptions.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  )
}