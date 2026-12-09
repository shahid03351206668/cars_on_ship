import { useMemo, useState } from "react"
import { Ship } from "lucide-react"
import { PAGE_SIZE, useShippedCars, type AuctioneerLot } from "@/api/auctioneer"
import { AuctioneerCarRow, AuctioneerPageHeader, AuctioneerPager, AuctioneerSearchBar } from "./AuctioneerParts"
import AuctioneerStatusTimeline from "./AuctioneerStatusTimeline"
import { fmtDay } from "./format"

const yen = (n: number) => `${n.toLocaleString("en-US")} ¥`

export default function AuctioneerShippedCars() {
  const query = useShippedCars()
  const [search, setSearch] = useState("")
  const [openBid, setOpenBid] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [date, setDate] = useState("") // "" = all dates

  const data = query.data
  const stages = data?.stages ?? []
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.rows ?? []).filter(
      (c) => (!date || c.auction_date === fmtDay(date)) && (!q || [c.title, c.id, c.chassis, c.bidder, c.house].some((v) => v.toLowerCase().includes(q))),
    )
  }, [data?.rows, search, date])
  const open: AuctioneerLot | undefined = data?.rows.find((c) => c.bid === openBid)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const shown = rows.slice((Math.min(page, pages) - 1) * PAGE_SIZE, Math.min(page, pages) * PAGE_SIZE) // 20 to a page

  return (
    <div className="pb-4">
      <AuctioneerPageHeader active="Shipped Cars" title="Auction Management" />

      <AuctioneerSearchBar
        value={search}
        onChange={(v) => {
          setSearch(v)
          setPage(1)
        }}
        date={date}
        onDate={(v) => {
          setDate(v)
          setPage(1)
        }}
      />

      <div className="mt-[18px] rounded-[10px] bg-white px-[14px] py-[10px] sm:px-[22px]">
        {query.isError ? (
          <p className="py-16 text-center text-[15px] text-[#ff383c]">{(query.error as Error).message}</p>
        ) : query.isLoading ? (
          <p className="py-16 text-center text-[16px] text-[#9898a2]">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-16 text-center text-[16px] text-[#9898a2]">{search ? "No cars match this search." : "No cars have shipped yet."}</p>
        ) : (
          shown.map((c) => (
            <AuctioneerCarRow key={c.bid} car={{ ...c, bid: yen(c.amount), auctionDate: c.auction_date }}>
              <span className="inline-flex h-[28px] items-center gap-[6px] self-start rounded-[8px] bg-[#34c759]/10 px-[12px] text-[12px] font-semibold uppercase text-[#2fb856]">
                <Ship className="size-[14px]" strokeWidth={1.8} aria-hidden /> Shipped
              </span>
              <button
                type="button"
                onClick={() => setOpenBid(c.bid)}
                className="h-[42px] w-[150px] rounded-[8px] border border-[#9898a2] bg-white text-[14px] font-medium text-[#212123] transition-colors hover:bg-[#f4f4f4] lg:w-full"
              >
                View Status
              </button>
            </AuctioneerCarRow>
          ))
        )}
        <AuctioneerPager page={Math.min(page, pages)} pages={pages} total={rows.length} size={PAGE_SIZE} onPage={setPage} />
      </div>

      {open && <AuctioneerStatusTimeline bid={open.bid} carTitle={open.title} stages={stages} done={open.done ?? []} onClose={() => setOpenBid(null)} readOnly />}
    </div>
  )
}
