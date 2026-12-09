import { useMemo, useState } from "react"
import { ChevronDown } from "lucide-react"
import { useBidInfo, useMyLotIds, useToggleFavourite } from "@/api/auctionBids"
import { useLotsByIds, type AuctionLot } from "@/api/japanAuction"
import { useAuthStore } from "@/store/auth"
import { useLotNav } from "@/store/lotNav"
import { useRecentlyWatchedLots } from "@/store/useRecentlyWatchedLots"
import { ResultsHeader, ResultsRow } from "./AuctionLive"

type DaysFilter = "All" | "Today" | "Yesterday" | "Last 7 days" | "Last 30 days"
const DAYS: DaysFilter[] = ["All", "Today", "Yesterday", "Last 7 days", "Last 30 days"]

// Whole calendar days between now and the moment of viewing (so "yesterday 11pm" and "today 1am" are 1 day apart).
const dayDiff = (ts: number) => {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.round((start(new Date()) - start(new Date(ts))) / 86_400_000)
}

const inFilter = (diff: number, f: DaysFilter) =>
  f === "Today" ? diff <= 0 : f === "Yesterday" ? diff === 1 : f === "Last 7 days" ? diff <= 6 : f === "Last 30 days" ? diff <= 29 : true

const labelOf = (diff: number) => (diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : `${diff} days ago`)
const dateOf = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })

export default function AuctionRecentlyWatched() {
  const [days, setDays] = useState<DaysFilter>("All")
  const user = useAuthStore((s) => s.user?.name) ?? ""
  const watched = useRecentlyWatchedLots((s) => s.byUser[user])
  const clearAll = useRecentlyWatchedLots((s) => s.clearAll)
  const setLotIds = useLotNav((s) => s.setIds)

  const ids = useMemo(() => watched?.ids ?? [], [watched])
  const lots = useLotsByIds(ids)
  const bidInfo = useBidInfo(ids)
  const favourites = useMyLotIds().data?.favourites
  const favSet = useMemo(() => new Set(favourites), [favourites])
  const toggleFav = useToggleFavourite()

  // the lots that are still on the auction service, grouped by the day they were viewed
  const groups = useMemo(() => {
    const byId = new Map((lots.data ?? []).map((l) => [l.lot_id, l]))
    const order: string[] = []
    const map = new Map<string, { date: string; lots: AuctionLot[] }>()
    for (const id of ids) {
      const lot = byId.get(id)
      const ts = watched?.viewedAt[id]
      if (!lot || ts === undefined) continue
      const diff = dayDiff(ts)
      if (!inFilter(diff, days)) continue
      const label = labelOf(diff)
      if (!map.has(label)) {
        order.push(label)
        map.set(label, { date: dateOf(ts), lots: [] })
      }
      map.get(label)!.lots.push(lot)
    }
    return order.map((label) => ({ label, ...map.get(label)! }))
  }, [ids, lots.data, watched, days])

  const shown = groups.flatMap((g) => g.lots.map((l) => l.lot_id))
  const error = lots.error as Error | null

  return (
    <div className="mx-auto w-full max-w-none space-y-[13px]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">
          Recently Watched <span className="font-normal text-[#9898a2]">({ids.length})</span>
        </h1>
        <div className="flex items-center gap-[14px]">
          {ids.length > 0 && (
            <button
              type="button"
              onClick={() => clearAll(user)}
              className="h-[48px] rounded-[10px] border border-[#d8d8d8] bg-white px-5 text-[14px] font-medium text-[#212123] hover:bg-[#f7f7f7]"
            >
              Clear all
            </button>
          )}
          <label className="flex items-center gap-[14px] text-[14px] font-medium text-[#212123]">
            Filter by days
            <span className="relative block">
              <select
                value={days}
                onChange={(e) => setDays(e.target.value as DaysFilter)}
                className="h-[48px] w-[167px] appearance-none rounded-[10px] border border-[#d8d8d8] bg-white pl-[19px] pr-10 text-[14px] font-normal text-[#2e2e2e] outline-none focus:border-[#f0652e]"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-[14px] top-1/2 size-5 -translate-y-1/2" />
            </span>
          </label>
        </div>
      </div>

      <section className="overflow-hidden rounded-[10px] bg-white">
        <div className="overflow-x-auto">
          <div className="min-w-[1140px] pb-[6px]">
            <ResultsHeader />
            {groups.map((g) => (
              <div key={g.label}>
                <div className="flex items-center gap-3 px-[10px] pb-[4px] pt-[18px]">
                  <h2 className="text-[16px] font-medium text-[#212123]">{g.label}</h2>
                  <span className="text-[13px] text-[#9898a2]">{g.date}</span>
                  <span className="h-px flex-1 bg-[#ececec]" />
                </div>
                {g.lots.map((lot) => (
                  <ResultsRow
                    key={lot.lot_id}
                    lot={lot}
                    fav={favSet.has(lot.lot_id)}
                    info={bidInfo.data?.[lot.lot_id]}
                    onFav={() => toggleFav.mutate(lot.lot_id)}
                    onOpen={() => setLotIds(shown)}
                  />
                ))}
              </div>
            ))}
            {lots.isLoading && ids.length > 0 && <p className="py-16 text-center text-[14px] text-[#9898a2]">Loading vehicles…</p>}
            {error && <p className="py-16 text-center text-[14px] text-[#ff2d55]">{error.message}</p>}
            {!lots.isLoading && !error && groups.length === 0 && (
              <p className="py-16 text-center text-[14px] text-[#9898a2]">
                {ids.length === 0 ? "Cars you open appear here, grouped by the day you viewed them." : "No cars were viewed in that period."}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
