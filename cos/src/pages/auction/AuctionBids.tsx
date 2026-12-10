import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ArrowDown, ArrowUp, Pencil, Ship } from "lucide-react"
import toast from "react-hot-toast"
import { useBidInfo, useCancelBid, useMyLotIds, type AuctionBid, type BidInfo } from "@/api/auctionBids"
import { useLotsByIds, type AuctionLot } from "@/api/japanAuction"
import { DASH } from "@/lib/auctionFormat"
import { staffColor, staffStatus } from "@/lib/bidStatus"
import { PhotoViewer } from "@/components/ui/GalleryModal"
import { CancelBidDialog, RowBidEditor } from "./BidDialogs"

const TOAST = { duration: 2500 }

const yen = (n: number) => `${n.toLocaleString("en-US")} ¥`
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
const carName = (lot?: AuctionLot) => (lot ? titleCase(`${lot.make} ${lot.model}`).trim() || DASH : DASH)

interface BidRow {
  lotId: string
  lot?: AuctionLot
  info: BidInfo
  bid: AuctionBid
}

const ACTIVE_GRID = "grid-cols-[minmax(0,22fr)_minmax(0,10fr)_minmax(0,24fr)_minmax(0,18fr)_minmax(0,14fr)_minmax(0,12fr)]"
const WON_GRID = "grid-cols-[minmax(0,20fr)_minmax(0,8fr)_minmax(0,14fr)_minmax(0,16fr)_minmax(0,12fr)_minmax(0,12fr)_minmax(0,18fr)]"
const OTHER_GRID = "grid-cols-[minmax(0,20fr)_minmax(0,9fr)_minmax(0,15fr)_minmax(0,18fr)_minmax(0,16fr)_minmax(0,12fr)_minmax(0,10fr)]"

// ── Tables ───────────────────────────────────────────────────────────────
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[10px] bg-white pb-4">
      <div className="flex items-center gap-4 px-6 pb-6 pt-6">
        <span className="flex size-[48px] items-center justify-center rounded-[10px] bg-[#f4f4f4]">
          <Ship className="size-[24px] text-[#212123]" strokeWidth={1.6} />
        </span>
        <h2 className="text-[20px] font-medium text-[#212123]">{title}</h2>
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  )
}

function Head({ grid, cols }: { grid: string; cols: React.ReactNode[] }) {
  return (
    <div className={`grid ${grid} min-w-[900px] items-center bg-[#f5f5f5] px-6 py-[10px] text-[14px] font-medium leading-[24px] text-[#212123]`}>
      {cols.map((c, i) => (
        <div key={i}>{c}</div>
      ))}
    </div>
  )
}

function CarCell({ lot }: { lot?: AuctionLot }) {
  const photo = lot?.photos[0]
  const [viewing, setViewing] = useState(false)
  return (
    <div className="flex items-center gap-3">
      {photo ? (
        <button
          type="button"
          aria-label="View photo"
          onClick={(e) => {
            e.stopPropagation()
            setViewing(true)
          }}
          className="shrink-0 cursor-zoom-in"
        >
          <img src={photo.medium} alt="" className="size-[28px] rounded-full bg-[#eceef0] object-cover" />
        </button>
      ) : (
        <span className="size-[28px] shrink-0 rounded-full bg-[#eceef0]" />
      )}
      {viewing && lot && <PhotoViewer photos={lot.photos.map((p) => p.big)} start={0} onClose={() => setViewing(false)} />}
      <span className="text-[12px] leading-[14px] text-[#212123]">{carName(lot)}</span>
    </div>
  )
}

const BTN = "h-[22px] rounded-[4px] px-[8px] text-[11px] font-semibold"

