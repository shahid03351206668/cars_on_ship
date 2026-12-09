import { useEffect, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, CarFront, CircleX, Download, Search, Trophy } from "lucide-react"
import toast from "react-hot-toast"
import { fetchAllDayResults, PAGE_SIZE, useDayResults, useDays, useRecordResult, type AuctioneerLot } from "@/api/auctioneer"
import { AuctioneerCarRow, AuctioneerDateBanner, AuctioneerPageHeader, AuctioneerStatCard, fmtTime } from "./AuctioneerParts"
import { useLotNav } from "@/store/lotNav"
import { fmtDay } from "./format"
import AuctioneerRecordResultDialog, { type ResultKind } from "./AuctioneerRecordResultDialog"
import calendarPlus from "../../assets/auctioneer/calendar-plus.svg"
import tabAll from "../../assets/auctioneer/tab-all.svg"
import tabLost from "../../assets/auctioneer/tab-lost.svg"
import tabAwaiting from "../../assets/auctioneer/tab-awaiting.svg"
import tabUnsold from "../../assets/auctioneer/tab-unsold.svg"
import tabUnsoldX from "../../assets/auctioneer/tab-unsold-x.svg"

type TabKey = "all" | "won" | "lost" | "awaiting" | "negotiation" | "unsold"
type Status = Exclude<TabKey, "all">

const TAB_STYLE = "flex h-[42px] items-center gap-[8px] rounded-[7px] border px-[14px] text-[14px] font-medium transition-colors"

const TABS: { key: TabKey; label: string; border: string; icon: React.ReactNode }[] = [
  { key: "all", label: "All Cars", border: "border-[#e3e3e3]", icon: null },
  { key: "won", label: "Won", border: "border-[#cdeed8]", icon: <Trophy className="size-[18px] text-[#34c759]" strokeWidth={1.6} /> },
  { key: "lost", label: "Lost / Not Won", border: "border-[#e3e3e3]", icon: <img src={tabLost} alt="" className="size-[19px]" /> },
  { key: "awaiting", label: "Awaiting Result", border: "border-[#e3e3e3]", icon: <img src={tabAwaiting} alt="" className="size-[18px] -scale-y-100" /> },
  { key: "negotiation", label: "Negotiation", border: "border-[#e3e3e3]", icon: <img src={tabAwaiting} alt="" className="size-[18px] -scale-y-100" /> },
  {
    key: "unsold",
    label: "Unsold / Cancelled",
    border: "border-[#f6c6cf]",
    icon: (
      <span className="relative inline-block size-[19px]">
        <img src={tabUnsold} alt="" className="absolute bottom-0 left-0 size-[17px] -scale-y-100" />
        <img src={tabUnsoldX} alt="" className="absolute right-[-2px] top-[-4px] size-[10px]" />
      </span>
    ),
  },
]

const BADGE: Record<Status, { label: string; cls: string }> = {
  won: { label: "Won", cls: "bg-[#34c759]/10 text-[#2fb856]" },
  lost: { label: "Lost", cls: "bg-[#f0652e]/10 text-[#e8452c]" },
  unsold: { label: "Unsold", cls: "bg-[#9898a2]/20 text-[#656565]" },
  awaiting: { label: "Awaiting Result", cls: "bg-[#ff9500]/10 text-[#ff9500]" },
  negotiation: { label: "Negotiation", cls: "bg-[#0088ff]/10 text-[#0088ff]" },
}

const yen = (n: number) => `${n.toLocaleString("en-US")} ¥`

// 1 2 3 ... 12 15 style page numbers
const pageList = (page: number, pages: number): (number | "...")[] => {
  if (pages <= 6) return Array.from({ length: pages }, (_, i) => i + 1)
  const wanted = [1, 2, 3, pages - 1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages)
  const out: (number | "...")[] = []
  let last = 0
  for (const n of [...new Set(wanted)].sort((a, b) => a - b)) {
    if (n - last > 1) out.push("...")
    out.push(n)
    last = n
  }
  return out
}

