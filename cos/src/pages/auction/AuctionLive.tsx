import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { PRIORITY_MAKES } from "@/constants/priorityMakes"
import { useNavigate, useSearchParams } from "react-router-dom"
import { CalendarDays, ChevronDown, Pencil, X } from "lucide-react"
import FigIcon from "@/components/layout/auction-view/FigIcon"
import tabAll from "@/assets/auction/t-all.svg"
import tabNew from "@/assets/auction/t-new.svg"
import tabFav from "@/assets/auction/t-fav.svg"
import tabBids from "@/assets/auction/t-bids.svg"
import tabCancelCar from "@/assets/auction/t-cancel-car.svg"
import tabCancelX from "@/assets/auction/t-cancel-x.svg"
import tabFlag from "@/assets/auction/t-flag.svg"
import tabAward from "@/assets/auction/t-award.svg"
import sortArrow from "@/assets/auction/th-sort.svg"
import checkMark from "@/assets/auction/s-check.svg"
import heartOutline from "@/assets/auction/row-heart.svg"
import heartFilled from "@/assets/auction/row-heart-filled.svg"
import { useBidInfo, useMyLotIds, useToggleFavourite, type BidInfo } from "@/api/auctionBids"
import {
  useLotSearch,
  useLotsByIds,
  useMakes,
  useModels,
  useSearchOptions,
  useTabCounts,
  type AuctionLot,
  type LotFilters,
  type LotScope,
} from "@/api/japanAuction"
import { useLotNav } from "@/store/lotNav"
import { PhotoViewer } from "@/components/ui/GalleryModal"
import { RowBidEditor } from "./BidDialogs"
import { DASH, numberOr, textOr } from "@/lib/auctionFormat"
import { staffColor, staffStatus } from "@/lib/bidStatus"

type Lot = AuctionLot

// minmax(0, …) keeps every column at its share whatever its content, so the header and the rows always line up.
export const GRID =
  "grid-cols-[minmax(0,176fr)_minmax(0,85fr)_minmax(0,160fr)_minmax(0,149fr)_minmax(0,169fr)_minmax(0,168fr)_minmax(0,68fr)_minmax(0,127fr)_minmax(0,135fr)_minmax(0,112fr)_minmax(0,132fr)_minmax(0,113fr)_minmax(0,81fr)] [&>*]:min-w-0"

// the Sales Statistics list: the same columns without Chassis ID, Lot number and Bidding CD / CT
const SOLD_GRID =
  "grid-cols-[minmax(0,190fr)_minmax(0,170fr)_minmax(0,180fr)_minmax(0,190fr)_minmax(0,70fr)_minmax(0,150fr)_minmax(0,125fr)_minmax(0,140fr)_minmax(0,120fr)_minmax(0,81fr)] [&>*]:min-w-0"

const number = (n: number) => n.toLocaleString("en-US")
const yen = (n: number) => `${number(n)} ¥`
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())

// "2026-11-07 09:30:00" → "07.11.2026" / "9.30am"
const dayOf = (s: string) => s.slice(0, 10).split("-").reverse().join(".")
const clockOf = (s: string) => {
  const [h, m] = s.slice(11, 16).split(":").map(Number)
  return `${h % 12 || 12}.${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`
}
const dateOf = (l: Lot) => dayOf(l.auction_date)
const timeOf = (l: Lot) => clockOf(l.auction_date)
// when bidding on our site ends (the auction's start minus 8 hours by default): the "Biding CD / Bidding CT" columns
const bidDateOf = (l: Lot) => (l.bid_close ? dayOf(l.bid_close) : DASH)
const bidTimeOf = (l: Lot) => (l.bid_close ? clockOf(l.bid_close) : DASH)

// "MAZDA EUNOS ROADSTER 1993 black": make, model, registration year and colour (the same text as the lot page's Model column)
const modelText = (l: Lot) => `${`${textOr(l.make)} ${textOr(l.model)}`.toUpperCase()} ${numberOr(l.year)} ${textOr(l.color).toLowerCase()}`

// The auction service only gives a price once a lot is closed (its hammer price).
const currentBid = (l: Lot) => (l.status === "Closed" ? l.finish_price : 0)

// ── Search panel ─────────────────────────────────────────────────────────
const scrollThin =
  "[&::-webkit-scrollbar]:w-[6px] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#f0652e] [&::-webkit-scrollbar-track]:bg-transparent"

function Checkbox({ checked }: { checked: boolean }) {
  return (
    <span
      className={`mt-px flex size-[11px] shrink-0 items-center justify-center rounded-[2.4px] ${
        checked ? "bg-[#f0652e]" : "border-[1.2px] border-[#d9d9d9]"
      }`}
    >
      {checked && <img src={checkMark} alt="" className="block w-[6.5px]" />}
    </span>
  )
}

