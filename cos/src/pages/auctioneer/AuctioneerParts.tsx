import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, ArrowRight, CarFront, Clock } from "lucide-react"
import toast from "react-hot-toast"
import { DASHBOARD_RANGES, useDays } from "@/api/auctioneer"
import AuctioneerCalendar from "./AuctioneerCalendar"
import { fmtDay } from "./format"
import bannerShip from "../../assets/auctioneer/banner-ship.jpg"
import calendarPlus from "../../assets/auctioneer/calendar-plus.svg"
import calendarCheck from "../../assets/auctioneer/calendar-check.svg"
import selectChevron from "../../assets/auctioneer/select-chevron.svg"
import searchIcon from "../../assets/auctioneer/search.svg"
import refreshIcon from "../../assets/auctioneer/refresh.svg"
import arrowUp from "../../assets/auctioneer/arrow-up.svg"
import carProfile from "../../assets/auctioneer/car-profile.svg"
import trophy from "../../assets/auctioneer/trophy.svg"
import scales from "../../assets/auctioneer/scales.svg"
import gavel from "../../assets/auctioneer/gavel.svg"
import boat from "../../assets/auctioneer/boat.svg"
import tabCalendar from "../../assets/auctioneer/tab-calendar.svg"

// Pieces shared by the Auctioneer dashboard and the All Auctions page.

export type StatKey = "total" | "won" | "awaiting" | "notsold" | "lost" | "negotiation"

const STAT_ICON: Record<StatKey, { src: string; w: number; h: number }> = {
  total: { src: carProfile, w: 27, h: 27 },
  won: { src: trophy, w: 21, h: 20 },
  awaiting: { src: carProfile, w: 27, h: 27 },
  notsold: { src: scales, w: 25, h: 26 },
  lost: { src: gavel, w: 24, h: 25 },
  negotiation: { src: carProfile, w: 27, h: 27 },
}

const SHORTCUTS = [
  { label: "All Auctions", to: "/auctioneer/all-auctions", icon: tabCalendar, w: 21, h: 21 },
  { label: "Winning Cars", to: "/auctioneer/winning-cars", icon: trophy, w: 21, h: 20 },
  { label: "Shipped Cars", to: "/auctioneer/shipped-cars", icon: boat, w: 20, h: 20 },
  { label: "History", to: "/auctioneer/history", icon: tabCalendar, w: 21, h: 21 },
]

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

/** "Showing 1-20 of 130 results" with Previous / page numbers / Next (the same bar as All Auctions). */
export function AuctioneerPager({ page, pages, total, size, onPage }: { page: number; pages: number; total: number; size: number; onPage: (p: number) => void }) {
  const from = total ? (page - 1) * size + 1 : 0
  const to = Math.min(page * size, total)
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
      <p className="text-[#212123]">{total ? `Showing ${from}-${to} of ${total} results` : "Showing 0 results"}</p>
      {pages > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap items-center gap-x-[10px] gap-y-2">
          <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1} className="flex items-center gap-[6px] px-2 text-[#9898a2] disabled:cursor-not-allowed enabled:text-[#212123] enabled:hover:underline">
            <ArrowLeft className="size-[13px]" /> Previous
          </button>
          {pageList(page, pages).map((p, i) =>
            p === "..." ? (
              <span key={`gap${i}`} className="px-[6px] text-[#212123]">...</span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPage(p)}
                aria-current={page === p ? "page" : undefined}
                className={`flex size-[26px] items-center justify-center rounded-[5px] text-[13px] font-medium transition-colors ${page === p ? "bg-[#212123] text-white" : "text-[#212123] hover:bg-[#f4f4f4]"}`}
              >
                {p}
              </button>
            ),
          )}
          <button type="button" onClick={() => onPage(page + 1)} disabled={page === pages} className="flex items-center gap-[6px] px-2 text-[#212123] hover:underline disabled:cursor-not-allowed disabled:text-[#9898a2] disabled:no-underline">
            Next <ArrowRight className="size-[13px]" />
          </button>
        </nav>
      )}
    </div>
  )
}