function ActiveRow({ row }: { row: BidRow }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const cancel = useCancelBid(row.lotId)
  const open = () => navigate(`/auction/lots/${row.lotId}`)
  const { lot, bid, info } = row
  const higher = info.top_other > bid.amount ? info.top_other : 0

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}
      className={`grid ${ACTIVE_GRID} min-w-[900px] cursor-pointer items-center border-b border-[#e6e6e6] px-6 py-[9px] text-[12px] text-[#212123] transition-colors hover:bg-[#e6f2fc]`}
    >
      <CarCell lot={lot} />
      <p>{lot?.year || DASH}</p>
      <div className="text-[14px] font-medium leading-[16px]">
        <p className="flex items-center gap-2 text-[#08f]">
          {yen(bid.amount)}
          {bid.can_change && (
            <button
              type="button"
              aria-label="Edit your bid"
              onClick={(e) => {
                e.stopPropagation()
                setEditing(true)
              }}
              className="flex size-[22px] items-center justify-center rounded-full hover:bg-[#eef3ff]"
            >
              <Pencil className="size-[13px] text-[#212123]" />
            </button>
          )}
        </p>
        {higher > 0 && <p className="mt-[2px] text-[#f0652e]">{yen(higher)}</p>}
        {editing && (
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <RowBidEditor lotId={row.lotId} bid={bid} onClose={() => setEditing(false)} />
          </div>
        )}
      </div>
      <p>
        {bid.status === "Underbid" ? <span className="text-[#f0652e]">Underbid</span> : <span className="text-[#34c759]">Ongoing</span>} / {info.count} {info.count === 1 ? "Bid" : "Bids"}
      </p>
      <p className="text-[14px] font-medium text-[#f0652e]">{lot?.estimated_price ? yen(lot.estimated_price) : DASH}</p>
      <div className="flex items-center gap-2">
        <button type="button" onClick={(e) => { e.stopPropagation(); open() }} className={`${BTN} bg-[#f0652e] text-white hover:bg-[#d9561f]`}>
          View
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setCancelling(true)
          }}
          className={`${BTN} bg-[#ececec] text-[#212123] hover:bg-[#e0e0e0]`}
        >
          Cancel
        </button>
        {cancelling && (
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <CancelBidDialog
            busy={cancel.isPending}
            onClose={() => setCancelling(false)}
            onConfirm={() =>
              cancel.mutate(bid.name, {
                onSuccess: () => toast.success("Your bid was cancelled", TOAST),
                onError: (e) => {
                  setCancelling(false)
                  toast.error(e.message, TOAST)
                },
              })
            }
          />
          </div>
        )}
      </div>
    </div>
  )
}

// A car the user won: the whole row opens its Winning Bid page (shipment status and details).
function WonRow({ row }: { row: BidRow }) {
  const navigate = useNavigate()
  const open = () => navigate(`/auction/winning-bids/${row.bid.name}`)
  const { lot, bid } = row
  const sold = (lot?.status === "Closed" && lot.finish_price) || bid.amount
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}
      className={`grid ${WON_GRID} min-w-[900px] cursor-pointer items-center border-b border-[#e6e6e6] px-6 py-[9px] text-[12px] text-[#212123] transition-colors hover:bg-[#e6f2fc]`}
    >
      <CarCell lot={lot} />
      <p>{lot?.year || DASH}</p>
      <p className="text-[14px] font-medium text-[#08f]">{yen(bid.amount)}</p>
      <p className="text-[14px] font-medium text-[#f0652e]">{yen(sold)}</p>
      <p>
        <span className="text-[#ff8c27]">{lot?.auction_house || lot?.auction_town || DASH}</span>
      </p>
      <p className="text-[14px] font-medium text-[#f0652e]">{lot?.estimated_price ? yen(lot.estimated_price) : DASH}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={(e) => { e.stopPropagation(); open() }} className={`${BTN} bg-[#f0652e] text-white hover:bg-[#d9561f]`}>
          View
        </button>
        <span className={`flex items-center ${BTN} bg-[#ff8c27] text-white`}>Won</span>
        <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/seller/addcar?lot=${row.lotId}`) }} className={`${BTN} bg-[#3d53a0] text-white hover:bg-[#33468a]`}>
          Post Car
        </button>
      </div>
    </div>
  )
}

