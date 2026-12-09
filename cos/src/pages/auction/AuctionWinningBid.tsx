import { Navigate, useNavigate, useParams } from "react-router-dom"
import { ArrowDown, CircleCheck } from "lucide-react"
import { useMyPort, useWinningBids, type WinningBid } from "@/api/auctionBids"
import { useLot, type AuctionLot } from "@/api/japanAuction"
import { DASH } from "@/lib/auctionFormat"
import bidPrevIcon from "@/assets/auction/bid-prev-bg.svg"
import bidNextBg from "@/assets/auction/bid-next-bg.svg"
import bidNextLine from "@/assets/auction/bid-next-line.svg"
import WonSummary from "./WonSummary"

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
const text = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" || v === 0 ? DASH : String(v))
// "2026-11-12 10:30" -> "12.11.2026"
const dotted = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join(".") : "")

// ── Left column cards ────────────────────────────────────────────────────
function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-[10px] bg-white p-5 sm:p-6 ${className}`}>{children}</section>
}

// There is no document store yet, so nothing is listed until one exists.
function Documents() {
  return (
    <Card>
      <h2 className="text-[22px] font-medium leading-[28px] text-[#212123]">Available Documents</h2>
      <p className="mt-5 text-[15px] text-[#767676]">No documents have been added for this car yet.</p>
    </Card>
  )
}

function Photos({ title, lot, loading }: { title: string; lot?: AuctionLot; loading: boolean }) {
  const photos = lot?.photos ?? []
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-medium leading-[28px] text-[#212123]">{title}</h2>
      </div>
      {photos.length > 0 ? (
        <div className="mt-5 grid grid-cols-[minmax(0,4.1fr)_minmax(0,1fr)] gap-[10px]">
          <img src={photos[0].big} alt="" className="block aspect-[691/417] w-full bg-[#eceef0] object-cover" />
          <div className="grid grid-rows-3 gap-[10px]">
            {photos.slice(1, 4).map((p) => (
              <img key={p.medium} src={p.medium} alt="" className="block size-full min-h-0 bg-[#eceef0] object-cover" />
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-5 text-[15px] text-[#767676]">{loading ? "Loading photos…" : "No photos are available for this car."}</p>
      )}
    </Card>
  )
}

function SpecTable({ title, rows, labelWidth }: { title: string; rows: string[][]; labelWidth: string }) {
  return (
    <Card className="pb-6">
      <h2 className="text-[20px] font-semibold leading-[26px] text-[#212123]">{title}</h2>
      <div className="mt-5 overflow-hidden rounded-[10px] border border-[#e3e3e3]">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid min-h-[48px] items-center border-b border-[#e3e3e3] last:border-b-0"
            style={{ gridTemplateColumns: `${labelWidth} minmax(0, 1fr)` }}
          >
            <span className="flex items-center self-stretch border-r border-[#e3e3e3] bg-[#f5f5f5] px-4 py-3 text-[14px] font-semibold leading-[20px] text-[#212123] sm:px-5">
              {label}
            </span>
            <span className="break-words px-4 py-3 text-[13px] leading-[20px] text-[#6b6b6b] sm:px-5">{value}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

function Options({ lot }: { lot?: AuctionLot }) {
  const items = (lot?.equipment ?? "").split(/[\s,]+/).filter(Boolean)
  return (
    <Card className="pb-6">
      <h2 className="text-[20px] font-semibold leading-[26px] text-[#212123]">Options</h2>
      {items.length > 0 ? (
        <ul className="mt-5 flex flex-wrap gap-2">
          {items.map((o) => (
            <li key={o} className="rounded-[6px] bg-[#f5f5f5] px-3 py-[6px] text-[13px] text-[#212123]">
              {o}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-[15px] text-[#767676]">{DASH}</p>
      )}
    </Card>
  )
}

const specRows = (lot: AuctionLot | undefined, bid: WinningBid): string[][] => [
  ["Stock Id:", text(lot?.lot_number || bid.lot_number)],
  ["Location:", text(lot?.auction_town || bid.auction_house)],
  ["Name:", text(lot ? titleCase(`${lot.make} ${lot.model}`) : bid.title)],
  ["Model:", text(lot?.body)],
  ["Mileage (km):", lot?.mileage ? lot.mileage.toLocaleString("en-US") : DASH],
  ["1st Reg. Year:", text(lot?.year)],
  ["Fuel", text(lot?.fuel)],
  ["Transmission", text(lot?.transmission)],
  ["Grade", text(lot?.grade)],
  ["Drive Train", text(lot?.drive)],
  ["Steering", lot ? (lot.lhdrive ? "LHD" : "RHD") : DASH],
  ["Chassis", text(bid.chassis || lot?.chassis_number)],
  ["Capacity (cc)", text(lot?.engine_cc)],
  ["Color", text(lot?.color)],
  ["Exterior", text(lot?.rate_ext)],
  ["Interior", text(lot?.interior_rate)],
  ["Information", text(lot?.notes)],
]

// ── Right column: shipment status ────────────────────────────────────────
function Status({ bid, stages }: { bid: WinningBid; stages: { title: string; text: string }[] }) {
  return (
    <Card className="flex flex-col">
      <h2 className="text-[20px] font-medium leading-[26px] text-[#212123]">Status from win until shipment,</h2>
      <ol className="relative mt-6 pb-8">
        <span className="absolute bottom-[14px] left-[39px] top-[8px] w-[2px] bg-[#f0652e]" aria-hidden />
        <ArrowDown className="absolute bottom-0 left-[31px] size-[18px] text-[#f0652e]" strokeWidth={2} aria-hidden />
        <span className="absolute left-[35px] top-[4px] size-[10px] rounded-full bg-[#f0652e]" aria-hidden />
        {stages.map((s, i) => {
          const n = i + 1
          const when = bid.completed[String(n)]
          const done = !!when
          return (
            <li key={s.title} className="relative flex items-start pb-[24px] first:pt-[2px]">
              <CircleCheck className={`mt-[2px] size-[18px] shrink-0 ${done ? "text-[#34c759]" : "text-[#d4d4d4]"}`} strokeWidth={1.8} aria-hidden />
              <span className="ml-[6px] mt-[11px] block h-[2px] w-[9px] shrink-0 bg-[#f0652e]" aria-hidden />
              <span className="ml-[25px] w-[26px] shrink-0 pt-[3px] text-[15px] font-semibold leading-[20px] text-[#212123]">
                <span className={done ? "text-[#34c759]" : "text-[#4a4a4a]"}>{String(n).padStart(2, "0")}</span>
              </span>
              <span className="min-w-0 pl-[6px]">
                <span className={`block text-[16px] font-semibold leading-[22px] ${done ? "text-[#34c759]" : "text-[#4a4a4a]"}`}>{s.title}</span>
                <span className="mt-[2px] block text-[12px] leading-[16px] text-[#6b6b6b]">{s.text}</span>
                {done && <span className="mt-[2px] block text-[12px] leading-[16px] text-[#34c759]">Completed {dotted(when)}</span>}
              </span>
            </li>
          )
        })}
      </ol>
      <button
        type="button"
        disabled
        className="mt-auto h-[48px] w-full cursor-not-allowed rounded-[10px] bg-[#d9d9d9] text-[18px] font-bold text-white"
      >
        Track this Vehicle
      </button>
    </Card>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────
export default function AuctionWinningBid() {
  const { id } = useParams()
  const navigate = useNavigate()
  const won = useWinningBids()
  const port = useMyPort()
  const bids = won.data?.bids ?? []
  const index = id ? bids.findIndex((b) => b.name === id) : 0
  const bid = index >= 0 ? bids[index] : undefined
  const lot = useLot(bid?.lot_id)

  if (won.isLoading) return <p className="py-16 text-center text-[15px] text-[#9898a2]">Loading…</p>
  if (won.isError) return <p className="py-16 text-center text-[15px] text-[#ff2d55]">{(won.error as Error).message}</p>
  if (bids.length === 0) {
    return (
      <div className="mx-auto w-full max-w-none space-y-4">
        <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Winning Bid</h1>
        <Card>
          <p className="py-10 text-center text-[15px] text-[#767676]">You have not won any cars yet. Cars you win appear here with their shipment status.</p>
        </Card>
      </div>
    )
  }
  if (!bid) return <Navigate to="/auction/winning-bids" replace />

  const go = (step: number) => navigate(`/auction/winning-bids/${bids[(index + step + bids.length) % bids.length].name}`)

  return (
    <div className="mx-auto w-full max-w-none space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Winning Bid</h1>
        {bids.length > 1 && (
          <div className="flex items-center gap-[5px] text-[12px] text-[#212123]">
            <button type="button" onClick={() => go(-1)} aria-label="Previous winning bid">
              <img src={bidPrevIcon} alt="" className="block" />
            </button>
            <span>
              {index + 1}/{bids.length}
            </span>
            <button type="button" onClick={() => go(1)} aria-label="Next winning bid" className="relative flex size-[19px] items-center justify-center">
              <img src={bidNextBg} alt="" className="absolute inset-0 block" />
              <img src={bidNextLine} alt="" className="relative block" />
            </button>
          </div>
        )}
      </div>

      <WonSummary
        title={bid.title}
        soldPrice={bid.sold_price}
        photo={bid.photo}
        route={[
          { city: "Japan", port: lot.data?.auction_town || bid.auction_house },
          { city: "Pakistan", port: port.data ?? "" },
        ]}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2.27fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Documents />
          <Photos title={bid.title} lot={lot.data} loading={lot.isLoading} />
          <SpecTable title="Vehicle Specifications" rows={specRows(lot.data, bid)} labelWidth="24%" />
          <Options lot={lot.data} />
        </div>
        <Status bid={bid} stages={won.data?.stages ?? []} />
      </div>
    </div>
  )
}
