import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import { authGet, authPost } from "./auth"

// The Auctioneer's dashboard. Everything comes from our own COS Auction Bid doctype through
// cars_on_ship.auctioneer; only a person with the Auctioneer role may call it.
const method = (name: string) => `/api/method/cars_on_ship.auctioneer.${name}`
const KEY = ["auctioneer"]

export type LotStatus = "awaiting" | "won" | "lost" | "unsold" | "negotiation"

/** One lot (all the bids on it grouped together). */
export interface AuctioneerLot {
  no: number
  lot_id: string
  bid: string // the top bid
  id: string // COS-<lot number>
  year: number
  title: string
  chassis: string
  house: string
  amount: number // highest bid (the price for a won car)
  bids: number
  bidder: string // highest bidder, "Ahmed K."
  auction_date: string // "Nov 11, 2026"
  photo: string
  status: LotStatus
  stage: number // the highest completed shipping stage of a won car, 0 otherwise
  done?: number[] // every completed stage (won cars lists only)
  bid_status?: string // History only: the status of this one bid (Pending, Underbid, Won, ...)
}

/** A lot found by the header search, with its auction day as YYYY-MM-DD. */
export type FoundCar = AuctioneerLot & { date: string }

/** The cars that have bids and match the typed text (car name, lot number, chassis, bidder, auction house). `text` should be debounced. */
export const useSearchCars = (text: string) =>
  useQuery({
    enabled: text.length >= 2,
    queryKey: [...KEY, "search", text],
    queryFn: () => authGet<FoundCar[]>(method("search_cars"), { search: text }),
    staleTime: 30 * 1000,
    placeholderData: (previous) => previous,
  })

export interface StageField {
  key: string
  label: string
  type: "text" | "location" | "date" | "select" | "longtext" | "attach"
  required: boolean
  options: string[]
  limit: number // most files for an attach field
  placeholder: string
}

/** How a stage is filled: "auto" (the win), "locked" (Payment Confirmed, filled by the system), "tick" (no form, only ticked) or "form". */
export interface Stage {
  title: string
  text: string
  kind: "auto" | "locked" | "tick" | "form"
  heading: string
  fields: StageField[]
}

/** What was saved on one completed stage. Values are text, or a list of file links for attach fields. */
export interface StageDetail {
  on: string
  by: string
  data: Record<string, string | string[]>
}

export const useStageDetails = (bid: string) =>
  useQuery({ queryKey: [...KEY, "stage", bid], queryFn: () => authGet<Record<string, StageDetail>>(method("get_stage_details"), { bid }) })

export interface Dashboard {
  scope: { all: boolean; houses: string[] } // the auction houses this Auctioneer works (all = every house)
  total: { value: number; change: number }
  won: { value: number; rate: number }
  awaiting: { value: number; delay_hours: number }
  unsold: { value: number; last_month: number }
  lost: { value: number; percent: number }
  negotiation: { value: number; change: number }
}

/** The ranges of the dashboard's filter, in days. */
export const DASHBOARD_RANGES = [
  { days: 7, label: "1 week", period: "week" },
  { days: 30, label: "1 month", period: "month" },
  { days: 90, label: "3 months", period: "3 months" },
  { days: 180, label: "6 months", period: "6 months" },
  { days: 365, label: "1 year", period: "year" },
  { days: 730, label: "2 years", period: "2 years" },
] as const

export const useDashboard = (days = 30) =>
  useQuery({
    queryKey: [...KEY, "dashboard", days],
    queryFn: () => authGet<Dashboard>(method("get_dashboard"), { days: String(days) }),
    staleTime: 30 * 1000,
    placeholderData: (previous) => previous,
  })

export interface AuctionDay {
  date: string // YYYY-MM-DD
  count: number
}

/** Days with lots: one month (for the calendar) or the latest 60 days when no month is given. */
export const useDays = (year?: number, month?: number) =>
  useQuery({
    queryKey: [...KEY, "days", year ?? 0, month ?? 0],
    queryFn: () => authGet<AuctionDay[]>(method("get_days"), year && month ? { year: String(year), month: String(month) } : undefined),
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous,
  })

export interface DayResults {
  date: string
  stats: { total: number; change: number; won: number; success_rate: number; lost: number; lost_percent: number; unsold: number; unsold_percent: number }
  tabs: Record<"all" | LotStatus, number>
  total_results: number
  page: number
  pages: number
  rows: AuctioneerLot[]
}

