import { useQuery } from "@tanstack/react-query"
import { authGet, authPost } from "./auth"
import { uploadReceipt } from "./payments"

const japan = (name: string) => `/api/method/cars_on_ship.japan_auction.${name}`
const verification = (name: string) => `/api/method/cars_on_ship.auction_verification.${name}`

// The car the auction service found for auction house + date + lot number (see japan_auction.find_car).
export interface FoundCar {
  lot_id: string
  auction_house: string
  auction_date: string // "YYYY-MM-DD HH:MM:SS", Japan time
  lot_number: number
  make: string
  model: string
  year: number
  grade: string
  mileage: number
  colour: string
  body: string
  chassis_number: string
  transmission: string
  fuel: string
  engine_cc: number
  drive: string
  /** true = the service holds this lot's auction sheet, so the ad can be verified for free. */
  has_auction_sheet: boolean
  auction_sheet: string
}

// The auction houses a seller can pick (kept an hour on the server).
export const useAuctionHouses = () =>
  useQuery({
    queryKey: ["seller-auction-houses"],
    queryFn: () => authGet<string[]>(japan("get_auction_houses")),
    staleTime: 60 * 60 * 1000,
    retry: false,
  })

export const findCar = (auctionHouse: string, auctionDate: string, lotNumber: string) =>
  authGet<FoundCar>(japan("find_car"), { auction_house: auctionHouse, auction_date: auctionDate, lot_number: lotNumber })

// The ad was made from a car found in the auction service: the server checks the auction sheet again and verifies it.
export const claimApiVerification = (ad: string, car: Pick<FoundCar, "auction_house" | "auction_date" | "lot_number">) =>
  authPost<{ status: string }>(verification("claim_api_verification"), {
    ad,
    auction_house: car.auction_house,
    auction_date: car.auction_date.slice(0, 10),
    lot_number: String(car.lot_number),
  })

// What the verification fee is and how the wallet stands.
export interface VerificationQuote {
  fee: number
  currency: string
  balance: number
  held: number
  available: number
  /** What must still be transferred (0 when the free wallet balance covers the fee). */
  shortfall: number
}

export const useVerificationQuote = (enabled: boolean) =>
  useQuery({
    queryKey: ["verification-quote"],
    queryFn: () => authGet<VerificationQuote>(verification("get_quote")),
    enabled,
    staleTime: 0,
    gcTime: 0,
  })

// The seller asked for verification: the fee is held in their wallet; when it is short, the proof images are uploaded and
// saved with a Draft Payment Entry for the accounts team.
export async function requestVerification(v: { ad: string; mode?: string; files: File[] }) {
  const receipt: string[] = []
  for (const f of v.files) receipt.push(await uploadReceipt(f))
  return authPost<{ status: string; fee: number; payment_entry: string }>(verification("request_verification"), {
    ad: v.ad,
    mode: v.mode,
    receipt,
  })
}