// Type a letter (or a few quickly) with a list focused and it jumps to the first entry starting with those characters, and
// focuses it. Used by every list in the Search Vehicle panel.
const typed = new WeakMap<HTMLElement, { text: string; at: number }>()
function typeAhead(e: React.KeyboardEvent<HTMLElement>) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === " ") return
  const list = e.currentTarget
  const key = e.key.toLowerCase()
  const now = Date.now()
  const last = typed.get(list)
  // the same letter again and again walks through every entry starting with that letter (and wraps round at the end)
  const repeat = !!last && last.text === key.repeat(last.text.length)
  const text = repeat ? key : ((last && now - last.at < 800 ? last.text : "") + key)
  typed.set(list, { text: repeat ? last!.text + key : text, at: now })
  const items = Array.from(list.querySelectorAll("li")).filter((li) => li.querySelector("button"))
  const starts = items.filter((li) => (li.textContent ?? "").trim().toLowerCase().startsWith(text))
  if (!starts.length) return
  let hit = starts[0]
  if (repeat) {
    const at = starts.findIndex((li) => li.contains(document.activeElement))
    hit = starts[(at + 1) % starts.length]
  }
  e.preventDefault()
  list.scrollTop += hit.getBoundingClientRect().top - list.getBoundingClientRect().top
  hit.querySelector("button")?.focus({ preventScroll: true })
}

