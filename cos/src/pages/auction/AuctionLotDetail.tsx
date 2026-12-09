import { useEffect, useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, Download, Eye, Gavel, Heart, PenLine, Share2, X } from "lucide-react"
import legend from "@/data/auctionSheetLegend.json"
import toast from "react-hot-toast"
import { useQueryClient } from "@tanstack/react-query"
import { fetchWallet, useYenRates, walletKey } from "@/api/payments"
import { useCancelBid, useLotBids, useMyBid, useMyLotIds, usePlaceBid, useToggleFavourite, useUpdateBid, type AuctionBid } from "@/api/auctionBids"
import { jstDate, useLot, type AuctionLot, type Photo } from "@/api/japanAuction"
import { useLotNav } from "@/store/lotNav"
import { useAuthStore } from "@/store/auth"
import { useRecentlyWatchedLots } from "@/store/useRecentlyWatchedLots"
import { DASH, numberOr, spaced, textOr } from "@/lib/auctionFormat"
import { staffStatus } from "@/lib/bidStatus"
import SalesStatistics from "./SalesStatistics"
import { BidPlacedDialog, CancelBidDialog, ConfirmBidDialog, DepositDialog, EditBidDialog, type BidConfirm } from "./BidDialogs"
import CatalogueTab from "./CatalogueTab"
import PreviousListings from "./PreviousListings"

type Lot = AuctionLot

const TABS = ["Details of vehicle", "Sales statistics", "Cars catalogue", "Previous listings"]
const CURRENCIES = [
  { code: "PKR", symbol: "₨" },
  { code: "USD", symbol: "$" },
  { code: "JPY", symbol: "¥" },
]
// How many of a currency one yen buys, from a free live rate service (see payments.useYenRates).
// null = there is no rate for it right now, and the price shows "-".
const rateFor = (code: string, rates?: Record<string, number>) => (code === "JPY" ? 1 : rates?.[code] || null)

// Documents the Shipping Information card lists. Only the auction sheet comes from the auction service.
const SHIPPING_DOCS = ["Auction Report", "Export Certificate", "Service History", "Import Documentation", "Inspection Report"]

// every message on this page disappears after 2.5 seconds
const TOAST = { duration: 2500 }
const SOLD_RESULTS = ["Sold", "Sold By Nego"]
const statusText = (l: Lot, bid?: AuctionBid | null) => staffStatus(bid) ?? (l.status === "Upcoming" ? "Upcoming" : l.status === "Pending" ? "Awaiting result" : l.result || l.status)
const lotNo = (l: Lot) => String(l.lot_number).padStart(8, "0")
const pad = (n: number) => String(n).padStart(2, "0")

const auctionDate = (l: Lot) => jstDate(l.auction_date) // dates are Japan time
const dmy = (l: Lot) => l.auction_date.slice(0, 10).split("-").reverse().join(".")
const hm = (l: Lot) => l.auction_date.slice(11, 16)

function useCountdown(target: Date) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const left = Math.max(0, Math.floor((target.getTime() - now) / 1000))
  return { h: Math.floor(left / 3600), m: Math.floor((left % 3600) / 60), s: left % 60, days: Math.floor(left / 86400) }
}