const cell = (c: string | number) => `"${String(c).replace(/"/g, '""')}"`
const toCsv = (rows: AuctioneerLot[]) =>
  [
    ["Lot", "Car", "Chassis", "Auction house", "Highest bid (JPY)", "Bids", "Highest bidder", "Auction date", "Status"].map(cell).join(","),
    ...rows.map((r) => [r.id, r.title, r.chassis, r.house, r.amount, r.bids, r.bidder, r.auction_date, BADGE[r.status].label].map(cell).join(",")),
  ].join("\n")

export default function AuctioneerAllAuctions() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const setLotIds = useLotNav((s) => s.setIds)
  const fromLink = params.get("date") ?? ""
  const days = useDays()

  const timeLink = params.get("time") ?? ""
  const [date, setDateOnly] = useState(fromLink) // what the banner shows
  const [time, setTime] = useState(timeLink) // the start time picked next to it ("" = the whole day)
  const setDate = (v: string) => {
    setDateOnly(v)
    setTime("") // the times belong to the day
  }
  const [loaded, setLoaded] = useState(fromLink) // the day whose results are shown
  const [loadedTime, setLoadedTime] = useState(timeLink)
  const [started, setStarted] = useState(!!fromLink)
  const tabLink = params.get("tab") ?? ""
  const asTab = (t: string): TabKey => (TABS.some((x) => x.key === t) ? (t as TabKey) : "all")
  const [tab, setTab] = useState<TabKey>(asTab(tabLink))
  const [page, setPage] = useState(1)
  const [recording, setRecording] = useState<AuctioneerLot | null>(null)
  const [exporting, setExporting] = useState(false)
  const record = useRecordResult()

  // Opened again with another day (from the header search): show that day.
  const linkKey = `${fromLink}|${timeLink}|${tabLink}`
  const [seenLink, setSeenLink] = useState(linkKey)
  if (linkKey !== seenLink) {
    setSeenLink(linkKey)
    setTab(asTab(tabLink))
    if (fromLink) {
      setDateOnly(fromLink)
      setTime(timeLink)
      setLoaded(fromLink)
      setLoadedTime(timeLink)
      setPage(1)
    }
  }

  // With no day chosen yet, open on the most recent auction day.
  useEffect(() => {
    if (started || !days.data) return
    setStarted(true)
    const latest = days.data[0]?.date
    if (latest) {
      setDate(latest)
      setLoaded(latest)
    }
  }, [started, days.data])

  const results = useDayResults(loaded, tab, page, loadedTime)
  const data = loaded ? results.data : undefined

  const load = () => {
    if (!date) {
      toast.error("Please select an auction date first.", { duration: 2500 })
      return
    }
    setLoaded(date)
    setLoadedTime(time)
    setPage(1)
  }

  const clear = () => {
    setDate("")
    setLoaded("")
    setLoadedTime("")
    setPage(1)
  }

  const pickTab = (t: TabKey) => {
    setTab(t)
    setPage(1)
  }

  const pages = data?.pages ?? 1
  const step = (delta: number) => setPage((p) => Math.min(Math.max(p + delta, 1), pages))

  const exportCsv = async () => {
    setExporting(true)
    try {
      const all = await fetchAllDayResults(loaded, tab, loadedTime)
      const link = document.createElement("a")
      link.href = URL.createObjectURL(new Blob([toCsv(all.rows)], { type: "text/csv;charset=utf-8" }))
      link.download = `auction-results-${loaded}.csv`
      link.click()
      URL.revokeObjectURL(link.href)
    } catch (e) {
      toast.error((e as Error).message, { duration: 2500 })
    } finally {
      setExporting(false)
    }
  }

  const stats = data?.stats
  const n = (v?: number) => (loaded ? (stats ? v ?? 0 : "-") : 0)
  const pct = (v?: number) => (loaded ? (stats ? `${v ?? 0}%` : "-") : "0%")
  const rows = loaded ? data?.rows ?? [] : []
  const total = data?.total_results ?? 0
  const from = total ? (page - 1) * PAGE_SIZE + 1 : 0
  const to = Math.min(page * PAGE_SIZE, total)

  return (
    <div className="pb-4">
      <AuctioneerPageHeader active="All Auctions" />
      <AuctioneerDateBanner date={date} onDate={setDate} time={time} onTime={setTime} onLoad={load} />

      <div className="mt-[18px] grid grid-cols-1 gap-[20px] sm:grid-cols-2 xl:grid-cols-4 xl:gap-x-[20px]">
        <AuctioneerStatCard kind="total" title="Total cars" titleColor="#212123" value={n(stats?.total)} note={loaded && stats ? `${stats.change > 0 ? "+" : ""}${stats.change}` : "+0"} noteColor="#34c759" rest=" vs previous date" arrow={!!stats && stats.change > 0} />
        <AuctioneerStatCard kind="won" title="Won" titleColor="#34c759" value={n(stats?.won)} note={pct(stats?.success_rate)} noteColor="#34c759" rest=" Success rate" />
        <AuctioneerStatCard kind="lost" title="Lost Bids" titleColor="#6155f5" value={n(stats?.lost)} note={pct(stats?.lost_percent)} noteColor="#6155f5" rest=" of total" />
        <AuctioneerStatCard kind="notsold" title="Not Sold" titleColor="#ff383c" value={n(stats?.unsold)} note={pct(stats?.unsold_percent)} noteColor="#ff383c" rest=" of total" />
      </div>

      <section className="mt-[18px] flex min-h-[600px] flex-col rounded-[10px] bg-white p-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-[22px]">
            <span className="flex h-[42px] items-center gap-[12px] rounded-[10px] bg-[#f4f4f4] pl-[7px] pr-[26px] text-[16px] text-[#212123]">
              <img src={calendarPlus} alt="" className="size-[28px]" />
              <span>
                Result for: {loaded ? <b className="font-semibold">{fmtDay(loaded)}{loadedTime ? ` · ${fmtTime(loadedTime)}` : ""}</b> : "-"}
              </span>
            </span>
            <button type="button" onClick={clear} className="flex items-center gap-[8px] text-[14px] font-medium text-[#3d53a0] hover:underline">
              <CircleX className="size-[16px] text-[#212123]" strokeWidth={1.6} />
              Clear
            </button>
          </div>
          <button
            type="button"
            disabled={!loaded || !total || exporting}
            onClick={exportCsv}
            className="flex h-[36px] items-center gap-[8px] rounded-[7px] border border-[#d8d8d8] bg-white px-[20px] text-[14px] font-medium text-[#212123] transition-colors enabled:hover:bg-[#f4f4f4] disabled:cursor-not-allowed disabled:font-normal disabled:text-[#9898a2]"
          >
            <Download className="size-[15px]" strokeWidth={1.6} />
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>

        <div className="mt-[28px] flex flex-wrap gap-[8px]">
          {TABS.map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => pickTab(t.key)}
                className={`${TAB_STYLE} ${active ? "border-[#3d53a0] bg-[#3d53a0] text-white" : `${t.border} bg-white text-[#212123] hover:bg-[#f4f4f4]`}`}
              >
                {t.key === "all" ? <img src={tabAll} alt="" className={`size-[18px] -scale-y-100 ${active ? "brightness-0 invert" : ""}`} /> : t.icon}
                <span>
                  {t.label} <span className={active ? "text-white/90" : "text-[#9898a2]"}>({loaded && data ? data.tabs[t.key] : 0})</span>
                </span>
              </button>
            )
          })}
        </div>

        {loaded && results.isError ? (
          <p className="flex flex-1 items-center justify-center py-16 text-center text-[15px] text-[#ff383c]">{(results.error as Error).message}</p>
        ) : rows.length > 0 ? (
          <div className="mt-[8px] flex-1">
            {rows.map((r) => {
              const badge = BADGE[r.status]
              return (
                <AuctioneerCarRow key={r.lot_id} car={{ ...r, bid: yen(r.amount), auctionDate: r.auction_date }}>
                  <span className={`inline-flex h-[28px] items-center self-start rounded-[8px] px-[12px] text-[12px] font-semibold uppercase ${badge.cls}`}>{badge.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLotIds(rows.map((x) => x.lot_id)) // Previous / Next on the car page step through this list
                      navigate(`/auctioneer/lots/${r.lot_id}`)
                    }}
                    className="h-[38px] w-[150px] rounded-[7px] border border-[#9898a2] bg-white text-[14px] font-medium text-[#212123] transition-colors hover:bg-[#f4f4f4] lg:w-full"
                  >
                    View Details
                  </button>
                  {/* Won, Lost and Unsold are final results; Awaiting and Negotiation still need one. */}
                  {r.status === "won" || r.status === "lost" || r.status === "unsold" ? (
                    <button
                      type="button"
                      disabled
                      className="h-[38px] w-[150px] cursor-not-allowed rounded-[7px] bg-[#f0652e] text-[14px] font-semibold text-white lg:w-full"
                    >
                      Result Recorded
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRecording(r)}
                      className="h-[38px] w-[150px] rounded-[7px] bg-[#3d53a0] text-[14px] font-semibold text-white transition-colors hover:bg-[#33468a] lg:w-full"
                    >
                      Add Record
                    </button>
                  )}
                </AuctioneerCarRow>
              )
            })}
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-16">
            <span className="relative inline-block">
              <CarFront className="size-[48px] text-[#212123]" strokeWidth={1.4} />
              <Search className="absolute -right-[10px] -top-[8px] size-[24px] text-[#212123]" strokeWidth={1.6} />
            </span>
            <p className="mt-[16px] text-[16px] font-medium text-[#212123]">
              {loaded && results.isLoading ? "Loading…" : `Search Result (${loaded ? total : 0} Cars)`}
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <p className="text-[#212123]">{total ? `Shoeing ${from}-${to} ${total} results` : "Shoeing 0 results"}</p>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex flex-wrap items-center gap-x-[10px] gap-y-2">
              <button
                type="button"
                onClick={() => step(-1)}
                disabled={page === 1}
                className="flex items-center gap-[6px] px-2 text-[#9898a2] disabled:cursor-not-allowed enabled:text-[#212123] enabled:hover:underline"
              >
                <ArrowLeft className="size-[13px]" /> Previous
              </button>
              {pageList(page, pages).map((p, i) =>
                p === "..." ? (
                  <span key={`gap${i}`} className="px-[6px] text-[#212123]">
                    ...
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    aria-current={page === p ? "page" : undefined}
                    className={`flex size-[26px] items-center justify-center rounded-[5px] text-[13px] font-medium transition-colors ${
                      page === p ? "bg-[#212123] text-white" : "text-[#212123] hover:bg-[#f4f4f4]"
                    }`}
                  >
                    {p}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() => step(1)}
                disabled={page === pages}
                className="flex items-center gap-[6px] px-2 text-[#212123] hover:underline disabled:cursor-not-allowed disabled:text-[#9898a2] disabled:no-underline"
              >
                Next <ArrowRight className="size-[13px]" />
              </button>
            </nav>
          )}
        </div>
      </section>

      {recording && (
        <AuctioneerRecordResultDialog
          title={recording.title}
          chassis={recording.chassis}
          initial={{ result: recording.status === "awaiting" ? "won" : (recording.status as ResultKind), price: recording.amount }}
          saving={record.isPending}
          onSave={(r) =>
            record.mutate(
              { lot_id: recording.lot_id, result: r.result, price: r.price, reference: r.reference, notes: r.notes },
              { onSuccess: () => setRecording(null) },
            )
          }
          onClose={() => setRecording(null)}
        />
      )}
    </div>
  )
}
