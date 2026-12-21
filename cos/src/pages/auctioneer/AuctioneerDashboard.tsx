import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import toast from "react-hot-toast"
import { DASHBOARD_RANGES, useDashboard, useDays } from "@/api/auctioneer"
import AuctioneerCalendar from "./AuctioneerCalendar"
import { AuctioneerDateBanner, AuctioneerPageHeader, AuctioneerRangeSelect, AuctioneerStatCard } from "./AuctioneerParts"

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`

export default function AuctioneerDashboard() {
  const navigate = useNavigate()
  const today = new Date()
  const [date, setDateOnly] = useState("")
  const [time, setTime] = useState("")
  const setDate = (v: string) => {
    setDateOnly(v)
    setTime("") // the times belong to the day
  }
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 })

  const [days, setDays] = useState(90) // the cards cover the last 7 / 30 / 90 / 180 / 365 / 730 days
  const period = (DASHBOARD_RANGES.find((r) => r.days === days) ?? DASHBOARD_RANGES[1]).period
  const dash = useDashboard(days)
  const month = useDays(view.year, view.month)

  const badges = useMemo(() => Object.fromEntries((month.data ?? []).map((d) => [d.date, d.count])), [month.data])

  const load = () => {
    if (!date) {
      toast.error("Please select an auction date first.", { duration: 2500 })
      return
    }
    navigate(`/auctioneer/all-auctions?date=${date}${time ? `&time=${time}` : ""}`)
  }

  // "-" until the figures arrive (or when they cannot be loaded)
  const d = dash.data
  const v = (n?: number) => (d ? n ?? 0 : "-")

  return (
    <div className="pb-4">
      <AuctioneerPageHeader />
      <AuctioneerDateBanner date={date} onDate={setDate} time={time} onTime={setTime} onLoad={load} />
      {d && !d.scope.all && d.scope.houses.length === 0 && (
        <p className="mt-4 rounded-[10px] bg-white px-5 py-3 text-[14px] text-[#f0652e]">No auction house is assigned to you yet, so no bids are shown. Please ask the administrator to assign your auction houses.</p>
      )}
      {dash.isError && <p className="mt-4 rounded-[10px] bg-white px-5 py-3 text-[14px] text-[#ff383c]">{(dash.error as Error).message}</p>}

      <div className="mt-[18px] grid gap-[20px] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.9fr)] xl:gap-x-[32px]">
        <div className="grid grid-cols-1 gap-[20px] sm:grid-cols-2 xl:col-span-2 xl:gap-x-[32px]">
          <div className="flex items-center justify-between gap-4 sm:col-span-2">
            <h2 className="text-[20px] font-medium leading-tight text-[#212123]">Progress Report</h2>
            <AuctioneerRangeSelect value={days} onChange={setDays} />
          </div>
          <AuctioneerStatCard to="/auctioneer/history" kind="total" title="Total cars" titleColor="#212123" value={v(d?.total.value)} note={d ? signed(d.total.change) : "-"} noteColor="#34c759" rest={` vs previous ${period}`} arrow={!!d && d.total.change > 0} />
          <AuctioneerStatCard to="/auctioneer/all-auctions?tab=won" kind="won" title="Won" titleColor="#34c759" value={v(d?.won.value)} note={d ? `${d.won.rate}%` : "-"} noteColor="#34c759" rest=" Success rate" />
          <AuctioneerStatCard to="/auctioneer/all-auctions?tab=awaiting" kind="awaiting" title="Awaiting result" titleColor="#f0652e" value={v(d?.awaiting.value)} note={d ? `${d.awaiting.delay_hours} hours` : "-"} noteColor="#ff383c" rest=" Average delay" restDark />
          <AuctioneerStatCard to="/auctioneer/all-auctions?tab=unsold" kind="notsold" title="Not Sold" titleColor="#ff383c" value={v(d?.unsold.value)} note={d ? String(d.unsold.last_month) : "-"} noteColor="#ff383c" rest={` in previous ${period}`} />
          <AuctioneerStatCard to="/auctioneer/all-auctions?tab=lost" kind="lost" title="Lost Bids" titleColor="#6155f5" value={v(d?.lost.value)} note={d ? `${d.lost.percent}%` : "-"} noteColor="#6155f5" rest=" of total" />
          <AuctioneerStatCard to="/auctioneer/all-auctions?tab=negotiation" kind="negotiation" title="Negotiation" titleColor="#212123" value={v(d?.negotiation.value)} note={d ? signed(d.negotiation.change) : "-"} noteColor="#34c759" rest={` vs previous ${period}`} />
        </div>

        <div className="xl:h-[445px]">
          <AuctioneerCalendar
            initial={{ year: today.getFullYear(), month: today.getMonth(), day: today.getDate() }}
            badges={badges}
            onViewChange={(year, m) => setView({ year, month: m })}
            onPick={(day) => {
              if (!badges[day]) {
                toast("There are no auctions on that day.", { duration: 2500 })
                return
              }
              navigate(`/auctioneer/all-auctions?date=${day}`) // opens All Auctions on that day
            }}
          />
        </div>
      </div>
    </div>
  )
}