function OtherRow({ row }: { row: BidRow }) {
  const navigate = useNavigate()
  const open = () => navigate(`/auction/lots/${row.lotId}`)
  const { lot, bid, info } = row
  const closed = lot?.status === "Closed"
  const cancelled = lot?.status === "Cancelled"
  const last = (closed && lot?.finish_price) || info.top_other
  const staff = staffStatus(bid) // a status our team set on the bid replaces the auction's status
  const status = staff ?? (!lot ? DASH : cancelled ? "Cancelled" : closed ? "Close" : "Lock")
  const statusColor = staff ? staffColor(staff) : cancelled ? "text-[#9898a2]" : closed ? "text-[#ff8c27]" : "text-[#ff2d55]"
  const result =
    bid.status === "Won"
      ? { label: "Won", cls: "bg-[#ff8c27] text-white" }
      : bid.status === "Lost"
        ? { label: "Lost", cls: "bg-[#ffe9ec] text-[#ff2d55]" }
        : { label: staff ?? "Waiting", cls: "bg-[#f1f1f1] text-[#767676]" }

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}
      className={`grid ${OTHER_GRID} min-w-[900px] cursor-pointer items-center border-b border-[#e6e6e6] px-6 py-[9px] text-[12px] text-[#212123] transition-colors hover:bg-[#e6f2fc]`}
    >
      <CarCell lot={lot} />
      <p>{lot?.year || DASH}</p>
      <p className="text-[14px] font-medium text-[#08f]">{yen(bid.amount)}</p>
      <p className={`flex items-center gap-2 text-[14px] font-medium ${last > bid.amount ? "text-[#f0652e]" : "text-[#34c759]"}`}>
        {last ? yen(last) : DASH}
        {last > bid.amount && <ArrowUp className="size-[14px]" />}
        {last > 0 && last < bid.amount && <ArrowDown className="size-[14px]" />}
      </p>
      <p>
        <span className={statusColor}>{status}</span> / {info.count} {info.count === 1 ? "Bid" : "Bids"}
      </p>
      <p className="text-[14px] font-medium text-[#f0652e]">{lot?.estimated_price ? yen(lot.estimated_price) : DASH}</p>
      <div className="flex items-center gap-2">
        <button type="button" onClick={(e) => { e.stopPropagation(); open() }} className={`${BTN} bg-[#ececec] text-[#9898a2] hover:bg-[#e0e0e0]`}>
          View
        </button>
        <span className={`flex items-center ${BTN} ${result.cls}`}>{result.label}</span>
      </div>
    </div>
  )
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="min-w-[900px] px-6 py-8 text-[14px] text-[#767676]">{children}</p>

export default function AuctionBids() {
  const mine = useMyLotIds()
  const ids = useMemo(() => mine.data?.bids ?? [], [mine.data])
  const infos = useBidInfo(ids)
  const lots = useLotsByIds(ids)

  const rows = useMemo(() => {
    const byId = new Map((lots.data ?? []).map((l) => [l.lot_id, l]))
    return ids.flatMap((id): BidRow[] => {
      const info = infos.data?.[id]
      return info?.mine ? [{ lotId: id, lot: byId.get(id), info, bid: info.mine }] : []
    })
  }, [ids, infos.data, lots.data])

  const active = rows.filter((r) => r.bid.can_change)
  const won = rows.filter((r) => !r.bid.can_change && r.bid.status === "Won")
  const other = rows.filter((r) => !r.bid.can_change && r.bid.status !== "Won")

  const loading = mine.isLoading || (ids.length > 0 && (infos.isLoading || lots.isLoading))
  const error = (mine.error ?? infos.error ?? lots.error) as Error | null

  const empty = (text: string) => <Note>{loading ? "Loading your bids…" : error ? <span className="text-[#ff2d55]">{error.message}</span> : text}</Note>

  return (
    <div className="space-y-6">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">My Bids</h1>

      <Panel title="My Active Bids">
        <Head grid={ACTIVE_GRID} cols={["Car", "Year", <>My Bid<br />Last Bid</>, "Auction Status", "Average Price", "Action"]} />
        {active.length > 0 ? active.map((r) => <ActiveRow key={r.bid.name} row={r} />) : empty("You have no active bids. Bids you can still change appear here.")}
      </Panel>

      <Panel title="Winning Bids">
        <Head grid={WON_GRID} cols={["Car", "Year", "My Bid", "Sold Price", "Auction House", "Average Price", "Action"]} />
        {won.length > 0 ? won.map((r) => <WonRow key={r.bid.name} row={r} />) : empty("Cars you win appear here. Open one to follow its shipment.")}
      </Panel>

      <Panel title="Other Bids">
        <Head grid={OTHER_GRID} cols={["Car", "Year", "My Bid", "Last Bid", "Auction Status", "Average Price", "Action"]} />
        {other.length > 0 ? other.map((r) => <OtherRow key={r.bid.name} row={r} />) : empty("Locked, closed and lost bids appear here.")}
      </Panel>
    </div>
  )
}