/** Page title and the three shortcut buttons at the top right. `active` highlights the page being shown. */
export function AuctioneerPageHeader({ active, title = "All Auctions" }: { active?: "All Auctions" | "Winning Cars" | "Shipped Cars" | "History"; title?: string }) {
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
      <div>
        <h1 className="text-[24px] font-medium leading-tight text-[#212529] sm:text-[24px]">{title}</h1>
        <p className="mt-[6px] text-[16px] text-[#9898a2] sm:text-[18px]">Manage vehicle auction outcomes</p>
      </div>
      <div className="flex gap-[6px] overflow-x-auto rounded-[10px] bg-white p-[3px] xl:w-[690px]">
        {SHORTCUTS.map((s) => {
          const on = s.label === active
          const bold = on || (!active && s.label === "All Auctions")
          return (
            <Link
              key={s.to}
              to={s.to}
              aria-current={on ? "page" : undefined}
              className={`flex h-[41px] min-w-[150px] flex-1 items-center justify-center gap-[10px] rounded-[8px] px-3 text-[15px] transition-colors ${
                on ? "bg-[#3d53a0] text-white" : "bg-[#eceef0]/50 text-[#212123] hover:bg-[#eceef0]"
              }`}
            >
              <img src={s.icon} alt="" style={{ width: s.w, height: s.h }} className={`shrink-0 ${on ? "brightness-0 invert" : ""}`} />
              <span className={`whitespace-nowrap ${bold ? "font-semibold" : "font-medium"}`}>{s.label}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

/** The white bar above a list: the search box and the date dropdown ("All" or one auction day, picked on the calendar). */
export function AuctioneerSearchBar({ value, onChange, date, onDate }: { value: string; onChange: (v: string) => void; date: string; onDate: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const now = new Date()
  const [shown, setShown] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 })
  const month = useDays(shown.year, shown.month)
  const badges = useMemo(() => Object.fromEntries((month.data ?? []).map((d) => [d.date, d.count])), [month.data])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", esc)
    }
  }, [open])

  const [y, m, d] = (date || "").split("-").map(Number)
  const start = date ? { year: y, month: m - 1, day: d } : { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() }

  return (
    <div className="mt-[18px] flex flex-col gap-[14px] rounded-[10px] bg-white p-[19px] sm:flex-row sm:items-center">
      <span className="relative block min-w-0 flex-1">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search Car, Lot ID, Chassis No, Bidder"
          aria-label="Search cars"
          className="h-[48px] w-full rounded-[10px] bg-[#f4f4f4] pl-[29px] pr-12 text-[16px] text-[#212123] outline-none placeholder:text-[#212123]"
        />
        <img src={searchIcon} alt="" className="pointer-events-none absolute right-[16px] top-1/2 -translate-y-1/2" />
      </span>

      <div ref={box} className="relative w-full sm:w-[230px] sm:shrink-0">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={`relative h-[48px] w-full cursor-pointer rounded-[10px] border bg-white pl-[56px] pr-10 text-left text-[16px] text-[#212123] outline-none transition-colors ${open ? "border-[#3d53a0]" : "border-[#d8d8d8]"}`}
        >
          <img src={calendarCheck} alt="" className="pointer-events-none absolute left-[19px] top-1/2 size-[22px] -translate-y-1/2" />
          {date ? fmtDay(date) : "All"}
          <img src={selectChevron} alt="" className={`pointer-events-none absolute right-[16px] top-1/2 -translate-y-1/2 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div role="dialog" aria-label="Auction calendar" className="absolute right-0 top-[calc(100%+8px)] z-40 w-[360px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[10px] border border-[#e6e6e6] bg-white shadow-[0_12px_32px_rgba(0,0,0,0.16)]">
            <button
              type="button"
              onClick={() => {
                onDate("")
                setOpen(false)
              }}
              className={`block w-full border-b border-[#e6e6e6] px-4 py-3 text-left text-[15px] hover:bg-[#f4f4f4] ${date ? "text-[#212123]" : "font-semibold text-[#3d53a0]"}`}
            >
              All dates
            </button>
            <AuctioneerCalendar
              initial={start}
              badges={badges}
              onViewChange={(year, mo) => setShown({ year, month: mo })}
              onPick={(day) => {
                onDate(day)
                setOpen(false)
              }}
            />
          </div>
        )}
      </div>
    </div>
  )
}

/** "14:30" → "2:30 PM" */
export const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}

