import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useDays } from "@/api/auctioneer"
import AuctioneerCalendar from "./AuctioneerCalendar"

// The Calendar page: the Auction Calendar at full page size. A day with auctions carries its count; clicking any day opens
// All Auctions on that day.
export default function AuctioneerCalendarPage() {
  const navigate = useNavigate()
  const today = new Date()
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 })
  const month = useDays(view.year, view.month)
  const badges = useMemo(() => Object.fromEntries((month.data ?? []).map((d) => [d.date, d.count])), [month.data])

  return (
    <div className="pb-4">
      <h1 className="text-[24px] font-medium leading-tight text-[#212529]">Calendar</h1>
      <p className="mt-[6px] text-[16px] text-[#9898a2] sm:text-[18px]">Pick a day to see its auctions</p>

      <div className="mt-[18px]">
        <AuctioneerCalendar
          large
          initial={{ year: today.getFullYear(), month: today.getMonth(), day: today.getDate() }}
          badges={badges}
          onViewChange={(year, m) => setView({ year, month: m })}
          onPick={(day) => navigate(`/auctioneer/all-auctions?date=${day}`)}
        />
      </div>
    </div>
  )
}