function CheckGroup({
  title,
  options,
  selected,
  onToggle,
  className = "",
  scroll = false,
}: {
  title: string
  options: { value: string; label?: string }[]
  selected: string[]
  onToggle: (v: string) => void
  className?: string
  scroll?: boolean
}) {
  return (
    <div className={`flex min-h-0 flex-col rounded-[10px] bg-[#eceef0]/40 px-4 pb-3 pt-[13px] ${className}`}>
      <p className="mb-1.5 text-[14px] font-medium leading-[30px] text-[#2e2e2e]">{title}</p>
      <ul onKeyDown={typeAhead} className={`min-h-0 flex-1 space-y-[9px] ${scroll ? `overflow-y-auto overflow-x-hidden ${scrollThin}` : ""}`}>
        {options.map((o) => (
          <li key={o.value}>
            <button
              type="button"
              onClick={() => onToggle(o.value)}
              className="flex w-full items-start gap-[10px] text-left text-[14px] leading-[13px] text-[#2e2e2e] outline-none focus-visible:text-[#f0652e]"
            >
              <Checkbox checked={selected.includes(o.value)} />
              <span className="min-w-0 break-words">{o.label ?? o.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// every registration year, newest first: the choices of the Year dropdowns
export const YEAR_OPTIONS = Array.from({ length: new Date().getFullYear() + 1 - 1960 + 1 }, (_, i) => String(new Date().getFullYear() + 1 - i))

// `options` turns the two boxes into dropdowns (Year); without it they are free number boxes (Mileage, cc).
export function RangeField({ label, from, to, onFrom, onTo, options }: { label: string; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void; options?: string[] }) {
  const cls =
    "h-[48px] w-full min-w-0 rounded-[10px] border border-[#d8d8d8] bg-white px-4 text-[14px] text-[#2e2e2e] outline-none placeholder:text-[#2e2e2e] focus:border-[#f0652e]"
  const dropdown = (value: string, onChange: (v: string) => void, placeholder: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${cls} cursor-pointer ${value ? "" : "text-[#2e2e2e]"}`}>
      <option value="">{placeholder}</option>
      {options!.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  )
  return (
    <div>
      <p className="mb-[5px] text-[18px] font-medium text-[#212123]">{label}</p>
      <div className="grid grid-cols-2 gap-[10px]">
        {options ? (
          <>
            {dropdown(from, onFrom, "From")}
            {dropdown(to, onTo, "To")}
          </>
        ) : (
          <>
            <input inputMode="numeric" value={from} onChange={(e) => onFrom(e.target.value.replace(/\D/g, ""))} placeholder="From" className={cls} />
            <input inputMode="numeric" value={to} onChange={(e) => onTo(e.target.value.replace(/\D/g, ""))} placeholder="To" className={cls} />
          </>
        )}
      </div>
    </div>
  )
}

type Filters = LotFilters

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

// The panel lays itself out by its own width (not the screen's), because the menu on the left and the page scale
// change how much room it really has: four columns when there is plenty, three columns with Requirements on its
// own row underneath when there is less, and one column on phones.
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

// Cars by Make, Model and Requirements apply the moment they are clicked (`onInstant`); the Specifications fields (lot number,
// year, mileage, cc) are only applied by the Search button (`onSearch`).
// The design has Cars by Make, Model, Specifications and Requirements in ONE row, so the 4-column layout is used from a
// panel width of 800px (every laptop); only a narrower panel (a tablet) stacks them.
const WIDE_FROM = 800

function SearchPanel({ draft, setDraft, onInstant, onSearch }: { draft: Filters; setDraft: (f: Filters) => void; onInstant: (patch: Partial<Filters>) => void; onSearch: () => void }) {
  const [open, setOpen] = useState(true) // starts open; collapses every column below its header
  const [box, width] = useWidth<HTMLElement>()
  const mode: "wide" | "mid" | "narrow" = width >= WIDE_FROM ? "wide" : width >= 800 ? "mid" : "narrow"
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setDraft({ ...draft, [k]: v })

  const { data: makeList = [] } = useMakes()
  const { data: modelList = [] } = useModels(draft.make)
  const { data: options } = useSearchOptions(draft.make, draft.model)

  // same approach as the website's make filters: the popular makes first, a divider line, then the full list of makes A to Z
  const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "")
  const allMakes = makeList.map((m) => m.name.toUpperCase())
  const topMakes = PRIORITY_MAKES.flatMap((name) => allMakes.filter((m) => squash(m) === squash(name)))
  const fullMakes = [...allMakes].sort((a, b) => a.localeCompare(b))
  const models: [string, number][] = modelList.map((m) => [m.name.toUpperCase(), m.count])
  const chassis = (options?.chassis ?? []).map((c) => ({ value: c.value, label: `${c.label} (${c.count})` }))
  const conditions = options?.conditions ?? []
  const houses = options?.auctions ?? []
  const colours = options?.colours ?? []
  const gearboxes = options?.gearboxes ?? []

  const colHead = "flex h-[55px] items-center px-[22px] text-[18px] font-medium text-[#212123]"
  const listItem = "block w-full text-left text-[14px] leading-[29px] text-[#2e2e2e] outline-none hover:text-[#f0652e] focus-visible:text-[#f0652e]"

  return (
    <section ref={box} className="overflow-hidden rounded-[10px] bg-white">
      <h2 className="px-[18px] pb-[18px] pt-[13px] text-[24px] font-medium leading-[29px] text-[#212123]">Search Vehicle</h2>

      <div
        className={`grid border-t border-[#eceef0] ${
          mode === "wide" ? "grid-cols-[minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.7fr)]" : mode === "mid" ? "grid-cols-3" : "grid-cols-1"
        }`}
      >
        {/* Cars by Make */}
        <div className={`border-[#eceef0] ${mode === "narrow" ? "border-b" : "border-r"}`}>
          <div className={`${colHead} bg-[#eceef0]/50`}>Cars by Make</div>
          {open && <ul onKeyDown={typeAhead} className={`mx-[22px] my-[30px] h-[413px] overflow-y-auto pr-5 ${scrollThin}`}>
            {["Any", ...topMakes, "", ...fullMakes].map((m, i) =>
              m === "" ? (
                <li key="divider" aria-hidden className="my-[10px] border-t border-[#d8d8d8]" />
              ) : (
                <li key={`${m}-${i}`}>
                  <button
                    type="button"
                    onClick={() => onInstant({ make: m, model: "", chassis: [] })}
                    className={`${listItem} ${draft.make === m ? "!text-[#f0652e]" : ""}`}
                  >
                    {m === "Any" ? "All" : m}
                  </button>
                </li>
              )
            )}
          </ul>}
        </div>

        {/* Model */}
        <div className={`border-[#eceef0] ${mode === "narrow" ? "border-b" : "border-r"}`}>
          <div className={`${colHead} bg-[#eceef0]/50`}>Model</div>
          {open && <ul onKeyDown={typeAhead} className={`mx-[22px] my-[30px] h-[413px] overflow-y-auto pr-5 ${scrollThin}`}>
            {draft.make === "Any" && <li className="text-[14px] leading-[29px] text-[#9898a2]">Choose a make first</li>}
            {models.map(([name, n]) => (
              <li key={name}>
                <button
                  type="button"
                  onClick={() => onInstant({ model: draft.model === name ? "" : name, chassis: [] })}
                  className={listItem}
                >
                  <span className={draft.model === name ? "text-[#f0652e]" : ""}>{name}</span> ({n})
                </button>
              </li>
            ))}
          </ul>}
        </div>

        {/* Specifications */}
        <div className={`border-[#eceef0] ${mode === "wide" ? "border-r" : mode === "narrow" ? "border-b" : ""}`}>
          <div className={`${colHead} bg-[#eceef0]/50`}>Specifications</div>
          {open && <div className="space-y-[18px] px-[22px] pb-[22px] pt-[22px]">
            <div>
              <p className="mb-[5px] text-[18px] font-medium text-[#212123]">Lot Number</p>
              <input
                value={draft.lotNumber}
                onChange={(e) => set("lotNumber", e.target.value)}
                placeholder="1234AFSS"
                className="h-[48px] w-full rounded-[10px] border border-[#d8d8d8] bg-white px-4 text-[14px] text-[#2e2e2e] outline-none placeholder:text-[#2e2e2e] focus:border-[#f0652e]"
              />
            </div>
            <RangeField label="Year" from={draft.yearFrom} to={draft.yearTo} onFrom={(v) => set("yearFrom", v)} onTo={(v) => set("yearTo", v)} options={YEAR_OPTIONS} />
            <RangeField label="Mileage" from={draft.mileageFrom} to={draft.mileageTo} onFrom={(v) => set("mileageFrom", v)} onTo={(v) => set("mileageTo", v)} />
            <RangeField label="V, cc" from={draft.ccFrom} to={draft.ccTo} onFrom={(v) => set("ccFrom", v)} onTo={(v) => set("ccTo", v)} />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onSearch}
                className="h-[47px] w-[106px] rounded-[10px] bg-[#f0652e] text-[18px] font-medium text-white transition-colors hover:bg-[#d9561f]"
              >
                Search
              </button>
            </div>
          </div>}
        </div>

        {/* Requirements */}
        <div className={mode === "mid" ? "col-span-3 border-t border-[#eceef0]" : ""}>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className={`${colHead} w-full justify-between bg-[#eceef0]/50`}
          >
            Requirements
            <ChevronDown className={`size-5 transition-transform ${open ? "" : "-rotate-90"}`} />
          </button>
          {open && (
            <div className={`grid gap-[10px] p-[10px] ${mode === "narrow" ? (width >= 460 ? "grid-cols-2" : "grid-cols-1") : "grid-cols-3"}`}>
              <CheckGroup title="Chassis ID" options={chassis} selected={draft.chassis} onToggle={(v) => onInstant({ chassis: toggle(draft.chassis, v) })} className="h-[210px]" scroll />
              <CheckGroup title="Condition" options={conditions.map((c) => ({ value: c }))} selected={draft.condition} onToggle={(v) => onInstant({ condition: toggle(draft.condition, v) })} className="h-[210px]" scroll />
              <CheckGroup title="Auction" options={houses.map((h) => ({ value: h }))} selected={draft.auction} onToggle={(v) => onInstant({ auction: toggle(draft.auction, v) })} className="h-[210px]" scroll />
              <CheckGroup title="Colours" options={colours.map((c) => ({ value: c.value, label: titleCase(c.label) }))} selected={draft.colours} onToggle={(v) => onInstant({ colours: toggle(draft.colours, v) })} className="h-[200px]" scroll />
              <CheckGroup title="Status" options={[{ value: "not sold", label: "Not Sold" }, { value: "sold", label: "Sold" }]} selected={draft.status} onToggle={(v) => onInstant({ status: toggle(draft.status, v) })} className="h-[200px]" scroll />
              <CheckGroup title="Gearbox" options={gearboxes.map((g) => ({ value: g.value, label: g.label }))} selected={draft.gearbox} onToggle={(v) => onInstant({ gearbox: toggle(draft.gearbox, v) })} className="h-[200px]" scroll />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// ── Results ──────────────────────────────────────────────────────────────
type TabKey = "all" | "new" | "fav" | "bids" | "cancelled" | "finished" | "won"

const SORTS = [
  { value: "date-asc", label: "Auction date", by: (a: Lot, b: Lot) => a.auction_date.localeCompare(b.auction_date) },
  { value: "price-asc", label: "Lowest Price", by: (a: Lot, b: Lot) => a.estimated_price - b.estimated_price },
  { value: "price-desc", label: "Highest Price", by: (a: Lot, b: Lot) => b.estimated_price - a.estimated_price },
  { value: "year-desc", label: "Newest Year", by: (a: Lot, b: Lot) => b.year - a.year },
  { value: "mileage-asc", label: "Lowest Mileage", by: (a: Lot, b: Lot) => a.mileage - b.mileage },
] as const

const Tiny = ({ inset, className, children }: { inset: string; className: string; children: React.ReactNode }) => (
  <span className={`relative block shrink-0 ${className}`}>
    <span className="absolute" style={{ inset }}>{children}</span>
  </span>
)

const TAB_ICON: Record<TabKey, React.ReactNode> = {
  all: <FigIcon src={tabAll} size={18} inset="12.5% 8.33%" pad="-5.56% -5%" flipY />,
  new: <FigIcon src={tabNew} size={18} inset="12.5% 8.33%" pad="-5.56% -5%" flipY />,
  fav: (
    <Tiny inset="-5.36% -5%" className="h-[14px] w-[15px]">
      <img src={tabFav} alt="" className="block size-full max-w-none" />
    </Tiny>
  ),
  bids: <FigIcon src={tabBids} size={24} inset="8.33%" pad="-3.75%" />,
  cancelled: (
    <span className="relative block h-[25px] w-[23.4px] shrink-0">
      <span className="absolute left-0 top-[5.65px]">
        <FigIcon src={tabCancelCar} size={19.35} inset="12.5% 8.33%" pad="-5.16% -4.65%" flipY />
      </span>
      <span className="absolute left-[13.7px] top-0">
        <FigIcon src={tabCancelX} size={9.68} inset="10.42%" pad="-9.79%" />
      </span>
    </span>
  ),
  finished: <FigIcon src={tabFlag} size={24} inset="8.33% 12.5%" pad="-3.75% -4.17%" />,
  won: <FigIcon src={tabAward} size={24} inset="8.33% 25%" pad="-3.75% -6.26%" />,
}

// One line of a table cell: a long value is cut with "…" (the full text is in the tooltip) instead of widening the column or the row.
const Line = ({ children, pre = false }: { children: string; pre?: boolean }) => (
  <span className="block truncate" style={pre ? { whiteSpace: "pre" } : undefined} title={children}>
    {children}
  </span>
)

const TH = ({ children, sortable = false }: { children: React.ReactNode; sortable?: boolean }) => (
  <span className="flex items-center gap-[9px]">
    {children}
    {sortable && <img src={sortArrow} alt="" className="block h-[7.6px] w-[9.9px]" />}
  </span>
)

// The column titles above a results list (also used by the lot page's Previous Listings).
// `sold` is the Sales Statistics list: the Status / My Bid column becomes the price the car sold at.
export function ResultsHeader({ staff = false, sold = false }: { staff?: boolean; sold?: boolean }) {
  return (
      <div className={`grid ${sold ? SOLD_GRID : GRID} items-start bg-[#eceef0]/50 py-[14px] text-[13px] font-medium leading-[20px] text-[#212123]`}>
        <span className="pl-[10px]">Photo</span>
        {!sold && (
          <span className="pr-2">
            Lot
            <br />
            number
          </span>
        )}
        {sold ? (
          <span className="pr-2">
            Starting Price
            <br />
            Sold price
          </span>
        ) : (
          <div>
            <TH sortable>Status</TH>
            {!staff && <TH sortable>My Bid</TH>}
          </div>
        )}
        {!sold && (
          <div>
            <TH sortable>Biding CD</TH>
            <TH sortable>Bidding CT</TH>
          </div>
        )}
        <div>
          <TH sortable>Auction date</TH>
          <TH sortable>Auction House</TH>
        </div>
        <span className="pr-2">
          Model
          <br />
          Registration year
        </span>
        <span>Year</span>
        {!sold && (
          <span>
            Chassis
            <br />
            ID
          </span>
        )}
        <div>
          <TH sortable>Engine CC</TH>
          <TH sortable>Equipment</TH>
        </div>
        <span className="pr-3">
          Mileage
          <br />
          Condition
        </span>
        <div>
          <TH sortable>Last Bid</TH>
          <TH sortable>Sold</TH>
        </div>
        <span>
          Average
          <br />
          price
        </span>
        <span className="pl-[8px]">
          {!staff && (
            <>
              Add to
              <br />
              Fav
            </>
          )}
        </span>
      </div>
  )
}

// `auctioneer` is the Auctioneer's view of the same row: no favourites, and it opens the Auctioneer's own car page.
export function ResultsRow({ lot, fav, info, onFav, onOpen, auctioneer = false, sold = false }: { lot: Lot; fav: boolean; info?: BidInfo; onFav: () => void; onOpen: () => void; auctioneer?: boolean; sold?: boolean }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  // the car's first picture, then its auction sheet
  // second place: the auction sheet, or the car's second picture when it has no sheet
  const pics = [lot.photos[0], lot.auction_sheet ?? lot.photos[1]].filter((p): p is NonNullable<typeof p> => !!p)
  const open = () => {
    onOpen()
    navigate(`${auctioneer ? "/auctioneer" : "/auction"}/lots/${lot.lot_id}`)
  }
  const closed = lot.status !== "Upcoming" // bidding is only open before the auction starts
  const mine = info?.mine ?? null
  // blue = the user's own bid · orange = the final price, or the highest bid of another user when it beats theirs
  const higher = info && info.top_other > (mine?.amount ?? 0) ? info.top_other : 0
  const orange = currentBid(lot) || higher
  const locked = !!mine && !closed && !mine.can_change // the bid is with the agent now
  const staff = staffStatus(mine) // a status our team set on the bid replaces the auction's status
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && open()}
      className={`grid ${sold ? SOLD_GRID : GRID} cursor-pointer items-start border-b border-transparent py-[2.5px] text-[13px] leading-[22px] text-[#212123] transition-colors hover:bg-[#e6f2fc]`}
    >
      <div className="flex min-w-0 gap-[4px] pl-[10px] pr-[8px]">
        {pics.map((p, i) => (
          <button
            key={i}
            type="button"
            aria-label="View photo"
            onClick={(e) => {
              e.stopPropagation()
              setViewing(i)
            }}
            className="h-[60px] min-w-0 max-w-[76px] flex-1 basis-0 cursor-zoom-in"
          >
            <img
              src={p.medium}
              alt={i === 1 && lot.auction_sheet ? "Auction sheet" : `${lot.make} ${lot.model}`}
              loading="lazy"
              className={`size-full rounded-[2px] ${i === 1 && lot.auction_sheet ? "border border-[#e3e3e3] bg-white object-contain" : "bg-[#eceef0] object-cover"}`}
            />
          </button>
        ))}
        {viewing !== null && <PhotoViewer photos={pics.map((p) => p.big)} start={viewing} onClose={() => setViewing(null)} />}
      </div>
      {!sold && <p className="pt-[8px]">{lot.lot_number}</p>}
      {sold ? (
        <div className="pt-[8px]">
          <p>{lot.start_price ? yen(lot.start_price) : DASH}</p>
          <p className="font-medium text-[#f0652e]">{lot.finish_price ? yen(lot.finish_price) : DASH}</p>
        </div>
      ) : (
      <div className="pt-[5px] font-medium">
        <p className={staff ? staffColor(staff) : locked ? "text-[#ff2d55]" : closed || !lot.bidding_open ? "font-normal text-[#9898a2]" : "text-[#34c759]"}>
          {staff ?? (locked ? "Lock" : lot.status === "Cancelled" ? "Cancelled" : closed ? "Closed" : lot.bidding_open ? "Ongoing" : "Bids closed")}
        </p>
        {mine && (
          <p className="flex items-center gap-2 text-[#08f]">
            {yen(mine.amount)}
            {mine.can_change && (
              <button
                type="button"
                aria-label="Edit your bid"
                onClick={(e) => {
                  e.stopPropagation()
                  setEditing(true)
                }}
                className="flex size-[22px] items-center justify-center rounded-full bg-white shadow-sm hover:bg-[#eef3ff]"
              >
                <Pencil className="size-[13px] text-[#212123]" />
              </button>
            )}
          </p>
        )}
        {editing && mine && <RowBidEditor lotId={lot.lot_id} bid={mine} onClose={() => setEditing(false)} />}
        {(orange || !mine) && <p className="text-[#f0652e]">{orange ? yen(orange) : "-"}</p>}
      </div>
      )}
      {!sold && (
        <p className="pt-[8px]">
          {bidDateOf(lot)}
          <br />
          {bidTimeOf(lot)}
        </p>
      )}
      <div className="pt-[8px]">
        <Line>{dateOf(lot)}</Line>
        <span className="block text-[#f0652e]">{timeOf(lot)}</span>
        <Line>{lot.auction_house || DASH}</Line>
      </div>
      <p className="line-clamp-2 break-words pr-2 pt-[8px]" title={modelText(lot)}>
        {modelText(lot)}
      </p>
      <p className="pt-[8px]">{lot.year || DASH}</p>
      {!sold && (
        <div className="pt-[8px]">
          <Line>{textOr(lot.body)}</Line>
          <Line>{`${textOr(lot.grade)} ${textOr(lot.drive)}`}</Line>
        </div>
      )}
      <div className="pt-[8px]">
        <Line pre>{`${textOr(lot.transmission)}  ${lot.engine_cc ? `${lot.engine_cc} cc` : DASH}`}</Line>
        <Line>{textOr(lot.color).toUpperCase()}</Line>
      </div>
      <div className="pt-[8px]">
        <Line>{`${number(lot.mileage)} km`}</Line>
        <Line>{textOr(lot.rate)}</Line>
      </div>
      <div className="pt-[5px]">
        <p>{closed && lot.finish_price ? `¥${number(lot.finish_price)}` : DASH}</p>
      </div>
      <p className="pt-[5px] font-medium text-[#f0652e]">{lot.estimated_price ? yen(lot.estimated_price) : "-"}</p>
      <div className="pl-[14px] pt-[8px]">
        {!auctioneer && (
          <button type="button" onClick={(e) => { e.stopPropagation(); onFav() }} aria-pressed={fav} aria-label={fav ? "Remove from favourites" : "Add to favourites"}>
            {fav ? (
              <img src={heartFilled} alt="" className="block h-[14px] w-[15px]" />
            ) : (
              <img src={heartOutline} alt="" className="block h-[15.5px] w-[16.5px]" />
            )}
          </button>
        )}
      </div>
    </div>
  )
}

const EMPTY: Filters = {
  q: "",
  date: "",
  make: "Any",
  model: "",
  lotNumber: "",
  yearFrom: "",
  yearTo: "",
  mileageFrom: "",
  mileageTo: "",
  ccFrom: "",
  ccTo: "",
  chassis: [],
  condition: [],
  auction: [],
  colours: [],
  status: [],
  gearbox: [],
}

export default function AuctionLive() {
  const [params] = useSearchParams()
  const q = params.get("q") ?? ""
  const initial: Filters = { ...EMPTY, q, make: params.get("make")?.toUpperCase() ?? "Any" }

  const [draft, setDraft] = useState<Filters>(initial)
  const [applied, setApplied] = useState<Filters>(initial)
  const [tab, setTab] = useState<TabKey>("all")
  const sort = SORTS[0].value // always by auction date; the date picker above the table narrows the list
  const setLotIds = useLotNav((s) => s.setIds)

  // A new search from the header box (?q=) replaces the typed one.
  const [prevQ, setPrevQ] = useState(q)
  if (q !== prevQ) {
    setPrevQ(q)
    setDraft((d) => ({ ...d, q }))
    setApplied((a) => ({ ...a, q }))
  }

  const serverScope: LotScope | null = tab === "all" || tab === "new" || tab === "finished" || tab === "cancelled" ? tab : null
  const search = useLotSearch(applied, serverScope ?? "all", sort, serverScope !== null)
  const counts = useTabCounts(applied)

  // The user's own bids and favourites (saved on our server, only the lot IDs); their lots are fetched by ID.
  const mine = useMyLotIds()
  const bidIds = mine.data?.bids
  const favIds = mine.data?.favourites
  const bidLots = useLotsByIds(bidIds ?? [], !!bidIds?.length)
  const favLots = useLotsByIds(favIds ?? [], tab === "fav" && !!favIds?.length)
  const favSet = useMemo(() => new Set(favIds), [favIds])
  const bidSet = useMemo(() => new Set(bidIds), [bidIds])
  const toggleFav = useToggleFavourite()

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.data?.all ?? 0 },
    { key: "new", label: "Newly Listed", count: counts.data?.new ?? 0 },
    { key: "fav", label: "My Favorites", count: favIds?.length ?? 0 },
    { key: "bids", label: "My Bids", count: bidIds?.length ?? 0 },
    { key: "cancelled", label: "Cancelled", count: counts.data?.cancelled ?? 0 },
    { key: "finished", label: "Closed", count: counts.data?.finished ?? 0 },
    { key: "won", label: "Won", count: 0 },
  ]

  const found = useMemo(() => search.data?.pages.flatMap((p) => p.lots) ?? [], [search.data])
  // In "All" without a search, the lots the user bid on come first.
  const pinBids = tab === "all" && JSON.stringify(applied) === JSON.stringify(EMPTY)

  const rows: Lot[] = useMemo(() => {
    const by = SORTS.find((x) => x.value === sort)!.by
    // the fetched lots may be a moment behind the saved IDs, so only lots still in the list are shown (a removed favourite leaves at once)
    const pinned = (bidLots.data ?? []).filter((l) => bidSet.has(l.lot_id))
    const onDay = (l: Lot) => !applied.date || l.auction_date.startsWith(applied.date)
    if (tab === "bids") return pinned.filter(onDay).sort(by)
    if (tab === "fav") return (favLots.data ?? []).filter((l) => favSet.has(l.lot_id) && onDay(l)).sort(by)
    if (!serverScope) return []
    if (!pinBids) return found
    const ids = new Set(pinned.map((l) => l.lot_id))
    return [...pinned, ...found.filter((l) => !ids.has(l.lot_id))]
  }, [tab, serverScope, pinBids, found, bidLots.data, favLots.data, bidSet, favSet, sort, applied.date])

  // the next page loads by itself when the list is scrolled near its end
  const endRef = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = search
  useEffect(() => {
    const el = endRef.current
    if (!el || !serverScope || !hasNextPage || isFetchingNextPage) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) fetchNextPage()
    }, { rootMargin: "600px" })
    io.observe(el)
    return () => io.disconnect()
  }, [serverScope, hasNextPage, isFetchingNextPage, fetchNextPage, found.length])

  const rowIds = useMemo(() => rows.map((r) => r.lot_id), [rows])
  const bidInfo = useBidInfo(rowIds, 30 * 1000) // new bids (yours and higher ones from others) show up within 30 seconds, without a refresh

  const title = [counts.data?.all ?? "", applied.make !== "Any" ? titleCase(applied.make) : "Vehicles", applied.model]
    .filter((p) => p !== "")
    .join(" ")

  const onSearch = () => {
    setApplied(draft)
    setTab("all")
  }

  // make / model / requirement changes take effect at once; what is typed in Specifications and not searched yet stays as it is
  const onInstant = (patch: Partial<Filters>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setApplied((a) => ({ ...a, ...patch }))
    setTab("all")
  }

  return (
    <div className="mx-auto w-full max-w-none space-y-[17px]">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Japan Auction</h1>

      <SearchPanel draft={draft} setDraft={setDraft} onInstant={onInstant} onSearch={onSearch} />

      <section className="overflow-hidden rounded-[10px] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 pb-4 pt-[20px]">
          <h2 className="text-[24px] font-medium leading-[29px] text-[#212123]">{title}</h2>
          <label className="flex items-center gap-[14px] text-[14px] font-medium text-[#212123]">
            Auction date
            <span className="relative block">
              <input
                type="date"
                value={applied.date ?? ""}
                onChange={(e) => {
                  const date = e.target.value
                  setDraft((d) => ({ ...d, date }))
                  setApplied((a) => ({ ...a, date }))
                }}
                className="h-[48px] w-[190px] rounded-[10px] border border-[#d8d8d8] bg-white pl-[19px] pr-14 text-[14px] font-normal text-[#2e2e2e] outline-none focus:border-[#f0652e] [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-[14px] [&::-webkit-calendar-picker-indicator]:h-5 [&::-webkit-calendar-picker-indicator]:w-5 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
              />
              <CalendarDays className="pointer-events-none absolute right-[14px] top-1/2 size-5 -translate-y-1/2" />
              {applied.date && (
                <button
                  type="button"
                  aria-label="Clear date"
                  onClick={() => {
                    setDraft((d) => ({ ...d, date: "" }))
                    setApplied((a) => ({ ...a, date: "" }))
                  }}
                  className="absolute right-[40px] top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-[#6b6b73] hover:bg-[#f1f1f3]"
                >
                  <X className="size-4" />
                </button>
              )}
            </span>
          </label>
        </div>

        <div className="flex gap-[6px] overflow-x-auto px-6 pb-[16px] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex shrink-0 items-center gap-[8px] whitespace-nowrap rounded-[6px] border px-3 py-[8px] text-[14px] font-medium text-[#212123] ${
                tab === t.key ? "border-[#9898a2]" : "border-transparent"
              }`}
            >
              {TAB_ICON[t.key]}
              <span>
                {t.label} <span className="text-[#9898a2]">({t.count})</span>
              </span>
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[1140px]">
            <ResultsHeader />

            {rows.map((lot) => (
              <ResultsRow
                key={lot.lot_id}
                lot={lot}
                fav={favSet.has(lot.lot_id)}
                info={bidInfo.data?.[lot.lot_id]}
                onFav={() => toggleFav.mutate(lot.lot_id)}
                onOpen={() => setLotIds(rows.map((r) => r.lot_id))}
              />
            ))}

            {serverScope && search.isLoading && <p className="py-16 text-center text-[14px] text-[#9898a2]">Loading vehicles…</p>}
            {serverScope && search.isError && (
              <p className="py-16 text-center text-[14px] text-[#ff2d55]">{(search.error as Error).message}</p>
            )}
            {((tab === "bids" && bidLots.isLoading) || (tab === "fav" && favLots.isLoading)) && (
              <p className="py-16 text-center text-[14px] text-[#9898a2]">Loading vehicles…</p>
            )}
            {((tab === "bids" && bidLots.isError) || (tab === "fav" && favLots.isError)) && (
              <p className="py-16 text-center text-[14px] text-[#ff2d55]">
                {((tab === "bids" ? bidLots.error : favLots.error) as Error).message}
              </p>
            )}
            {!search.isLoading && !search.isError && rows.length === 0 && !bidLots.isLoading && !favLots.isLoading && !bidLots.isError && !favLots.isError && (
              <p className="py-16 text-center text-[14px] text-[#9898a2]">No vehicles match your search</p>
            )}
          </div>
        </div>

        {serverScope && search.hasNextPage && (
          <div ref={endRef} className="py-5 text-center text-[14px] text-[#9898a2]">
            {search.isFetchingNextPage ? "Loading more vehicles…" : ""}
          </div>
        )}
      </section>
    </div>
  )
}
