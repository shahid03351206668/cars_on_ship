import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ChevronDown } from "lucide-react"
import { useBidInfo, useMyLotIds, useToggleFavourite, type BidInfo } from "@/api/auctionBids"
import { useLotsByIds, type AuctionLot } from "@/api/japanAuction"
import { DASH, numberOr, textOr } from "@/lib/auctionFormat"
import { staffStatus } from "@/lib/bidStatus"
import { useLotNav } from "@/store/lotNav"
import { PhotoViewer } from "@/components/ui/GalleryModal"
import heartFilled from "@/assets/auction/row-heart-filled.svg"

type Lot = AuctionLot

const GRID = "grid-cols-[230fr_108fr_155fr_190fr_150fr_180fr_165fr_153fr_180fr_155fr_95fr]"

const number = (n: number) => n.toLocaleString("en-US")
const yen = (n: number) => `¥${number(n)}`
const dateOf = (l: Lot) => l.auction_date.slice(0, 10).split("-").reverse().join(".")

const SORTS = [
  { value: "price-asc", label: "Low Price", by: (a: Lot, b: Lot) => a.estimated_price - b.estimated_price },
  { value: "price-desc", label: "High Price", by: (a: Lot, b: Lot) => b.estimated_price - a.estimated_price },
  { value: "year-desc", label: "Newest Year", by: (a: Lot, b: Lot) => b.year - a.year },
  { value: "mileage-asc", label: "Low Mileage", by: (a: Lot, b: Lot) => a.mileage - b.mileage },
]

// Category: a lot you bid on, a cancelled one, or a lot still to come ("New").
function categoryOf(lot: Lot, info?: BidInfo) {
  if (info?.mine) return { label: "My Bid", color: "text-[#34c759]" }
  if (lot.status === "Cancelled") return { label: "Canceled", color: "text-[#ff2d55]" }
  if (lot.status === "Upcoming") return { label: "New", color: "text-[#f0652e]" }
  return { label: DASH, color: "" }
}

// Status: your bid, the auction's own result, or whether it is still to come.
function statusOf(lot: Lot, info?: BidInfo) {
  const staff = staffStatus(info?.mine) // a status our team set on the bid replaces the auction's status
  if (staff) return { label: staff, green: staff === "Won" }
  if (info?.mine) return { label: "Bid", green: true }
  if (lot.status === "Closed") return { label: textOr(lot.result) === DASH ? "Closed" : lot.result, green: false }
  if (lot.status === "Cancelled") return { label: "Cancelled", green: false }
  if (lot.status === "Upcoming") return lot.bidding_open ? { label: "Ongoing", green: true } : { label: "Bids closed", green: false }
  return { label: "Pending", green: false }
}

function FavoriteRow({ lot, info, onRemove, onOpen }: { lot: Lot; info?: BidInfo; onRemove: () => void; onOpen: () => void }) {
  const category = categoryOf(lot, info)
  const status = statusOf(lot, info)
  // the car's first picture, then its auction sheet
  // second place: the auction sheet, or the car's second picture when it has no sheet
  const pics = [lot.photos[0], lot.auction_sheet ?? lot.photos[1]].filter((p): p is NonNullable<typeof p> => !!p)
  const [viewingAt, setViewingAt] = useState<number | null>(null)
  const closed = lot.status === "Closed"
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={`grid ${GRID} cursor-pointer items-start py-[3px] text-[13px] leading-[22px] text-[#212123] transition-colors hover:bg-[#e6f2fc]`}
    >
      <div className="flex gap-[4px] pl-[10px] pr-[8px]">
        {pics.length ? (
          pics.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label="View photo"
              onClick={(e) => {
                e.stopPropagation()
                setViewingAt(i)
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
          ))
        ) : (
          <span className="block h-[60px] w-[76px] rounded-[2px] bg-[#eceef0]" />
        )}
        {viewingAt !== null && <PhotoViewer photos={pics.map((p) => p.big)} start={viewingAt} onClose={() => setViewingAt(null)} />}
      </div>
      <p className={`pl-[4px] pt-[8px] ${category.color}`}>{category.label}</p>
      <div className="relative flex items-start gap-[12px] pt-[8px]">
        <span className={`mt-[7.5px] size-[9px] shrink-0 rounded-full ${status.green ? "bg-[#34c759]" : "bg-[#ff2d55]"}`} />
        <span className={`font-semibold ${status.green ? "text-[#34c759]" : ""}`}>{status.label}</span>
      </div>
      <p className="pt-[8px]">
        {textOr(`${lot.make} ${lot.model}`.trim())}
        <br />
        {numberOr(lot.year)}
      </p>
      <p className="pt-[8px]">
        {dateOf(lot)}
        <br />
        {textOr(lot.auction_house)}
      </p>
      <p className="pt-[8px]">
        {textOr(lot.body)}
        <br />
        {textOr(lot.grade)}
      </p>
      <p className="whitespace-pre pt-[8px]">
        {textOr(lot.transmission)}  {lot.engine_cc ? `${lot.engine_cc} cc` : DASH}
        <br />
        {textOr(lot.color).toUpperCase()}
      </p>
      <p className="pt-[8px]">{number(lot.mileage)} km</p>
      <p className="pt-[5px]">
        {lot.start_price ? yen(lot.start_price) : DASH}
        <br />
        {closed && lot.finish_price ? yen(lot.finish_price) : DASH}
      </p>
      <p className="pt-[5px] font-medium text-[#f0652e]">{lot.estimated_price ? yen(lot.estimated_price) : DASH}</p>
      <div className="pl-[10px] pt-[8px]">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          aria-label="Remove from favourites"
        >
          <img src={heartFilled} alt="" className="block h-[14px] w-[15px]" />
        </button>
      </div>
    </div>
  )
}

