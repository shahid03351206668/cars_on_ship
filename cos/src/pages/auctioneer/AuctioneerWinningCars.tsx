import { useMemo, useState } from "react"
import { ChevronRight, User } from "lucide-react"
import { PAGE_SIZE, useWinningCars, type AuctioneerLot } from "@/api/auctioneer"
import { AuctioneerPageHeader, AuctioneerPager, AuctioneerSearchBar, AuctioneerStatCard } from "./AuctioneerParts"
import AuctioneerStatusTimeline from "./AuctioneerStatusTimeline"
import { fmtDay } from "./format"

const LAST = 13

// Badge colours by stage number (the badge shows the name of the stage the car is at).
const BADGE: [string, string][] = [
  ["bg-[#34c759]/10", "text-[#2fb856]"], // 1 Auction Won
  ["bg-[#f0652e]/10", "text-[#f0652e]"], // 2 Payment Pending
  ["bg-[#00c0e8]/10", "text-[#00b5d8]"], // 3 Payment Confirmed
  ["bg-[#0088ff]/10", "text-[#0088ff]"], // 4
  ["bg-[#6155f5]/10", "text-[#6155f5]"], // 5
  ["bg-[#cb30e0]/10", "text-[#cb30e0]"], // 6 Inspection & Photos
  ["bg-[#6155f5]/10", "text-[#6155f5]"], // 7
  ["bg-[#a2845e]/10", "text-[#a2745a]"], // 8 Shipping Booked
  ["bg-[#0088ff]/10", "text-[#0088ff]"], // 9
  ["bg-[#00c0e8]/10", "text-[#00b5d8]"], // 10
  ["bg-[#6155f5]/10", "text-[#6155f5]"], // 11
  ["bg-[#0088ff]/10", "text-[#0088ff]"], // 12
  ["bg-[#34c759]/10", "text-[#2fb856]"], // 13 Shipped / Departed
]

const yen = (n: number) => `¥${n.toLocaleString("en-US")}`

export default function AuctioneerWinningCars() {
  const query = useWinningCars()
  const [search, setSearch] = useState("")
  const [openBid, setOpenBid] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [date, setDate] = useState("") // "" = all dates

  const data = query.data
  const stages = data?.stages ?? []
  const cars = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.rows ?? []).filter((c) => (!date || c.auction_date === fmtDay(date)) && (!q || [c.title, c.id, c.chassis, c.bidder].some((v) => v.toLowerCase().includes(q))))
  }, [data?.rows, search, date])
  const open: AuctioneerLot | undefined = data?.rows.find((c) => c.bid === openBid)
  const pages = Math.max(1, Math.ceil(cars.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const shown = cars.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE) // 20 to a page

  const s = data?.stats
  const v = (n?: number) => (s ? n ?? 0 : "-")

  return (
    <div className="pb-4">
      <AuctioneerPageHeader active="Winning Cars" title="Auction Management" />

      <div className="mt-[18px] grid grid-cols-1 gap-[20px] sm:grid-cols-2 xl:grid-cols-4">
        <AuctioneerStatCard kind="total" title="Won Cars" titleColor="#212123" value={v(s?.won)} note={s ? `+${s.won_this_month}` : "-"} noteColor="#34c759" rest=" this month" />
        <AuctioneerStatCard kind="won" title="In Progress" titleColor="#34c759" value={v(s?.in_progress)} note={s ? `${s.in_progress_percent}%` : "-"} noteColor="#34c759" rest=" of won cars" />
        <AuctioneerStatCard kind="lost" title="Payment Pending" titleColor="#6155f5" value={v(s?.payment_pending)} note={s ? `${s.payment_percent}%` : "-"} noteColor="#6155f5" rest=" of won cars" />
        <AuctioneerStatCard kind="notsold" title="Departed" titleColor="#ff383c" value={v(s?.departed)} note={s ? `${s.departed_percent}%` : "-"} noteColor="#ff383c" rest=" of won cars" />
      </div>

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

      <div className="mt-[18px] rounded-[10px] bg-white p-[19px] sm:p-[28px]">
        {query.isError ? (
          <p className="py-16 text-center text-[15px] text-[#ff383c]">{(query.error as Error).message}</p>
        ) : query.isLoading ? (
          <p className="py-16 text-center text-[16px] text-[#9898a2]">Loading…</p>
        ) : cars.length === 0 ? (
          <p className="py-16 text-center text-[16px] text-[#9898a2]">{search ? "No cars match this search." : "No won cars yet."}</p>
        ) : (
          <div className="flex flex-col gap-[24px]">
            {shown.map((c) => {
              const completed = c.done ?? []
              const step = Math.min(Math.max(c.stage, 1), LAST) // the highest completed stage
              const done = completed.includes(LAST)
              const [bg, text] = BADGE[step - 1]
              const progress = Math.round((completed.length / LAST) * 100)
              return (
                <div key={c.bid} className="rounded-[10px] border border-[#d8d8d8] px-[22px] pb-[20px] pt-[18px] sm:px-[24px]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] text-[#656565]">{c.id} · {c.year}</p>
                      <h3 className="text-[22px] font-medium leading-tight text-[#212123] sm:text-[24px]">{c.title}</h3>
                      <p className="mt-[6px] text-[14px] text-[#656565]">Chassis: {c.chassis || "-"}</p>
                    </div>
                    <span className={`shrink-0 rounded-[22px] px-[16px] py-[3px] text-[13px] font-semibold ${bg} ${text}`}>{stages[step - 1]?.title ?? ""}</span>
                  </div>

                  <div className="mt-[18px] border-t border-[#d8d8d8] pt-[18px]">
                    <div className="flex items-center justify-between gap-3">
                      <p className="flex items-center gap-[10px] text-[22px] font-medium text-[#212123]">
                        <User className="size-[20px] shrink-0" strokeWidth={1.5} /> {c.bidder}
                      </p>
                      <p className="text-[22px] font-medium text-[#212123]">{yen(c.amount)}</p>
                    </div>
                    <div className="mt-[12px] h-[7px] w-full overflow-hidden rounded-full bg-[#eceef0]">
                      <div className={`h-full rounded-full transition-[width] duration-500 ${done ? "bg-[#34c759]" : "bg-[#0088ff]"}`} style={{ width: `${progress}%` }} />
                    </div>
                    <div className="mt-[22px] flex items-center justify-between gap-3">
                      <p className="pl-[3px] text-[14px] text-[#656565]">{completed.length} of {LAST} stages completed</p>
                      <button
                        type="button"
                        onClick={() => setOpenBid(c.bid)}
                        className={`flex h-[48px] w-[220px] max-w-[60%] items-center justify-between rounded-[8px] px-[34px] text-[15px] font-semibold text-white transition-colors ${
                          done ? "bg-[#212123] hover:bg-black" : "bg-[#3d53a0] hover:bg-[#33468a]"
                        }`}
                      >
                        <span>{done ? "View Time Line" : "Update Status"}</span>
                        <ChevronRight className="size-5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        <AuctioneerPager page={current} pages={pages} total={cars.length} size={PAGE_SIZE} onPage={setPage} />
      </div>

      {open && (
        <AuctioneerStatusTimeline
          carTitle={open.title}
          bid={open.bid}
          stages={stages}
          done={open.done ?? []}
          onClose={() => setOpenBid(null)}
        />
      )}
    </div>
  )
}
