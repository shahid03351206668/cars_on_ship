import { useEffect, useMemo, useRef, useState } from "react"
import { useMakes, useModels, useSoldLots, type SoldFilters } from "@/api/japanAuction"
import { useLotNav } from "@/store/lotNav"
import { RangeField, ResultsHeader, ResultsRow, YEAR_OPTIONS } from "./AuctionLive"

const selectCls =
  "h-[48px] w-full min-w-0 cursor-pointer rounded-[10px] border border-[#d8d8d8] bg-white px-4 text-[14px] text-[#2e2e2e] outline-none focus:border-[#f0652e] disabled:cursor-not-allowed disabled:bg-[#f4f5f7] disabled:text-[#9898a2]"

// Sales Statistics: every car that was sold, latest sales first, in the same table as Japan Auction (no tabs),
// narrowed by make, model and year. The Status / My Bid column is replaced by the price each car sold at.
export default function AuctionSalesStatistics() {
  const [filters, setFilters] = useState<SoldFilters>({ make: "", model: "", yearFrom: "", yearTo: "" })
  const makes = useMakes()
  const models = useModels(filters.make)
  const sold = useSoldLots(filters)
  const setLotIds = useLotNav((s) => s.setIds)
  const rows = useMemo(() => sold.data?.pages.flatMap((p) => p.lots) ?? [], [sold.data])
  const total = sold.data?.pages[0]?.total ?? 0

  // the next page loads by itself when the list is scrolled near its end
  const endRef = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = sold
  useEffect(() => {
    const el = endRef.current
    if (!el || !hasNextPage || isFetchingNextPage) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) fetchNextPage()
    }, { rootMargin: "600px" })
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, rows.length])

  return (
    <div className="mx-auto w-full max-w-none space-y-[17px]">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Sales Statistics</h1>

      <section className="rounded-[10px] bg-white px-6 py-5">
        <div className="grid grid-cols-1 gap-[14px] sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.4fr_auto]">
          <div>
            <p className="mb-[5px] text-[18px] font-medium text-[#212123]">Make</p>
            <select value={filters.make} onChange={(e) => setFilters({ ...filters, make: e.target.value, model: "" })} className={selectCls}>
              <option value="">All makes</option>
              {(makes.data ?? []).map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="mb-[5px] text-[18px] font-medium text-[#212123]">Model</p>
            <select value={filters.model} onChange={(e) => setFilters({ ...filters, model: e.target.value })} disabled={!filters.make} className={selectCls}>
              <option value="">{filters.make ? "All models" : "Choose a make first"}</option>
              {(models.data ?? []).map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <RangeField label="Year" from={filters.yearFrom} to={filters.yearTo} onFrom={(v) => setFilters({ ...filters, yearFrom: v })} onTo={(v) => setFilters({ ...filters, yearTo: v })} options={YEAR_OPTIONS} />
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => setFilters({ make: "", model: "", yearFrom: "", yearTo: "" })}
              className="h-[48px] rounded-[10px] border border-[#d8d8d8] px-5 text-[14px] text-[#2e2e2e] hover:border-[#f0652e] hover:text-[#f0652e]"
            >
              Clear
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-[10px] bg-white">
        <div className="px-6 pb-4 pt-[20px]">
          <h2 className="text-[24px] font-medium leading-[29px] text-[#212123]">
            Sold Vehicles{total ? <span className="text-[#9898a2]"> ({total.toLocaleString("en-US")})</span> : null}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[1140px]">
            <ResultsHeader sold />
            {rows.map((lot) => (
              <ResultsRow key={lot.lot_id} lot={lot} sold fav={false} onFav={() => {}} onOpen={() => setLotIds(rows.map((r) => r.lot_id))} />
            ))}
            {sold.isLoading && <p className="py-16 text-center text-[14px] text-[#9898a2]">Loading sold vehicles…</p>}
            {sold.isError && <p className="py-16 text-center text-[14px] text-[#ff2d55]">{(sold.error as Error).message}</p>}
            {!sold.isLoading && !sold.isError && rows.length === 0 && (
              <p className="py-16 text-center text-[14px] text-[#9898a2]">No sold vehicles found</p>
            )}
          </div>
        </div>

        {hasNextPage && (
          <div ref={endRef} className="py-5 text-center text-[14px] text-[#9898a2]">
            {isFetchingNextPage ? "Loading more vehicles…" : ""}
          </div>
        )}
      </section>
    </div>
  )
}
