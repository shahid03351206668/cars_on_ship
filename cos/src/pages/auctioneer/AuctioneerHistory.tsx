import { useState } from "react"
import { useHistory, type AuctioneerLot, type LotStatus, PAGE_SIZE } from "@/api/auctioneer"
import { AuctioneerCarRow, AuctioneerPageHeader, AuctioneerPager, AuctioneerSearchBar } from "./AuctioneerParts"
import AuctioneerStatusTimeline from "./AuctioneerStatusTimeline"

type TabKey = "all" | LotStatus

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All Bids" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost / Not Won" },
  { key: "awaiting", label: "Awaiting Result" },
  { key: "negotiation", label: "Negotiation" },
  { key: "unsold", label: "Unsold / Cancelled" },
]

const BADGE: Record<LotStatus, string> = {
  won: "bg-[#34c759]/10 text-[#2fb856]",
  lost: "bg-[#f0652e]/10 text-[#e8452c]",
  unsold: "bg-[#9898a2]/20 text-[#656565]",
  awaiting: "bg-[#ff9500]/10 text-[#ff9500]",
  negotiation: "bg-[#0088ff]/10 text-[#0088ff]",
}

const yen = (n: number) => `${n.toLocaleString("en-US")} ¥`

// History: every bid placed on the cars (not only the highest of each car), one row per bid, 20 to a page.
export default function AuctioneerHistory() {
  const [typed, setTyped] = useState("")
  const [search, setSearch] = useState("")
  const [tab, setTab] = useState<TabKey>("all")
  const [page, setPage] = useState(1)
  const [openBid, setOpenBid] = useState<string | null>(null)

  const [date, setDate] = useState("") // "" = all dates
  const query = useHistory(search, tab, page, date)
  const data = query.data
  const rows = data?.rows ?? []
  const open: AuctioneerLot | undefined = rows.find((c) => c.bid === openBid)

  const onSearch = (v: string) => {
    setTyped(v)
    setPage(1)
    setSearch(v.trim())
  }

  return (
    <div className="pb-4">
      <AuctioneerPageHeader active="History" title="History" />

      <AuctioneerSearchBar
        value={typed}
        onChange={onSearch}
        date={date}
        onDate={(v) => {
          setDate(v)
          setPage(1)
        }}
      />

      <div className="mt-[18px] rounded-[10px] bg-white px-[14px] py-[10px] sm:px-[22px]">
        <div className="flex flex-wrap gap-[8px] pb-[8px] pt-[8px]">
          {TABS.map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setTab(t.key)
                  setPage(1)
                }}
                className={`flex h-[42px] items-center gap-[8px] rounded-[7px] border px-[14px] text-[14px] font-medium transition-colors ${
                  active ? "border-[#3d53a0] bg-[#3d53a0] text-white" : "border-[#e3e3e3] bg-white text-[#212123] hover:bg-[#f4f4f4]"
                }`}
              >
                {t.label} <span className={active ? "text-white/90" : "text-[#9898a2]"}>({data ? data.tabs[t.key] : 0})</span>
              </button>
            )
          })}
        </div>

        {query.isError ? (
          <p className="py-16 text-center text-[15px] text-[#ff383c]">{(query.error as Error).message}</p>
        ) : query.isLoading ? (
          <p className="py-16 text-center text-[16px] text-[#9898a2]">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-16 text-center text-[16px] text-[#9898a2]">{search ? "No bids match this search." : "No bids yet."}</p>
        ) : (
          rows.map((c) => (
            <AuctioneerCarRow key={c.bid} bidLabel="Bid" bidderLabel="Bidder" car={{ ...c, bid: yen(c.amount), auctionDate: c.auction_date }}>
              <span className={`inline-flex h-[28px] items-center self-start rounded-[8px] px-[12px] text-[12px] font-semibold uppercase ${BADGE[c.status]}`}>
                {c.bid_status === "Placed in Japan" ? "Awaiting Result" : c.bid_status ?? c.status}
              </span>
              {c.status === "won" && (
                <button
                  type="button"
                  onClick={() => setOpenBid(c.bid)}
                  className="h-[42px] w-[150px] rounded-[8px] border border-[#9898a2] bg-white text-[14px] font-medium text-[#212123] transition-colors hover:bg-[#f4f4f4] lg:w-full"
                >
                  View Status
                </button>
              )}
            </AuctioneerCarRow>
          ))
        )}

        <AuctioneerPager page={page} pages={data?.pages ?? 1} total={data?.total_results ?? 0} size={PAGE_SIZE} onPage={setPage} />
      </div>

      {open && <AuctioneerStatusTimeline bid={open.bid} carTitle={open.title} stages={data?.stages ?? []} done={open.done ?? []} onClose={() => setOpenBid(null)} readOnly />}
    </div>
  )
}
