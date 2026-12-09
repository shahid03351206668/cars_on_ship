import { useMemo } from "react"
import { useBidInfo, useMyLotIds, useToggleFavourite } from "@/api/auctionBids"
import { usePreviousListings } from "@/api/japanAuction"
import { useLotNav } from "@/store/lotNav"
import { ResultsHeader, ResultsRow } from "./AuctionLive"

// The Previous listings tab: the same list as the auction results, for earlier listings of this car.
export default function PreviousListings({ lotId }: { lotId: string }) {
  const listings = usePreviousListings(lotId)
  const mine = useMyLotIds()
  const toggleFav = useToggleFavourite()
  const setLotIds = useLotNav((s) => s.setIds)

  const rows = useMemo(() => listings.data ?? [], [listings.data])
  const ids = useMemo(() => rows.map((r) => r.lot_id), [rows])
  const bidInfo = useBidInfo(ids)
  const favSet = useMemo(() => new Set(mine.data?.favourites), [mine.data])

  const note = "py-16 text-center text-[14px]"
  return (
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
            onOpen={() => setLotIds(ids)}
          />
        ))}
        {listings.isLoading && <p className={`${note} text-[#9898a2]`}>Loading previous listings…</p>}
        {listings.isError && <p className={`${note} text-[#ff2d55]`}>{(listings.error as Error).message}</p>}
        {!listings.isLoading && !listings.isError && rows.length === 0 && (
          <p className={`${note} text-[#9898a2]`}>This car has no earlier listings.</p>
        )}
      </div>
    </div>
  )
}