// ── Header card ──────────────────────────────────────────────────────────
export function HeaderCard({ lot, prev, next, onGo, staff = false }: { lot: Lot; prev: string | null; next: string | null; onGo: (id: string) => void; staff?: boolean }) {
  // the Auctioneer has no favourites
  const fav = useMyLotIds(!staff).data?.favourites?.includes(lot.lot_id) ?? false
  const toggleFav = useToggleFavourite()
  const [currency, setCurrency] = useState("JPY")
  // the countdown runs to the end of OUR bidding (8 hours before the auction), the last moment a bid can be placed
  const { h, m, s, days } = useCountdown(lot.bid_close ? jstDate(lot.bid_close) : auctionDate(lot))
  const { data: rates } = useYenRates()
  const cur = CURRENCIES.find((c) => c.code === currency)!
  const rate = rateFor(currency, rates)
  const upcoming = lot.bidding_open

  const head = "text-[14px] font-medium leading-[24px] text-[#212123]"
  const cell = "text-[14px] leading-[22px] text-[#212123]"

  return (
    <section className="overflow-hidden rounded-[10px] bg-white">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-7 sm:py-5">
        <h2 className="mr-auto text-[22px] font-medium uppercase leading-[30px] text-[#212123] sm:text-[24px]">
          {lot.auction_town} {dmy(lot)} {hm(lot)} <span className="text-[14px] font-normal text-[#767676]">JST</span>
        </h2>
        <p className="flex items-center gap-3 text-[13px] text-[#767676]">
          Bidding closes in
          <span className="text-[14px] font-medium text-[#212123]">
            {upcoming ? (
              <>
                {pad(h)} : {pad(m)} : <span className="text-[#f0652e]">{pad(s)}</span>
              </>
            ) : (
              DASH
            )}
          </span>
        </p>
        <button type="button" className="flex items-center gap-2 text-[13px] text-[#767676]">
          Share <Share2 className="size-[18px] text-[#212123]" strokeWidth={1.6} />
        </button>
        {!staff && (
          <button type="button" onClick={() => toggleFav.mutate(lot.lot_id)} aria-pressed={fav} className="flex items-center gap-2 text-[13px] text-[#767676]">
            Add to fav
            <Heart className={`size-[20px] ${fav ? "fill-[#212123]" : ""} text-[#212123]`} strokeWidth={1.6} />
          </button>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            disabled={!prev}
            onClick={() => prev && onGo(prev)}
            className="flex h-[32px] items-center gap-1 rounded-[6px] border border-[#9898a2] bg-white pl-2 pr-4 text-[13px] text-[#212123] hover:bg-[#f4f4f4] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="size-4" /> Previous
          </button>
          <button
            type="button"
            disabled={!next}
            onClick={() => next && onGo(next)}
            className="flex h-[32px] items-center gap-1 rounded-[6px] bg-[#3d53a0] pl-4 pr-2 text-[13px] text-white hover:bg-[#324485] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[1100px]">
          <div className="grid grid-cols-[198fr_236fr_259fr_191fr_203fr_214fr_205fr_330fr] bg-[#f3f5f5] px-7 py-[18px]">
            <p className={head}>Lot<br />Number</p>
            <p className={head}>Auction date<br />Auction House</p>
            <p className={head}>Model<br />Registration year</p>
            <p className={head}>Chassis<br />ID</p>
            <p className={head}>Engine CC<br />Equipment</p>
            <p className={head}>Mileage<br />Condition</p>
            <p className={head}>Last Bid<br />Sold</p>
            <p className={head}>Average<br />price</p>
          </div>
          <div className="grid grid-cols-[198fr_236fr_259fr_191fr_203fr_214fr_205fr_330fr] items-center px-7 py-6">
            <p className="text-[16px] text-[#212123]">{lotNo(lot)}</p>
            <div className={cell}>
              <p>{dmy(lot)}</p>
              <p className="flex items-center gap-4">
                <span className="text-[#f0652e]">[{hm(lot)}]</span>
                {upcoming && days >= 1 && <span className="text-[#34c759]">{days} Day{days > 1 ? "s" : ""}</span>}
              </p>
              <p>{textOr(lot.auction_house)}</p>
            </div>
            <p className={`${cell} max-w-[190px]`}>
              {`${textOr(lot.make)} ${textOr(lot.model)}`.toUpperCase()} {numberOr(lot.year)} {textOr(lot.color).toLowerCase()}
            </p>
            <p className={`${cell} max-w-[170px]`}>
              {textOr(lot.body)}<br />{textOr(lot.drive)} {textOr(lot.grade)}<br />{textOr(lot.fuel)} {textOr(lot.transmission)}
            </p>
            <p className={`${cell} whitespace-pre`}>
              {textOr(lot.transmission)}  {lot.engine_cc ? `${lot.engine_cc} cc` : DASH}<br />{textOr(lot.equipment.split(",")[0])}
            </p>
            <p className={cell}>
              {spaced(lot.mileage)} km<br />{textOr(lot.rate)}
            </p>
            <p className={`${cell} w-[100px] text-right`}>
              {numberOr(lot.finish_price, (n) => `${spaced(n)}¥`)}<br />
              {SOLD_RESULTS.includes(lot.result) ? numberOr(lot.finish_price, (n) => `${spaced(n)}¥`) : DASH}
            </p>
            <div>
              <p className="text-[22px] font-medium leading-[28px] text-[#f0652e]">
                {lot.estimated_price && rate ? `${spaced(lot.estimated_price * rate)}${cur.symbol}` : DASH}
              </p>
              <div className="mt-[10px] flex gap-2">
                {CURRENCIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setCurrency(c.code)}
                    className={`h-[28px] w-[59px] rounded-full border text-[14px] font-medium ${
                      currency === c.code ? "border-[#5a75d7] bg-[#5a75d7] text-white" : "border-[#d8d8d8] bg-white text-[#212123]"
                    }`}
                  >
                    {c.code}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// ── Gallery ──────────────────────────────────────────────────────────────
export function Gallery({ photos }: { photos: Photo[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const scroll = (dir: number) => {
    const el = ref.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" })
  }
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => scroll(-1)} aria-label="Previous photos" className="shrink-0 text-[#141b34]">
        <ChevronLeft className="size-8" strokeWidth={1.5} />
      </button>
      <div
        ref={ref}
        className="flex min-w-0 flex-1 gap-[10px] overflow-x-auto scroll-smooth [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
      >
        {photos.map((p, i) => (
          // the medium picture is shown; clicking opens the original (zoom)
          <a key={i} href={p.big} target="_blank" rel="noreferrer" className="aspect-[4/3] w-[min(100%,420px)] shrink-0 sm:w-[calc(25%-8px)]">
            <img src={p.medium} alt={`Vehicle photo ${i + 1}`} loading="lazy" className="size-full rounded-[12px] bg-[#eceef0] object-cover" />
          </a>
        ))}
        {photos.length === 0 && <p className="py-10 text-[14px] text-[#9898a2]">No photos for this lot.</p>}
      </div>
      <button type="button" onClick={() => scroll(1)} aria-label="Next photos" className="shrink-0 text-[#141b34]">
        <ChevronRight className="size-8" strokeWidth={1.5} />
      </button>
    </div>
  )
}

// The auction sheet picture and the legend that explains it (the first tab of the lot page).
export function AuctionSheet({ lot }: { lot: Lot }) {
  return (
    <>
      {lot.auction_sheet ? (
        <>
          <h2 className="text-[18px] font-medium text-[#212123]">Auction sheet must have mileage {lot.mileage} km</h2>
          <img src={lot.auction_sheet.big} alt="Auction sheet" className="mt-5 block w-full bg-[#eceef0]" />
        </>
      ) : (
        <p className="rounded-[10px] bg-[#f4f4f4] px-5 py-6 text-[14px] text-[#767676]">
          {lot.auction_type === 1 ? "This auction doesn't provide an auction sheet picture." : "There is no auction sheet picture for this lot."}
        </p>
      )}

      <h2 className="mt-12 max-w-[520px] text-[24px] font-medium leading-[30px] text-[#212123]">{legend.title}</h2>
      <div className="mt-6 grid gap-x-10 sm:grid-cols-2">
        {[legend.left, legend.right].map((col, c) => (
          <ul key={c} className="space-y-[22px] text-[15px] leading-[22px] text-[#212123]">
            {col.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ))}
      </div>
    </>
  )
}

// ── Place bid ────────────────────────────────────────────────────────────
function PlaceBid({ lot, onPlace }: { lot: Lot; onPlace: (amount: number) => void }) {
  // The auction service has no live bid price: only the final price of a finished lot is known.
  const present = lot.status === "Closed" ? lot.finish_price : 0
  const [bid, setBid] = useState("")
  const amount = Number(bid) || 0
  const title = `${lot.make} ${lot.model} ${lot.year} ${lot.body} ${lot.grade} ${lot.drive}`.toLowerCase().replace(/^./, (c) => c.toUpperCase())

  return (
    <section className="overflow-hidden rounded-[12px] border border-[#dcdcdc] bg-white">
      <div className="px-5 pb-4 pt-5">
        <h3 className="text-[22px] font-medium leading-[28px] text-[#212123]">
          Place Bid on <b className="font-bold">Lot Number {lotNo(lot)}</b>
        </h3>
        <p className="mt-3 text-[15px] leading-[21px] text-[#212123]">
          Please confirm your bid on the car for a <b className="font-semibold">{title}</b>
        </p>
      </div>
      <div className="mx-5 border-t border-[#dcdcdc]" />
      <dl className="space-y-[6px] px-5 py-4 text-[14px] font-semibold">
        <div className="flex justify-between"><dt className="text-[#212123]">Start Price</dt><dd className="text-[#ff2d55]">{numberOr(lot.start_price, (n) => `${spaced(n)} ¥`)}</dd></div>
        <div className="flex justify-between"><dt className="text-[#212123]">Present Bid</dt><dd className="text-[#08f]">{numberOr(present, (n) => `${spaced(n)} ¥`)}</dd></div>
        <div className="flex justify-between"><dt className="text-[#212123]">Minimum Bid</dt><dd className="text-[#00c2c7]">{numberOr(lot.start_price, (n) => `${spaced(n)} ¥ or more`)}</dd></div>
      </dl>

      <div className="bg-[#f4f4f4] px-5 pb-[18px] pt-4">
        <label htmlFor="your-bid" className="text-[14px] font-medium text-[#212123]">Your Bid</label>
        {/* a click anywhere in the box focuses the input (the typed amount still starts at the left) */}
        <label htmlFor="your-bid" className="mt-3 flex h-[68px] cursor-text items-center rounded-[12px] border border-[#d8d8d8] bg-white px-5">
          <input
            id="your-bid"
            inputMode="numeric"
            value={amount ? spaced(amount) : ""}
            onChange={(e) => setBid(e.target.value.replace(/\D/g, ""))}
            style={{ width: `${Math.max(1, (amount ? spaced(amount) : "").length)}ch` }}
            className="min-w-[1ch] max-w-[calc(100%-2rem)] bg-transparent text-[20px] font-medium text-[#f0652e] outline-none"
          />
          <span className="ml-2 text-[20px] font-medium text-[#f0652e]">¥</span>
        </label>
      </div>

      <div className="px-5 pt-5">
        <p className="text-[14px] font-semibold text-[#212123]">Wallet Balance</p>
        <p className="mt-2 text-[15px] font-medium text-[#6b6b6b]">{DASH}</p>
        <div className="mt-4 flex items-center justify-between">
          <p className="text-[14px] text-[#212123]">Advance required for bid</p>
          <p className="text-[20px] font-bold text-[#6b6b6b]">{DASH}</p>
        </div>
        <div className="mt-4 border-t border-[#dcdcdc]" />
        <p className="mt-4 text-[14px] leading-[22px] text-[#212123]">
          You can change or cancel your bid only if the bid status is “Under Review” and before 8:00 JST on auction day.
        </p>
        <p className="mt-3 text-[14px] leading-[20px] text-[#f0652e]">Bid cancellations must be followed by a phone call.</p>
        <button
          type="button"
          onClick={() => onPlace(amount)}
          className="mb-5 mt-5 h-[56px] w-full rounded-[10px] bg-[#f0652e] text-[20px] font-medium text-white hover:bg-[#d9561f]"
        >
          Place bid
        </button>
      </div>
    </section>
  )
}

// ── My bid (after a bid was placed) ──────────────────────────────────────
const bidDate = (created: string) => {
  const [d, t = "00:00"] = created.split(" ")
  const h = Number(t.slice(0, 2))
  return `${d.split("-").reverse().join("-")} ${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? "am" : "pm"}`
}

function MyBidCard({ lot, bid }: { lot: Lot; bid: AuctionBid }) {
  const [editing, setEditing] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const update = useUpdateBid(lot.lot_id)
  const cancel = useCancelBid(lot.lot_id)

  return (
    <section className="rounded-[12px] border border-[#b9dcff] bg-[#cce6ff] px-[18px] pb-[18px] pt-[16px]">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[24px] font-medium leading-[30px] text-[#212123]">My Bid</h3>
        <span className="text-[14px] text-[#5d6066]">{bidDate(bid.created)}</span>
      </div>

      <div className="mt-[10px] flex h-[56px] items-center gap-3 rounded-[12px] bg-white px-[16px]">
        <span className="flex flex-1 items-center justify-center gap-3 text-[24px] font-medium text-[#08f]">
          <Gavel className="size-[24px]" strokeWidth={1.6} />
          {spaced(bid.amount)} ¥
        </span>
        {bid.can_change && (
          <button type="button" onClick={() => setEditing(true)} aria-label="Edit bid" className="text-[#212123] hover:opacity-70">
            <PenLine className="size-[22px]" strokeWidth={1.6} />
          </button>
        )}
      </div>

      {bid.status === "Underbid" && (
        <p className="mt-[12px] rounded-[8px] bg-[#fff3e0] px-[12px] py-[8px] text-center text-[13px] leading-[18px] text-[#b45f00]">
          Someone has bid higher. Raise your bid to be the highest again.
        </p>
      )}

      {bid.can_change ? (
        <button
          type="button"
          disabled={cancel.isPending}
          onClick={() => setCancelling(true)}
          className="mx-auto mt-[14px] flex items-center gap-2 text-[16px] text-[#212123] hover:opacity-70 disabled:opacity-50"
        >
          <X className="size-[16px]" strokeWidth={2} /> Cancel Bid
        </button>
      ) : (
        <p className="mt-[12px] text-center text-[14px] text-[#5d6066]">{bid.status === "Pending" ? "Under Review" : bid.status}</p>
      )}

      {cancelling && (
        <CancelBidDialog
          busy={cancel.isPending}
          onClose={() => setCancelling(false)}
          onConfirm={() =>
            cancel.mutate(bid.name, {
              onSuccess: () => { setCancelling(false); toast.success("Your bid was cancelled", TOAST) },
              onError: (e) => { setCancelling(false); toast.error(e.message, TOAST) },
            })
          }
        />
      )}

      {editing && (
        <EditBidDialog
          current={bid.amount}
          busy={update.isPending}
          onClose={() => setEditing(false)}
          onSave={(amount) =>
            update.mutate(
              { name: bid.name, amount },
              { onSuccess: () => { setEditing(false); toast.success("Your bid was updated", TOAST) }, onError: (e) => toast.error(e.message, TOAST) },
            )
          }
        />
      )}
    </section>
  )
}

// The bid box and its popups: Place bid → Deposit to your wallet → Congratulations,
// and once a bid exists the box becomes "My Bid" (edit / cancel).
function BidArea({ lot }: { lot: Lot }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: bid } = useMyBid(lot.lot_id)
  const place = usePlaceBid(lot.lot_id)
  const [waiting, setWaiting] = useState<number | null>(null) // the amount, while the deposit popup is open
  const [placed, setPlaced] = useState<number | null>(null)
  const [confirm, setConfirm] = useState<BidConfirm | null>(null)

  const start = async (amount: number) => {
    if (lot.status === "Upcoming" && !lot.bidding_open) return void toast.error(`Bidding on this lot closed on ${lot.bid_close.slice(0, 10).split("-").reverse().join(".")} at ${lot.bid_close.slice(11, 16)} JST, before the auction starts.`, TOAST)
    if (lot.status !== "Upcoming") return void toast.error(`Bidding is closed for this lot. Its auction started on ${dmy(lot)} at ${hm(lot)} JST.`, TOAST)
    if (amount <= 0) return void toast.error("Please enter your bid amount.", TOAST)
    if (lot.start_price && amount < lot.start_price) return void toast.error(`Your bid must be at least the start price of ${spaced(lot.start_price)} ¥.`, TOAST)
    // the wallet already covers this bid: no deposit needed, the bid goes straight in
    try {
      const w = await qc.fetchQuery({ queryKey: walletKey(amount, lot.lot_id), queryFn: () => fetchWallet(amount, lot.lot_id), staleTime: 0 })
      if (w.bid?.locked) return void toast.error("Bidding is closed for this lot.", TOAST)
      // not the highest bid (it holds no money) or the wallet already covers it: the bid goes straight in
      // the wallet covers it (or it holds nothing): still ask the person to confirm before it is placed
      if (w.bid && w.bid.shortfall <= 0) return setConfirm({ amount, hold: w.bid.top ? w.bid.required : 0, free: w.bid.available, currency: w.currency })
    } catch {
      // if the wallet cannot be read, the deposit popup opens as usual
    }
    setWaiting(amount)
  }

  // only confirmed money counts, so after a deposit is sent the bid waits until it is confirmed
  const paid = () => {
    setWaiting(null)
  }

  return (
    <>
      {bid ? <MyBidCard lot={lot} bid={bid} /> : <PlaceBid lot={lot} onPlace={start} />}
      {waiting !== null && (
        <DepositDialog
          busy={place.isPending}
          bidAmount={waiting ?? undefined}
          lotId={lot.lot_id}
          onClose={() => {
            setWaiting(null)
          }}
          onDone={paid}
        />
      )}
      {confirm && (
        <ConfirmBidDialog
          confirm={confirm}
          busy={place.isPending}
          onClose={() => setConfirm(null)}
          onConfirm={() =>
            place.mutate(confirm.amount, {
              onSuccess: (b) => {
                setConfirm(null)
                setPlaced(b.amount)
              },
              onError: (e) => {
                setConfirm(null)
                toast.error(e.message, TOAST)
              },
            })
          }
        />
      )}
      {placed !== null && <BidPlacedDialog amount={placed} onClose={() => setPlaced(null)} onMyBids={() => navigate("/auction/lots")} />}
    </>
  )
}

// Every bid made on this car, from all users and in every status. Only the amounts are shown, never who bid; the user's own are marked.
const BID_LABEL: Record<string, string> = { Pending: "Highest", "Placed in Japan": "Placed in Japan" }
const BID_COLOR: Record<string, string> = { Pending: "text-[#34c759]", Won: "text-[#34c759]", Lost: "text-[#ff2d55]", Cancelled: "text-[#9898a2]", Unsold: "text-[#9898a2]" }

function LotBids({ lotId }: { lotId: string }) {
  const { data: bids = [], isLoading, isError } = useLotBids(lotId)
  return (
    <section className="rounded-[12px] border border-[#e8e8e8] bg-white px-[18px] pb-[14px] pt-[16px]">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[20px] font-medium leading-[26px] text-[#212123]">All Bids</h3>
        <span className="text-[14px] text-[#5d6066]">{bids.length} {bids.length === 1 ? "bid" : "bids"}</span>
      </div>
      {isLoading ? (
        <p className="py-6 text-center text-[14px] text-[#9898a2]">Loading bids…</p>
      ) : isError ? (
        <p className="py-6 text-center text-[14px] text-[#ff2d55]">The bids could not be loaded.</p>
      ) : bids.length === 0 ? (
        <p className="py-6 text-center text-[14px] text-[#9898a2]">No bids have been made on this car yet.</p>
      ) : (
        <ul className="mt-3 max-h-[320px] divide-y divide-[#f0f0f0] overflow-y-auto">
          {bids.map((b, i) => (
            <li key={`${b.created}-${i}`} className={`flex items-center justify-between gap-3 py-[10px] ${b.mine ? "-mx-2 rounded-[8px] bg-[#cce6ff]/50 px-2" : ""}`}>
              <div className="min-w-0">
                <p className="text-[16px] font-medium text-[#212123]">
                  {spaced(b.amount)} ¥ {b.mine && <span className="ml-1 text-[12px] font-medium text-[#08f]">Your bid</span>}
                </p>
                <p className="text-[12px] text-[#9898a2]">{bidDate(b.created)}</p>
              </div>
              <span className={`shrink-0 text-[13px] font-medium ${BID_COLOR[b.status] ?? "text-[#ff8c27]"}`}>{BID_LABEL[b.status] ?? b.status}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ── Shipping information ─────────────────────────────────────────────────
function Shipping({ lot }: { lot: Lot }) {
  const { data: bid } = useMyBid(lot.lot_id)
  const { days, h } = useCountdown(auctionDate(lot))
  const upcoming = lot.status === "Upcoming"
  const rows: [string, React.ReactNode][] = [
    ["Auction House", textOr(lot.auction_house)],
    ["Auction Status", <span key="s" className="text-[#00c2a8]">{statusText(lot, bid)}</span>],
    ["Lot Number", lotNo(lot)],
    ["Remaining Time", upcoming ? `${days} days ${h % 24} hours` : DASH],
  ]
  return (
    <section className="rounded-[12px] border border-[#dcdcdc] bg-white px-5 pb-2 pt-5">
      <h3 className="text-[24px] font-medium leading-[30px] text-[#212123]">Shipping Information</h3>
      <ul className="mt-3">
        {rows.map(([label, value]) => (
          <li key={label} className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[#dcdcdc]">
            <span className="text-[16px] font-semibold text-[#212123]">{label}</span>
            <span className="text-[15px] text-[#212123]">{value}</span>
          </li>
        ))}
        {SHIPPING_DOCS.map((label) => {
          // The auction report is the auction sheet picture; the other documents are not provided.
          const file = label === "Auction Report" ? lot.auction_sheet?.big : undefined
          return (
            <li key={label} className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[#dcdcdc] last:border-b-0">
              <span className="text-[16px] font-semibold text-[#212123]">{label}</span>
              {file ? (
                <span className="flex items-center gap-5">
                  <a href={file} target="_blank" rel="noreferrer" aria-label={`View ${label}`} className="text-[#141b34]">
                    <Eye className="size-[22px]" strokeWidth={1.6} />
                  </a>
                  <a href={file} target="_blank" rel="noreferrer" download aria-label={`Download ${label}`} className="text-[#141b34]">
                    <Download className="size-[22px]" strokeWidth={1.6} />
                  </a>
                </span>
              ) : (
                <span className="text-[15px] text-[#212123]">{DASH}</span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────
export default function AuctionLotDetail() {
  const { lotId } = useParams()
  const navigate = useNavigate()
  const [tab, setTab] = useState(0)

  const ids = useLotNav((s) => s.ids)
  const { data: lot, isLoading, isError, error } = useLot(lotId)

  // remember the lot for the Recently Watched page
  const userName = useAuthStore((s) => s.user?.name)
  const addWatched = useRecentlyWatchedLots((s) => s.addLot)
  const watchedId = lot?.lot_id
  useEffect(() => {
    if (userName && watchedId) addWatched(userName, watchedId)
  }, [userName, watchedId, addWatched])

  if (isLoading) return <p className="py-24 text-center text-[14px] text-[#9898a2]">Loading vehicle…</p>
  if (isError || !lot) {
    return (
      <div className="py-24 text-center">
        <p className="text-[16px] text-[#ff2d55]">{(error as Error | null)?.message ?? "That lot could not be loaded."}</p>
        <Link to="/auction/lots" className="mt-4 inline-block text-[14px] font-medium text-[#f0652e] hover:underline">
          Back to the auction list
        </Link>
      </div>
    )
  }

  // Previous / Next step through the list the lot was opened from.
  const at = ids.indexOf(lot.lot_id)
  const prev = at > 0 ? ids[at - 1] : null
  const next = at >= 0 && at < ids.length - 1 ? ids[at + 1] : null
  const go = (id: string) => navigate(`/auction/lots/${id}`)

  return (
    <div className="mx-auto w-full max-w-none space-y-4">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Details of Vehicle</h1>

      <HeaderCard key={lot.lot_id} lot={lot} prev={prev} next={next} onGo={go} />

      <section className="rounded-[10px] bg-white px-4 pb-8 pt-4 sm:px-6">
        <div className="flex flex-wrap gap-3">
          {TABS.map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => setTab(i)}
              className={`h-[45px] rounded-[7px] px-6 text-[14px] font-medium uppercase tracking-[0.02em] ${
                tab === i ? "bg-[#3d53a0] text-white" : "bg-[#eeeeee] text-[#212123] hover:bg-[#e4e4e4]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 0 && (
          <div className="mt-[52px]">
            <Gallery photos={lot.photos} />
          </div>
        )}

        {tab === 3 && (
          <div className="mt-[52px]">
            <PreviousListings key={lot.lot_id} lotId={lot.lot_id} />
          </div>
        )}

        <div className={`${tab === 3 ? "hidden" : tab === 0 ? "mt-[50px]" : "mt-[52px]"} grid items-start gap-8 lg:grid-cols-[minmax(0,1.95fr)_minmax(0,1fr)] lg:gap-[4%]`}>
          <div className="min-w-0">
            {tab === 1 ? (
              <SalesStatistics lot={lot} />
            ) : tab === 2 ? (
              <CatalogueTab lot={lot} />
            ) : (
              <>
                <AuctionSheet lot={lot} />
              </>
            )}
          </div>

          <div className="space-y-5">
            <BidArea key={lot.lot_id} lot={lot} />
            <LotBids key={`bids-${lot.lot_id}`} lotId={lot.lot_id} />
            <Shipping lot={lot} />
          </div>
        </div>
      </section>
    </div>
  )
}