/** The "Select Auction by date or time" banner with the ship photo. The date box opens the auction calendar (the days that have
 *  auctions carry their count); picking one of those days chooses it. */
export function AuctioneerDateBanner({ date, onDate, time = "", onTime, onLoad }: { date: string; onDate: (v: string) => void; time?: string; onTime?: (v: string) => void; onLoad: () => void }) {
  const [open, setOpen] = useState(false)
  const timeInput = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const now = new Date()
  const [shown, setShown] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 })
  const month = useDays(shown.year, shown.month)
  const badges = useMemo(() => Object.fromEntries((month.data ?? []).map((d) => [d.date, d.count])), [month.data])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", esc)
    }
  }, [open])

  const [y, m, d] = (date || "").split("-").map(Number)
  const start = date ? { year: y, month: m - 1, day: d } : { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() }

  return (
    <section className="relative mt-[18px] rounded-[10px] bg-white">
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[10px]">
        <img src={bannerShip} alt="" className="absolute inset-0 size-full object-cover object-right" />
        <div className="absolute inset-0 bg-white/85 sm:bg-transparent sm:bg-gradient-to-r sm:from-white sm:from-[21%] sm:to-white/0 sm:to-[95%]" />
      </div>
      <div className="relative flex flex-wrap items-center gap-4 p-[17px] lg:min-h-[110px]">
        <div className="flex min-w-[260px] flex-[1_1_300px] items-center gap-[14px]">
          <span className="flex size-[45px] shrink-0 items-center justify-center rounded-[7px] bg-[#3d53a0]/10">
            <img src={calendarPlus} alt="" className="size-[32px]" />
          </span>
          <div>
            <p className="text-[18px] font-medium leading-tight text-[#212529]">Select Auction by date or time</p>
            <p className="mt-[3px] text-[14px] leading-tight text-[#656565]">Choose a date/time to view list of cars receive bids</p>
          </div>
        </div>

        <div ref={box} className="relative w-full sm:w-[253px] sm:shrink-0">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={`relative h-[48px] w-full cursor-pointer rounded-[10px] border bg-white pl-[56px] pr-10 text-left text-[16px] outline-none transition-colors ${open ? "border-[#3d53a0]" : "border-[#d8d8d8]"} ${date ? "text-[#212123]" : "text-[#9898a2]"}`}
          >
            <img src={calendarCheck} alt="" className="pointer-events-none absolute left-[19px] top-1/2 size-[22px] -translate-y-1/2" />
            {date ? fmtDay(date) : "Select"}
            <img src={selectChevron} alt="" className={`pointer-events-none absolute right-[16px] top-1/2 -translate-y-1/2 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div role="dialog" aria-label="Auction calendar" className="absolute left-0 top-[calc(100%+8px)] z-40 w-full min-w-[300px] max-w-[360px] overflow-hidden rounded-[10px] border border-[#e6e6e6] shadow-[0_12px_32px_rgba(0,0,0,0.16)] sm:left-auto sm:right-0 sm:w-[360px]">
              <AuctioneerCalendar
                initial={start}
                badges={badges}
                onViewChange={(year, mo) => setShown({ year, month: mo })}
                onPick={(day) => {
                  if (!badges[day]) {
                    toast("There are no auctions on that day.", { duration: 2500 })
                    return
                  }
                  onDate(day)
                  setOpen(false)
                }}
              />
            </div>
          )}
        </div>

        {onTime && (
          <div className="relative w-full sm:w-[200px] sm:shrink-0">
            <Clock className="pointer-events-none absolute left-[19px] top-1/2 size-[22px] -translate-y-1/2 text-[#212123]" strokeWidth={1.6} />
            {/* looks like the Date box ("Time" + chevron); a click opens the browser's hour / minute picker */}
            <button
              type="button"
              disabled={!date}
              aria-label="Auction time (cars starting at or after)"
              onClick={() => {
                const el = timeInput.current
                if (!el) return
                try {
                  el.showPicker()
                } catch {
                  el.focus()
                }
              }}
              className={`relative h-[48px] w-full cursor-pointer rounded-[10px] border border-[#d8d8d8] bg-white pl-[56px] pr-10 text-left text-[16px] outline-none transition-colors focus:border-[#3d53a0] disabled:cursor-not-allowed disabled:bg-[#f4f4f4] ${time ? "text-[#212123]" : "text-[#9898a2]"}`}
            >
              {time ? fmtTime(time) : "Time"}
              <img src={selectChevron} alt="" className="pointer-events-none absolute right-[16px] top-1/2 -translate-y-1/2" />
            </button>
            <input ref={timeInput} type="time" value={time} onChange={(e) => onTime(e.target.value)} tabIndex={-1} aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-0 w-full opacity-0" />
            {time && (
              <button type="button" aria-label="Clear time" onClick={() => onTime("")} className="absolute right-[40px] top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-[#6b6b73] hover:bg-[#f1f1f3]">
                ×
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onLoad}
          className="flex h-[48px] w-full shrink-0 items-center justify-center gap-[10px] whitespace-nowrap rounded-[10px] bg-gradient-to-b from-[#5b7bec] from-[31%] to-[#3d53a0] text-[16px] font-semibold text-white transition-opacity hover:opacity-90 sm:w-[237px]"
        >
          <img src={refreshIcon} alt="" className="size-[24px]" />
          Load Auction Result
        </button>
      </div>
    </section>
  )
}

/** The "last 1 week / 1 month / ... / 2 years" filter above the dashboard cards (a dropdown in the same style as the date picker). */
export function AuctioneerRangeSelect({ value, onChange }: { value: number; onChange: (days: number) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const current = DASHBOARD_RANGES.find((r) => r.days === value) ?? DASHBOARD_RANGES[1]

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", esc)
    }
  }, [open])

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Show figures for"
        onClick={() => setOpen((o) => !o)}
        className={`relative h-[40px] min-w-[152px] cursor-pointer rounded-[10px] border bg-white pl-[40px] pr-10 text-left text-[14px] font-medium text-[#212123] outline-none transition-colors ${open ? "border-[#3d53a0]" : "border-[#d8d8d8]"}`}
      >
        <img src={calendarCheck} alt="" className="pointer-events-none absolute left-[13px] top-1/2 size-[18px] -translate-y-1/2" />
        {current.label}
        <img src={selectChevron} alt="" className={`pointer-events-none absolute right-[14px] top-1/2 -translate-y-1/2 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul role="listbox" className="absolute right-0 top-[calc(100%+6px)] z-40 w-full min-w-[152px] overflow-hidden rounded-[10px] border border-[#e6e6e6] bg-white py-1 shadow-[0_12px_32px_rgba(0,0,0,0.16)]">
          {DASHBOARD_RANGES.map((r) => {
            const on = r.days === value
            return (
              <li key={r.days} role="option" aria-selected={on}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(r.days)
                    setOpen(false)
                  }}
                  className={`block w-full cursor-pointer px-4 py-[9px] text-left text-[14px] transition-colors ${on ? "bg-[#3d53a0]/10 font-medium text-[#3d53a0]" : "text-[#212123] hover:bg-[#f4f4f4]"}`}
                >
                  {r.label}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** One count card: icon, coloured title, big number and a small note underneath. */
export function AuctioneerStatCard({
  kind,
  title,
  titleColor,
  value,
  note,
  noteColor,
  rest,
  restDark = false,
  arrow = false,
  to,
}: {
  /** Makes the whole card a link (the dashboard's cards open History / All Auctions). */
  to?: string
  kind: StatKey
  title: string
  titleColor: string
  value: number | string
  note: string
  noteColor: string
  rest: string
  restDark?: boolean
  arrow?: boolean
}) {
  const icon = STAT_ICON[kind]
  const navigate = useNavigate()
  return (
    <div
      className={`relative h-[135px] min-w-0 rounded-[10px] bg-white ${to ? "cursor-pointer transition-shadow hover:shadow-[0_4px_16px_rgba(0,0,0,0.10)]" : ""}`}
      {...(to ? { role: "link", tabIndex: 0, onClick: () => navigate(to), onKeyDown: (e: React.KeyboardEvent) => e.key === "Enter" && navigate(to) } : {})}
    >
      <img src={icon.src} alt="" style={{ width: icon.w, height: icon.h }} className="absolute left-[22px] top-[21px]" />
      <p className="absolute left-[64px] top-[18px] text-[20px] font-medium leading-tight" style={{ color: titleColor }}>
        {title}
      </p>
      <p className="absolute left-[64px] top-[46px] text-[24px] font-medium leading-tight text-black">{value}</p>
      <p className="absolute bottom-[14px] left-[22px] flex items-center text-[15px] font-medium text-[#656565]">
        {arrow && <img src={arrowUp} alt="" className="mr-[6px] -rotate-90" style={{ width: 9.5, height: 6.7 }} />}
        <span style={{ color: noteColor }}>{note}</span>
        <span className={`whitespace-pre ${restDark ? "text-[#212123]" : ""}`}>{rest}</span>
      </p>
    </div>
  )
}

// ── Car rows (All Auctions and Shipped Cars) ─────────────────────────────

export type AuctioneerRowCar = {
  no: number
  id: string
  year: number
  title: string
  chassis: string
  house: string
  bid: string
  bids: number
  bidder: string
  auctionDate: string
  photo?: string
}

/** The car picture with its #01 tag (a grey placeholder when the lot has no photo). */
function CarThumb({ no, photo }: { no: number; photo?: string }) {
  return (
    <div className="relative flex h-[100px] w-[130px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-gradient-to-br from-[#d9dde3] to-[#aeb4bf]">
      {photo ? <img src={photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : <CarFront className="size-[44px] text-white/80" strokeWidth={1.3} aria-hidden />}
      <span className="absolute left-[8px] top-[8px] rounded-[4px] bg-white px-[7px] py-[1px] text-[11px] font-bold leading-[16px] text-[#212123]">
        #{String(no).padStart(2, "0")}
      </span>
    </div>
  )
}

/** One car in a list: picture and name, highest bid, highest bidder, and a column for status and buttons (`children`). */
export function AuctioneerCarRow({ car, children, bidLabel = "Highest bid", bidderLabel = "Highest bidder" }: { car: AuctioneerRowCar; children: React.ReactNode; bidLabel?: string; bidderLabel?: string }) {
  return (
    <div className="grid grid-cols-2 gap-y-4 border-b border-[#e6e6e6] py-[26px] last:border-b-0 lg:grid-cols-[minmax(0,2.7fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.15fr)] lg:gap-y-0">
      <div className="col-span-2 flex min-w-0 items-center gap-[16px] lg:col-span-1 lg:pr-4">
        <CarThumb no={car.no} photo={car.photo} />
        <div className="min-w-0">
          <p className="text-[14px] text-[#656565]">{car.id} · {car.year}</p>
          <p className="text-[19px] font-semibold leading-tight text-[#212123]">{car.title}</p>
          <p className="mt-[3px] text-[14px] text-[#656565]">{car.chassis}</p>
          <span className="mt-[6px] inline-block rounded-[6px] border border-[#9898a2] bg-white px-[10px] text-[13px] leading-[22px] text-[#212123]">
            Auction: <b className="font-semibold">{car.house}</b>
          </span>
        </div>
      </div>

      <div className="min-w-0 lg:border-l lg:border-[#e6e6e6] lg:px-[20px]">
        <p className="text-[13px] text-[#656565]">{bidLabel}</p>
        <p className="mt-[6px] text-[22px] font-semibold leading-tight text-[#0088ff]">{car.bid}</p>
        <p className="mt-[8px] text-[13px] text-[#656565]">{car.bids} bids</p>
      </div>

      <div className="min-w-0 lg:border-l lg:border-[#e6e6e6] lg:px-[20px]">
        <p className="text-[13px] text-[#656565]">{bidderLabel}</p>
        <p className="mt-[6px] text-[24px] font-medium leading-tight text-[#212123]">{car.bidder}</p>
        <p className="mt-[8px] text-[13px] text-[#656565]">Actual auction: {car.auctionDate}</p>
      </div>

      <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-between gap-3 lg:col-span-1 lg:flex-col lg:items-stretch lg:justify-center lg:border-l lg:border-[#e6e6e6] lg:pl-[20px]">
        {children}
      </div>
    </div>
  )
}
