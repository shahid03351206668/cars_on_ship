import { useMemo, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, Download, Eye } from "lucide-react"
import { useLotBids, useRecordResult, type AuctioneerLot, type LotBids } from "@/api/auctioneer"
import { useLot, usePreviousListings, type AuctionLot } from "@/api/japanAuction"
import { useLotNav } from "@/store/lotNav"
import { DASH, spaced, textOr } from "@/lib/auctionFormat"
import { ResultsHeader, ResultsRow } from "../auction/AuctionLive"
import { AuctionSheet, Gallery, HeaderCard } from "../auction/AuctionLotDetail"
import CatalogueTab from "../auction/CatalogueTab"
import SalesStatistics from "../auction/SalesStatistics"
import AuctioneerRecordResultDialog, { type ResultKind } from "./AuctioneerRecordResultDialog"

// The Auctioneer's page for one car: the same four tabs as the Auction User's lot page (details of the vehicle, sales
// statistics, cars catalogue, previous listings). Instead of the bid box it shows the bids our Auction Users placed on the
// car and lets the Auctioneer record its result.
const TABS = ["Details of vehicle", "Sales statistics", "Cars catalogue", "Previous listings"]

const STATUS: Record<AuctioneerLot["status"], { label: string; cls: string }> = {
  won: { label: "Won", cls: "bg-[#34c759]/10 text-[#2fb856]" },
  lost: { label: "Lost", cls: "bg-[#f0652e]/10 text-[#e8452c]" },
  unsold: { label: "Unsold", cls: "bg-[#9898a2]/20 text-[#656565]" },
  awaiting: { label: "Awaiting Result", cls: "bg-[#ff9500]/10 text-[#ff9500]" },
  negotiation: { label: "Negotiation", cls: "bg-[#0088ff]/10 text-[#0088ff]" },
}

// "2026-11-18 14:05:09.123" -> "18-11-2026 2:05 pm"
const placedOn = (created: string) => {
  const [d, t = "00:00"] = created.split(" ")
  const h = Number(t.slice(0, 2))
  return `${d.split("-").reverse().join("-")} ${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? "am" : "pm"}`
}

