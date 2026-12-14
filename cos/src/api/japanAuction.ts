import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { authGet, getCsrfToken, getStoredSid } from "./auth"

// Live Japanese auction data. The browser only calls these Frappe functions
// (cars_on_ship.japan_auction); the backend talks to the auction API, so the
// API code never reaches the browser.
const method = (name: string) => `/api/method/cars_on_ship.japan_auction.${name}`

export interface Photo {
  medium: string // 320px wide — use wherever possible
  big: string // original size — only after the user clicks to zoom
}

// Upcoming: start time still ahead · Pending: start time passed, no result yet · Closed / Cancelled: the auction's own result
export type LotStatus = "Upcoming" | "Pending" | "Closed" | "Cancelled"

export interface AuctionLot {
  lot_id: string
  lot_number: number
  auction_type: number // 1 = USS-style auctions (small, blurred photos)
  status: LotStatus
  result: string // the auction's own result: Sold, Not Sold, Sold By Nego, Cancelled, removed, or ""
  auction_house: string
  auction_town: string
  auction_date: string // "YYYY-MM-DD HH:MM:SS" in Japan time
  make_id: number // the catalogue's mnf_id
  model_id: number // the catalogue's mdl_id
  make: string
  model: string
  year: number
  grade: string
  equipment: string
  rate: string
  rate_ext: string
  interior_rate: string
  mileage: number
  color: string
  body: string
  chassis_number: string
  transmission: string
  fuel: string
  engine_cc: number
  power_hp: string
  drive: string
  lhdrive: number
  currency: string
  start_price: number
  estimated_price: number
  finish_price: number
  recent_prices: number[]
  notes: string
  photos: Photo[]
  auction_sheet: Photo | null
  bid_close: string // "YYYY-MM-DD HH:MM:SS" Japan time: when bidding on OUR site ends (a set number of hours, 8 by default, before the auction)
  bidding_open: boolean // an upcoming lot whose bid_close has not passed yet
}

export interface LotFilters {
  make: string
  model: string
  lotNumber: string
  yearFrom: string
  yearTo: string
  mileageFrom: string
  mileageTo: string
  ccFrom: string
  ccTo: string
  chassis: string[]
  condition: string[]
  auction: string[]
  colours: string[]
  status: string[]
  gearbox: string[]
  q?: string
  date?: string // one auction day, YYYY-MM-DD
}

export type LotScope = "all" | "new" | "finished" | "cancelled"
export type LotSort = "date-asc" | "price-asc" | "price-desc" | "year-desc" | "mileage-asc"

export interface LotPage {
  lots: AuctionLot[]
  total: number
  page: number
  page_size: number
}

export interface Counted {
  name: string
  count: number
}

export interface SearchOptions {
  chassis: { value: string; label: string; count: number }[] // value = what to search with, label = what to show
  conditions: string[]
  colours: { value: string; label: string }[]
  gearboxes: { value: string; label: string }[]
  auctions: string[]
}

export interface Counters {
  japaneseAuctionVehicles: number
  pastAuctionVehicles: number
  pastAuctionsDate: string
}

// The client's exchange-rate feed. `jpy2usd` = yen per one US dollar. Currencies it
// doesn't contain (e.g. PKR) are absent, and the page shows "-" for them.
export interface Currency {
  date?: string
  jpy2usd?: number
  [code: string]: number | string | undefined
}

export interface SalesStats {
  selectedYear: string
  selectedCondition: string
  selectedBand: number | null
  ranges: string[]
  years: [string, number, number][] // year, average price, lots
  conditions: { grade: string; cells: ([number, number] | null)[]; avg: [number, number] | null }[]
}

const SLOW = 30 * 60 * 1000

export const useMakes = () =>
  useQuery({ queryKey: ["ja", "makes"], queryFn: () => authGet<Counted[]>(method("get_makes")), staleTime: SLOW })

export const useModels = (make: string) =>
  useQuery({
    queryKey: ["ja", "models", make],
    queryFn: () => authGet<Counted[]>(method("get_models"), { make }),
    enabled: !!make && make !== "Any",
    staleTime: SLOW,
  })

export const useSearchOptions = (make: string, model: string) =>
  useQuery({
    queryKey: ["ja", "options", make, model],
    queryFn: () => authGet<SearchOptions>(method("get_search_options"), { make, model }),
    staleTime: SLOW,
    placeholderData: (previous) => previous,
  })

export const useCurrency = () =>
  useQuery({
    queryKey: ["ja", "currency"],
    queryFn: () => authGet<Currency>(method("get_currency")),
    staleTime: 60 * 60 * 1000,
  })

export const useCounters = () =>
  useQuery({ queryKey: ["ja", "counters"], queryFn: () => authGet<Counters>(method("get_counters")), staleTime: SLOW })

