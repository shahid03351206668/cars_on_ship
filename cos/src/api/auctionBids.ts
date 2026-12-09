import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import { authGet, authPost } from "./auth"

// A user's bids on the auction lots. These live in our own DocType (the person in
// Japan places the bid for them); the Frappe functions are cars_on_ship.auction_bids.
const method = (name: string) => `/api/method/cars_on_ship.auction_bids.${name}`

export interface AuctionBid {
  name: string
  lot_id: string
  amount: number
  final_price: number // what the lot sold for (0 until the agent records it)
  status: "Pending" | "Underbid" | "Placed in Japan" | "Won" | "Lost" | "Unsold" | "Negotiation" | "Cancelled"
  created: string // "YYYY-MM-DD HH:MM:SS"
  can_change: boolean // still "Under Review" and before 8:00 JST on auction day
}

const MINE = ["ja", "mine"]

// What the results table shows next to a lot: the user's own bid and the highest bid of the other users (amount only).
export interface BidInfo {
  mine: AuctionBid | null
  top_other: number
  count: number // how many bids the lot has, from all users
}

// `pollMs`: ask again this often (only while the tab is open and visible), so the numbers update without a page refresh
export const useBidInfo = (lotIds: string[], pollMs?: number) =>
  useQuery({
    queryKey: ["ja", "bidinfo", lotIds],
    queryFn: () => authGet<Record<string, BidInfo>>(method("get_bid_info"), { lot_ids: JSON.stringify(lotIds) }),
    enabled: lotIds.length > 0,
    staleTime: 30 * 1000,
    refetchInterval: pollMs,
    placeholderData: (previous) => previous,
  })

// One bid on a lot, as every user sees it: the amount, its status and when, and whether it is the user's own (never who else bid).
export interface LotBid {
  amount: number
  status: AuctionBid["status"]
  created: string
  mine: boolean
}

export const useLotBids = (lotId: string) =>
  useQuery({
    queryKey: ["ja", "lotbids", lotId],
    queryFn: () => authGet<LotBid[]>(method("get_lot_bids"), { lot_id: lotId }),
    staleTime: 15 * 1000,
    refetchInterval: 30 * 1000,
    placeholderData: (previous) => previous,
  })

// The lots the user bid on and favourited (IDs only; the lots themselves are fetched by ID).
export interface MyLotIds {
  bids: string[]
  favourites: string[]
}

export const useMyLotIds = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: MINE,
    queryFn: () => authGet<MyLotIds>(method("get_my_lot_ids")),
    staleTime: 60 * 1000,
  })

export const useToggleFavourite = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (lotId: string) => authPost<{ favourite: boolean }>(method("toggle_favourite"), { lot_id: lotId }),
    // the heart changes at once; it goes back if the server says no
    onMutate: async (lotId) => {
      await qc.cancelQueries({ queryKey: MINE })
      const before = qc.getQueryData<MyLotIds>(MINE)
      if (before) {
        const has = before.favourites.includes(lotId)
        qc.setQueryData<MyLotIds>(MINE, { ...before, favourites: has ? before.favourites.filter((i) => i !== lotId) : [lotId, ...before.favourites] })
      }
      return { before }
    },
    onError: (e, _id, ctx) => {
      if (ctx?.before) qc.setQueryData(MINE, ctx.before)
      toast.error(e.message, { duration: 2500 })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: MINE }),
  })
}

export const useMyBid = (lotId: string) =>
  useQuery({
    queryKey: ["ja", "bid", lotId],
    queryFn: () => authGet<AuctionBid | null>(method("get_my_bid"), { lot_id: lotId }),
    retry: false,
  })

// Every change returns the bid as it is now, so the lot page updates without another request.
const useBidMutation = <V>(lotId: string, call: (v: V) => Promise<AuctionBid>) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: call,
    onSuccess: (bid) => {
      qc.setQueryData(["ja", "bid", lotId], bid.status === "Cancelled" ? null : bid)
      // the results table, My Bids and the pinned rows read the same bids
      qc.invalidateQueries({ queryKey: ["ja", "bidinfo"] })
      qc.invalidateQueries({ queryKey: ["ja", "lotbids"] })
      qc.invalidateQueries({ queryKey: ["ja", "dashboard"] })
      qc.invalidateQueries({ queryKey: MINE })
    },
  })
}

export const usePlaceBid = (lotId: string) =>
  useBidMutation(lotId, (amount: number) => authPost<AuctionBid>(method("place_bid"), { lot_id: lotId, amount }))

export const useUpdateBid = (lotId: string) =>
  useBidMutation(lotId, (v: { name: string; amount: number }) => authPost<AuctionBid>(method("update_bid"), v))

export const useCancelBid = (lotId: string) =>
  useBidMutation(lotId, (name: string) => authPost<AuctionBid>(method("cancel_bid"), { name }))

// ── The dashboard and the winning bids (cars the user has won) ──────────────

/** One bid on the dashboard slider: a won car, or a bid still waiting for its result. */
export interface DashboardBid {
  name: string
  lot_id: string
  status: "won" | "active"
  title: string
  auction_date: string // "YYYY-MM-DD HH:MM" in Japan time
  auction_house: string
  my_bid: number
  average_price: number // 0 when the lot had none
  sold_price: number
  photo: string
  stage: number // shipping stage of a won car
  can_change: boolean // an active bid that can still be cancelled
}

export interface AuctionDashboardData {
  cars_won: number
  in_shipping: number
  departed: number
  favourites: number
  requested_cars: number
  bids: DashboardBid[]
}

export const useAuctionDashboard = () =>
  useQuery({
    queryKey: ["ja", "dashboard"],
    queryFn: () => authGet<AuctionDashboardData>(method("get_dashboard")),
    staleTime: 30 * 1000,
  })

export interface WinningBid extends DashboardBid {
  chassis: string
  lot_number: string
  completed: Record<string, string> // stage number -> when it was ticked
}

export interface WinningBids {
  stages: { title: string; text: string }[]
  bids: WinningBid[]
}

export const useWinningBids = () =>
  useQuery({
    queryKey: ["ja", "winning"],
    queryFn: () => authGet<WinningBids>(method("get_winning_bids")),
    staleTime: 30 * 1000,
  })

/** The port the user chose on Profile & Settings (where their cars arrive). Empty when none is set. */
export const useMyPort = () =>
  useQuery({
    queryKey: ["saler-profile"],
    queryFn: () => authGet<{ image: string | null; full_name: string; default_port?: string | null }>("/api/method/cars_on_ship.api.get_my_profile"),
    staleTime: 5 * 60 * 1000,
    retry: false,
    select: (p) => p.default_port ?? "",
  })