// ── Bids on this car ─────────────────────────────────────────────────────
function BidsCard({ lotId, data, loading }: { lotId: string; data?: LotBids; loading: boolean }) {
  const record = useRecordResult()
  const [recording, setRecording] = useState(false)
  const lot = data?.lot
  const bids = data?.bids ?? []
  const needsResult = lot?.status === "awaiting" || lot?.status === "negotiation"

  return (
    <section className="rounded-[12px] border border-[#dcdcdc] bg-white px-5 pb-5 pt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[20px] font-medium leading-[28px] text-[#212123]">Bids on this car</h3>
        {lot && <span className={`inline-flex h-[28px] shrink-0 items-center whitespace-nowrap rounded-[8px] px-[10px] text-[11px] font-semibold uppercase ${STATUS[lot.status].cls}`}>{STATUS[lot.status].label}</span>}
      </div>

      {loading ? (
        <p className="mt-4 text-[14px] text-[#9898a2]">Loading the bids…</p>
      ) : !lot ? (
        <p className="mt-4 rounded-[10px] bg-[#f4f4f4] px-4 py-5 text-[14px] text-[#767676]">None of our Auction Users has bid on this car.</p>
      ) : (
        <>
          <dl className="mt-3 space-y-[6px] text-[14px] font-semibold">
            <div className="flex justify-between">
              <dt className="text-[#212123]">{lot.status === "won" ? "Winning price" : "Highest bid"}</dt>
              <dd className="text-[#08f]">{spaced(lot.amount)} ¥</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#212123]">Highest bidder</dt>
              <dd className="text-[#212123]">{lot.bidder || DASH}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#212123]">Bids placed</dt>
              <dd className="text-[#212123]">{lot.bids}</dd>
            </div>
          </dl>

          <ul className="mt-4 divide-y divide-[#eee] border-t border-[#dcdcdc]">
            {bids.map((b, i) => (
              <li key={b.name} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-[#212123]">
                    {i + 1}. {b.bidder || DASH}
                  </span>
                  <span className="block text-[12px] text-[#767676]">{placedOn(b.placed)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[15px] font-semibold text-[#08f]">{spaced(b.amount)} ¥</span>
                  <span className="block text-[12px] text-[#767676]">{b.status === "Pending" ? "Highest" : b.status}</span>
                </span>
              </li>
            ))}
          </ul>

          {needsResult ? (
            <button
              type="button"
              onClick={() => setRecording(true)}
              className="mt-4 h-[44px] w-full rounded-[8px] bg-[#3d53a0] text-[15px] font-semibold text-white transition-colors hover:bg-[#33468a]"
            >
              Add Record
            </button>
          ) : (
            <button type="button" disabled className="mt-4 h-[44px] w-full cursor-not-allowed rounded-[8px] bg-[#f0652e] text-[15px] font-semibold text-white">
              Result Recorded
            </button>
          )}

          {recording && (
            <AuctioneerRecordResultDialog
              title={lot.title}
              chassis={lot.chassis}
              initial={{ result: lot.status === "awaiting" ? "won" : (lot.status as ResultKind), price: lot.amount }}
              saving={record.isPending}
              onSave={(r) =>
                record.mutate({ lot_id: lotId, result: r.result, price: r.price, reference: r.reference, notes: r.notes }, { onSuccess: () => setRecording(false) })
              }
              onClose={() => setRecording(false)}
            />
          )}
        </>
      )}
    </section>
  )
}

// ── Auction information ──────────────────────────────────────────────────
function InfoCard({ lot }: { lot: AuctionLot }) {
  const sheet = lot.auction_sheet?.big
  const rows: [string, React.ReactNode][] = [
    ["Auction House", textOr(lot.auction_house)],
    ["Lot Number", String(lot.lot_number).padStart(8, "0")],
    ["Auction Status", lot.status === "Upcoming" ? "Upcoming" : lot.status === "Pending" ? "Awaiting result" : lot.result || lot.status],
  ]
  return (
    <section className="rounded-[12px] border border-[#dcdcdc] bg-white px-5 pb-2 pt-5">
      <h3 className="text-[24px] font-medium leading-[30px] text-[#212123]">Auction Information</h3>
      <ul className="mt-3">
        {rows.map(([label, value]) => (
          <li key={label} className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[#dcdcdc]">
            <span className="text-[16px] font-semibold text-[#212123]">{label}</span>
            <span className="text-[15px] text-[#212123]">{value}</span>
          </li>
        ))}
        <li className="flex min-h-[56px] items-center justify-between gap-3">
          <span className="text-[16px] font-semibold text-[#212123]">Auction Report</span>
          {sheet ? (
            <span className="flex items-center gap-5">
              <a href={sheet} target="_blank" rel="noreferrer" aria-label="View Auction Report" className="text-[#141b34]">
                <Eye className="size-[22px]" strokeWidth={1.6} />
              </a>
              <a href={sheet} target="_blank" rel="noreferrer" download aria-label="Download Auction Report" className="text-[#141b34]">
                <Download className="size-[22px]" strokeWidth={1.6} />
              </a>
            </span>
          ) : (
            <span className="text-[15px] text-[#212123]">{DASH}</span>
          )}
        </li>
      </ul>
    </section>
  )
}

// ── Previous listings (the Auctioneer's view: no favourites, no "my bid") ──
function PreviousListings({ lotId }: { lotId: string }) {
  const listings = usePreviousListings(lotId)
  const setLotIds = useLotNav((s) => s.setIds)
  const rows = useMemo(() => listings.data ?? [], [listings.data])
  const ids = useMemo(() => rows.map((r) => r.lot_id), [rows])
  const note = "py-16 text-center text-[14px]"
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[1240px]">
        <ResultsHeader staff />
        {rows.map((lot) => (
          <ResultsRow key={lot.lot_id} lot={lot} auctioneer fav={false} onFav={() => {}} onOpen={() => setLotIds(ids)} />
        ))}
        {listings.isLoading && <p className={`${note} text-[#9898a2]`}>Loading previous listings…</p>}
        {listings.isError && <p className={`${note} text-[#ff2d55]`}>{(listings.error as Error).message}</p>}
        {!listings.isLoading && !listings.isError && rows.length === 0 && <p className={`${note} text-[#9898a2]`}>This car has no earlier listings.</p>}
      </div>
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────
export default function AuctioneerLotDetail() {
  const { lotId } = useParams()
  const navigate = useNavigate()
  const [tab, setTab] = useState(0)
  const ids = useLotNav((s) => s.ids)
  const { data: lot, isLoading, isError, error } = useLot(lotId)
  const bids = useLotBids(lotId)

  if (isLoading) return <p className="py-24 text-center text-[14px] text-[#9898a2]">Loading vehicle…</p>
  if (isError || !lot) {
    return (
      <div className="py-24 text-center">
        <p className="text-[16px] text-[#ff2d55]">{(error as Error | null)?.message ?? "That car could not be loaded."}</p>
        <Link to="/auctioneer/all-auctions" className="mt-4 inline-block text-[14px] font-medium text-[#f0652e] hover:underline">
          Back to All Auctions
        </Link>
      </div>
    )
  }

  // Previous / Next step through the list the car was opened from.
  const at = ids.indexOf(lot.lot_id)
  const prev = at > 0 ? ids[at - 1] : null
  const next = at >= 0 && at < ids.length - 1 ? ids[at + 1] : null
  const go = (id: string) => navigate(`/auctioneer/lots/${id}`)

  return (
    <div className="mx-auto w-full max-w-none space-y-4">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => navigate(-1)} aria-label="Back" className="flex size-[32px] items-center justify-center rounded-[6px] border border-[#d8d8d8] bg-white hover:bg-[#f4f4f4]">
          <ArrowLeft className="size-4" />
        </button>
        <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Details of Vehicle</h1>
      </div>

      <HeaderCard key={lot.lot_id} lot={lot} prev={prev} next={next} onGo={go} staff />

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
          <div className="min-w-0">{tab === 1 ? <SalesStatistics lot={lot} /> : tab === 2 ? <CatalogueTab lot={lot} /> : <AuctionSheet lot={lot} />}</div>

          <div className="space-y-5">
            <BidsCard key={lot.lot_id} lotId={lot.lot_id} data={bids.data} loading={bids.isLoading} />
            <InfoCard lot={lot} />
          </div>
        </div>
      </section>
    </div>
  )
}