// A search, 20 lots at a time. `filters` is only sent when the Search button is pressed.
export const useLotSearch = (filters: LotFilters, scope: LotScope, sort: LotSort, enabled = true) =>
  useInfiniteQuery({
    enabled,
    queryKey: ["ja", "search", filters, scope, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      authGet<LotPage>(method("search_lots"), {
        filters: JSON.stringify(filters),
        scope,
        sort,
        page: String(pageParam),
      }),
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
    staleTime: 60 * 1000,
  })

// The Sales Statistics page: sold cars, the latest sales first.
export interface SoldFilters {
  make: string
  model: string
  yearFrom: string
  yearTo: string
}

export const useSoldLots = (filters: SoldFilters) =>
  useInfiniteQuery({
    queryKey: ["ja", "sold", filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      authGet<LotPage>(method("search_sold_lots"), {
        page: String(pageParam),
        make: filters.make,
        model: filters.model,
        year_from: filters.yearFrom,
        year_to: filters.yearTo,
      }),
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
    staleTime: 5 * 60 * 1000,
  })

// The few lots that match what is typed in the header search box (lot number, or make / model words), asked from the
// auction service as the person types. `text` should already be debounced.
export const useLotSuggestions = (text: string) =>
  useQuery({
    enabled: text.length >= 2,
    queryKey: ["ja", "suggest", text],
    queryFn: () => authGet<LotPage>(method("search_lots"), { filters: JSON.stringify({ q: text }), scope: "all", sort: "date-asc", page: "1", page_size: "6" }),
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous,
  })

export const useTabCounts =(filters: LotFilters) =>
  useQuery({
    queryKey: ["ja", "tab-counts", filters],
    queryFn: () => authGet<Record<LotScope, number>>(method("get_tab_counts"), { filters: JSON.stringify(filters) }),
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous,
  })

// The lots a user already holds (their bids / favourites), in the order given.
export const useLotsByIds = (ids: string[], enabled = true) =>
  useQuery({
    queryKey: ["ja", "lots-by-id", ids],
    queryFn: () => authGet<AuctionLot[]>(method("get_lots_by_ids"), { lot_ids: JSON.stringify(ids) }),
    enabled: enabled && ids.length > 0,
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous,
  })

// Earlier listings of the same car (same chassis number, or same model, year, engine and exact mileage).
export const usePreviousListings = (lotId: string) =>
  useQuery({
    queryKey: ["ja", "previous", lotId],
    queryFn: () => authGet<AuctionLot[]>(method("get_previous_listings"), { lot_id: lotId }),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })

export const useLot = (lotId: string | undefined) =>
  useQuery({
    queryKey: ["ja", "lot", lotId],
    queryFn: () => authGet<AuctionLot>(method("get_lot"), { lot_id: lotId ?? "" }),
    enabled: !!lotId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  })

// One picture of a lot as a real file (the auction service's own servers do not let the browser read them, so this goes
// through our server). which = "sheet" for the auction sheet, or the photo's number (0, 1, 2...). null when it fails.
export const fetchLotImage = async (lotId: string, which: string | number, name: string): Promise<File | null> => {
  const sid = getStoredSid()
  try {
    const query = new URLSearchParams({ lot_id: lotId, which: String(which) }).toString()
    const res = await fetch(`${import.meta.env.VITE_API_BASE_URL as string}${method("get_lot_image")}?${query}`, {
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    })
    if (!res.ok) return null
    const blob = await res.blob()
    if (!blob.type.startsWith("image/") || !blob.size) return null
    const ext = blob.type.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg")
    return new File([blob], `${name}.${ext}`, { type: blob.type })
  } catch {
    return null
  }
}

export const useSalesStats = (lot: Pick<AuctionLot, "make" | "model" | "year" | "rate" | "mileage"> | undefined, year?: string) =>
  useQuery({
    queryKey: ["ja", "stats", lot?.make, lot?.model, year ?? lot?.year, lot?.rate, lot?.mileage],
    queryFn: () =>
      authGet<SalesStats>(method("get_sales_stats"), {
        make: lot!.make,
        model: lot!.model,
        year: String(year ?? lot!.year),
        rate: lot!.rate,
        mileage: String(lot!.mileage),
      }),
    enabled: !!lot,
    staleTime: SLOW,
    placeholderData: (previous) => previous,
  })

// ── Time ─────────────────────────────────────────────────────────────────
// Auction dates are Japan time (JST, UTC+9). Counting down to one has to use that
// offset; showing the date and time as written keeps them in Japan time too.
export const jstDate = (auctionDate: string) => new Date(`${auctionDate.replace(" ", "T")}+09:00`)