const TH = ({ children }: { children: React.ReactNode }) => <span className="block">{children}</span>

export default function AuctionFavorites() {
  const navigate = useNavigate()
  const [sort, setSort] = useState(SORTS[0].value)
  const setLotIds = useLotNav((s) => s.setIds)
  const toggleFav = useToggleFavourite()

  // the favourites are saved on our server (lot IDs only); the lots themselves are fetched by ID
  const mine = useMyLotIds()
  const favIds = mine.data?.favourites
  const favSet = useMemo(() => new Set(favIds), [favIds])
  const lots = useLotsByIds(favIds ?? [])
  const bidInfo = useBidInfo(favIds ?? [])

  // a lot you just un-favourited leaves the list at once
  const rows = useMemo(() => {
    const by = SORTS.find((s) => s.value === sort)!.by
    return (lots.data ?? []).filter((l) => favSet.has(l.lot_id)).sort(by)
  }, [lots.data, favSet, sort])

  const loading = mine.isLoading || (!!favIds?.length && lots.isLoading)
  const error = (mine.error ?? lots.error) as Error | null

  return (
    <div className="mx-auto w-full max-w-none space-y-[13px]">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">My Favorite Cars</h1>
        <label className="flex items-center gap-[14px] text-[14px] font-medium text-[#212123]">
          Sort
          <span className="relative block">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-[48px] w-[167px] appearance-none rounded-[10px] border border-[#d8d8d8] bg-white pl-[19px] pr-10 text-[14px] font-normal text-[#2e2e2e] outline-none focus:border-[#f0652e]"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-[14px] top-1/2 size-5 -translate-y-1/2" />
          </span>
        </label>
      </div>

      <section className="overflow-hidden rounded-[10px] bg-white">
        <div className="overflow-x-auto">
          <div className="min-w-[1100px] pb-[6px]">
            <div className={`grid ${GRID} items-start bg-[#eceef0]/50 pb-[14px] pt-[16px] text-[13px] font-medium leading-[1.2] text-[#212123]`}>
              <span className="pl-[10px]">Photo</span>
              <span>Category</span>
              <span>Status</span>
              <div>
                <TH>Model</TH>
                <TH>Registration year</TH>
              </div>
              <div>
                <TH>Date Auction</TH>
                <TH>Auction house</TH>
              </div>
              <span>Chassis ID</span>
              <div>
                <TH>Engine CC</TH>
                <TH>Equipment</TH>
              </div>
              <div>
                <TH>Mileage</TH>
                <TH>Condition</TH>
              </div>
              <div>
                <TH>Start</TH>
                <TH>Sold for</TH>
              </div>
              <span>
                Average
                <br />
                price
              </span>
              <span>
                Add to
                <br />
                Fav
              </span>
            </div>

            <div className="pt-[15px]">
              {rows.map((lot) => (
                <FavoriteRow
                  key={lot.lot_id}
                  lot={lot}
                  info={bidInfo.data?.[lot.lot_id]}
                  onRemove={() => toggleFav.mutate(lot.lot_id)}
                  onOpen={() => {
                    setLotIds(rows.map((r) => r.lot_id))
                    navigate(`/auction/lots/${lot.lot_id}`)
                  }}
                />
              ))}
              {loading && <p className="py-16 text-center text-[14px] text-[#9898a2]">Loading your favourites…</p>}
              {error && <p className="py-16 text-center text-[14px] text-[#ff2d55]">{error.message}</p>}
              {!loading && !error && rows.length === 0 && <p className="py-16 text-center text-[14px] text-[#9898a2]">No favourite cars yet</p>}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
