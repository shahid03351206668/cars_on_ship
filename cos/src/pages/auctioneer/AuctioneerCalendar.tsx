import { useEffect, useState } from "react"
import arrowLeft from "../../assets/auctioneer/arrow-left.svg"
import arrowRight from "../../assets/auctioneer/arrow-right.svg"

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const pad = (n: number) => String(n).padStart(2, "0")
const key = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

type Props = {
  /** First month shown (month is 0-based). */
  initial: { year: number; month: number; day: number }
  /** Number of auctions per day, keyed "YYYY-MM-DD". */
  badges?: Record<string, number>
  /** Called with the month now shown (month is 1-12), so its days can be fetched. */
  onViewChange?: (year: number, month: number) => void
  /** Called when a day is picked ( "YYYY-MM-DD" ). */
  onPick?: (day: string) => void
  /** The big version for the Calendar page: taller days, larger text, the year next to the month. */
  large?: boolean
}

// Month calendar for picking an auction day. Weeks start on Monday; days from the
// neighbouring months are shown faded, as in the design.
export default function AuctioneerCalendar({ initial, badges = {}, onViewChange, onPick, large = false }: Props) {
  const [view, setView] = useState({ year: initial.year, month: initial.month })
  const [selected, setSelected] = useState(key(initial.year, initial.month, initial.day))
  const [lastSelected, setLastSelected] = useState(selected)
  const [now, setNow] = useState(new Date())

  // keeps the clock in the header of the card current
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(t)
  }, [])

  const pick = (k: string) => {
    setLastSelected(selected)
    setSelected(k)
    onPick?.(k)
  }

  const goTo = (k: string) => {
    const [y, m] = k.split("-").map(Number)
    setView({ year: y, month: m - 1 })
  }

  const shift = (delta: number) =>
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })

  useEffect(() => {
    onViewChange?.(view.year, view.month + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.year, view.month])

  const today = new Date()
  const todayKey = key(today.getFullYear(), today.getMonth(), today.getDate())

  // 6 weeks, starting on the Monday on or before the 1st
  const first = new Date(view.year, view.month, 1)
  const offset = (first.getDay() + 6) % 7
  const cells = Array.from({ length: 42 }, (_, i) => new Date(view.year, view.month, 1 - offset + i))

  const [sy, sm, sd] = selected.split("-")
  const hours = now.getHours() % 12 || 12
  const ampm = now.getHours() < 12 ? "AM" : "PM"

  return (
    <div className={`flex h-full flex-col rounded-[10px] bg-white ${large ? "min-h-[640px]" : "min-h-[354px]"}`}>
      <div className={`flex shrink-0 items-center justify-between border-b border-[rgba(28,28,28,0.1)] px-[26px] text-[#1c1c1c] ${large ? "h-[64px] text-[16px]" : "h-[52px] text-[14px]"}`}>
        <span className={`${large ? "text-[16px] font-medium" : "text-[13px]"} text-black`}>Auction Calendar</span>
        <span className="mx-auto flex items-center gap-[2px] whitespace-nowrap">
          <span className="px-1">{sd}</span>
          <span className="text-[rgba(28,28,28,0.2)]">/</span>
          <span className="px-1">{sm}</span>
          <span className="text-[rgba(28,28,28,0.2)]">/</span>
          <span className="px-1">{sy}</span>
        </span>
        <span className="whitespace-nowrap">
          {pad(hours)} <span className="text-black/20">:</span> {pad(now.getMinutes())} {ampm}
        </span>
      </div>

      <div className={`flex items-center justify-between text-[#1c1c1c] ${large ? "px-6 pt-5 text-[15px]" : "px-4 pt-4 text-[12px]"}`}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => { const k = todayKey; pick(k); goTo(k) }}
            className={`whitespace-nowrap rounded bg-black/5 transition-colors hover:bg-black/10 ${large ? "h-8 px-3" : "h-5 px-1"}`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => { pick(lastSelected); goTo(lastSelected) }}
            className={`whitespace-nowrap rounded bg-black/5 transition-colors hover:bg-black/10 ${large ? "h-8 px-3" : "h-5 px-1"}`}
          >
            Last selection
          </button>
        </div>
        <div className="flex items-center">
          <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="flex size-7 items-center justify-center rounded-lg p-1 hover:bg-black/5">
            <img src={arrowLeft} alt="" className="size-full" />
          </button>
          <span className={large ? "px-3 text-[18px] font-medium" : "px-2"}>{large ? `${MONTHS[view.month]} ${view.year}` : MONTHS[view.month]}</span>
          <button type="button" onClick={() => shift(1)} aria-label="Next month" className="flex size-7 items-center justify-center rounded-lg p-1 hover:bg-black/5">
            <img src={arrowRight} alt="" className="size-full" />
          </button>
        </div>
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto pt-2 [&::-webkit-scrollbar]:w-[3px] [&::-webkit-scrollbar-thumb]:rounded [&::-webkit-scrollbar-thumb]:bg-[#d8d8d8] ${large ? "px-6 pb-6" : "px-4"}`}>
        <div className={`grid grid-cols-7 ${large ? "gap-[6px]" : ""}`}>
          {WEEKDAYS.map((w) => (
            <div key={w} className={`flex items-center justify-center text-[rgba(28,28,28,0.4)] ${large ? "h-12 text-[15px]" : "h-10 text-[12px]"}`}>{w}</div>
          ))}
          {cells.map((c) => {
            const k = key(c.getFullYear(), c.getMonth(), c.getDate())
            const inMonth = c.getMonth() === view.month
            const count = badges[k]
            const isSel = k === selected
            return (
              <button
                key={k}
                type="button"
                onClick={() => { pick(k); if (!inMonth) goTo(k) }}
                className={`relative flex items-center justify-center ${large ? "h-[84px]" : "h-10"}`}
              >
                <span
                  className={`flex items-center justify-center rounded-lg transition-colors ${
                    large ? "size-full border border-[#eceef0] text-[17px]" : "h-10 w-[49px] max-w-full text-[12px]"
                  } ${isSel ? "bg-[#ecf0ff]" : "hover:bg-black/5"} ${inMonth ? "text-[#1c1c1c]" : "text-[rgba(28,28,28,0.2)]"}`}
                >
                  {c.getDate()}
                </span>
                {count ? (
                  <span
                    className={`absolute flex items-center justify-center rounded-full bg-[#f0652e] font-medium leading-none text-white ${
                      large ? "right-[10px] top-[10px] h-[28px] min-w-[28px] px-1.5 text-[13px]" : "left-1/2 top-[1px] ml-[6px] h-[22px] min-w-[22px] px-1 text-[10px]"
                    }`}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