export const PAGE_SIZE = 20

export interface HistoryResults {
  stages: Stage[]
  tabs: Record<"all" | LotStatus, number>
  total_results: number
  page: number
  pages: number
  rows: AuctioneerLot[]
}

/** History: every bid placed on the cars, one row per bid, 20 to a page. */
export const useHistory = (search: string, status: string, page: number, date = "") =>
  useQuery({
    queryKey: [...KEY, "history", search, status, page, date],
    queryFn: () => authGet<HistoryResults>(method("get_history"), { search, status, date, page: String(page), page_size: String(PAGE_SIZE) }),
    staleTime: 30 * 1000,
    placeholderData: (previous) => previous,
  })

export const useDayResults = (date: string, status: string, page: number, time = "") =>
  useQuery({
    queryKey: [...KEY, "day", date, time, status, page],
    queryFn: () => authGet<DayResults>(method("get_day_results"), { date, time, status, page: String(page), page_size: String(PAGE_SIZE) }),
    enabled: !!date,
    placeholderData: (previous) => previous,
  })

/** All the lots of a day (for the Export file). */
export const fetchAllDayResults = (date: string, status: string, time = "") =>
  authGet<DayResults>(method("get_day_results"), { date, time, status, page: "1", page_size: "1000" })

/** The start times of the lots on one auction day (the Time box next to the date). */
export const useDayTimes = (date: string) =>
  useQuery({
    queryKey: [...KEY, "times", date],
    queryFn: () => authGet<{ time: string; count: number }[]>(method("get_day_times"), { date }),
    enabled: !!date,
    staleTime: 60 * 1000,
  })

export const useRecordResult = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { lot_id: string; result: string; price: number; reference: string; notes: string }) => authPost<{ status: LotStatus }>(method("record_result"), v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY })
      toast.success("Auction result saved.", { duration: 2500 })
    },
    onError: (e: Error) => toast.error(e.message, { duration: 2500 }),
  })
}

export interface WinningCars {
  stats: {
    won: number
    won_this_month: number
    in_progress: number
    in_progress_percent: number
    payment_pending: number
    payment_percent: number
    departed: number
    departed_percent: number
  }
  stages: Stage[]
  rows: AuctioneerLot[]
}

export const useWinningCars = () => useQuery({ queryKey: [...KEY, "winning"], queryFn: () => authGet<WinningCars>(method("get_winning_cars")), staleTime: 30 * 1000 })

export interface ShippedCars {
  stages: Stage[]
  rows: AuctioneerLot[]
}

export const useShippedCars = () => useQuery({ queryKey: [...KEY, "shipped"], queryFn: () => authGet<ShippedCars>(method("get_shipped_cars")), staleTime: 30 * 1000 })

export const useUndoStage = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { bid: string; stage: number }) => authPost<{ stage: number }>(method("undo_stage"), v),
    onSuccess: (_data, v) => {
      qc.invalidateQueries({ queryKey: KEY })
      toast.success(`Stage ${String(v.stage).padStart(2, "0")} was undone.`, { duration: 2500 })
    },
    onError: (e: Error) => toast.error(e.message, { duration: 2500 }),
  })
}

/** Saves one stage (its form, or just ticks it). Any stage can be saved at any time. Attached files must already be uploaded. */
export const useSaveStage = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { bid: string; stage: number; data: Record<string, string | string[]> }) =>
      authPost<{ stage: number }>(method("save_stage"), { bid: v.bid, stage: v.stage, data: JSON.stringify(v.data) }),
    onSuccess: (_data, v) => {
      qc.invalidateQueries({ queryKey: KEY })
      toast.success(`Stage ${String(v.stage).padStart(2, "0")} saved.`, { duration: 2500 })
    },
    onError: (e: Error) => toast.error(e.message, { duration: 2500 }),
  })
}

/** One car's bids from our Auction Users (highest first) and where the car stands. `lot` is null when nobody bid on it. */
export interface LotBids {
  lot: AuctioneerLot | null
  bids: { name: string; bidder: string; amount: number; status: string; placed: string }[]
}

export const useLotBids = (lotId: string | undefined) =>
  useQuery({ enabled: !!lotId, queryKey: [...KEY, "lot-bids", lotId], queryFn: () => authGet<LotBids>(method("get_lot_bids"), { lot_id: lotId! }), staleTime: 15 * 1000 })
