import { useQuery } from "@tanstack/react-query"
import { useCurrencyRates } from "./currencyRates"
import { authGet, authPost, getCsrfToken, getStoredSid } from "./auth"
import { BASE_URL } from "./vehicles"
import easypaisa from "@/assets/auction/pay-easypaisa.png"
import jazzcash from "@/assets/auction/pay-jazzcash.png"

const method = (name: string) => `/api/method/cars_on_ship.deposits.${name}`

// An account people can pay into: a Mode of Payment ticked "custom_website".
export interface PayAccount {
  name: string // the Mode of Payment's own name
  title: string // account title (custom_title)
  account: string // account number (custom_account)
  iban: string // custom_iban
  currency: string // what the person enters when they paid into this account (yen for Bank JPY ...)
  account_currency: string // the account's own currency, always
}

export interface PaymentOptions {
  currency: string // the company currency money is booked in
  jpy_rate: number | null // what 1 yen is worth in that currency (ERPNext exchange rate)
  modes: PayAccount[]
}

// "1 JPY = 0.0052 GBP", and what the typed amount is in yen; both "-" when there is no rate
export const rateText = (o?: PaymentOptions) => (o?.jpy_rate ? `1 JPY = ${Number(o.jpy_rate.toPrecision(4))} ${o.currency}` : "-")
export const yenOf = (o: PaymentOptions | undefined, amount: number) => (o?.jpy_rate && amount ? Math.round(amount / o.jpy_rate) : 0)

/** `convert(100, "JPY", "GBP")`: an amount in another currency at the latest rate; null while the rates are not known. */
export function useConvert() {
  const { data } = useCurrencyRates()
  return (amount: number, from: string, to: string): number | null => {
    if (!from || !to || from === to) return amount
    const r = data?.rates
    return r?.[from] && r?.[to] ? (amount * r[to]) / r[from] : null
  }
}

export const usePaymentOptions = () =>
  useQuery({
    queryKey: ["payment-options"],
    queryFn: () => authGet<PaymentOptions>(method("payment_options")),
    staleTime: 5 * 60 * 1000,
  })

export interface WalletPayment {
  name: string
  date: string // YYYY-MM-DD
  amount: number
  mode: string
  currency?: string // the currency it was paid in (yen for a payment into Bank JPY)
  status: "Received" | "Pending" // Pending = a draft Payment Entry the accounts team has not confirmed yet
}

export interface Wallet {
  currency: string
  balance: number // paid in and not used (from the ledger)
  on_hold: number // held for live bids
  available: number
  total_deposits: number
  jpy_rate?: number | null // what 1 yen is worth in `currency` now
  // the same figures in yen, exact (the wallet is a yen wallet)
  balance_yen?: number
  on_hold_yen?: number
  available_yen?: number
  total_deposits_yen?: number
  payments: WalletPayment[]
  // only when asked for a bid: what that bid needs in the wallet
  bid?: { balance: number; held: number; available: number; required: number; shortfall: number; top: boolean; locked: boolean }
}

export const fetchWallet = (bidAmount?: number, lotId?: string) =>
  authGet<Wallet>(method("get_wallet"), {
    ...(bidAmount ? { bid_amount: String(bidAmount) } : {}),
    ...(lotId ? { lot_id: lotId } : {}),
  })

/** "≈ 1,400,020 JPY": what a wallet amount is worth in yen at the latest rate; "" when it is already yen or no rate is known. */
export const yenText = (w: { currency: string; jpy_rate?: number | null } | undefined, amount: number) =>
  w && w.currency !== "JPY" && w.jpy_rate && amount ? `≈ ${Math.round(amount / w.jpy_rate).toLocaleString("en-US")} JPY` : ""

/** "≈ 1,400,020 JPY": the exact yen of a wallet figure; "" when the wallet is shown in yen already or there is nothing. */
export const yenLine = (yen: number | undefined, currency: string | undefined) =>
  yen && currency !== "JPY" ? `≈ ${Math.round(yen).toLocaleString("en-US")} JPY` : ""

export const walletKey = (bidAmount?: number, lotId?: string) => ["wallet", bidAmount ?? 0, lotId ?? ""]

export const useWallet = (bidAmount?: number, lotId?: string) =>
  useQuery({ queryKey: walletKey(bidAmount, lotId), queryFn: () => fetchWallet(bidAmount, lotId), staleTime: 15 * 1000 })

// What 1 yen is worth in PKR / USD / JPY, from a free live rate service (kept an hour on the server). A code that is
// missing has no rate right now, and its price shows "-".
export const useYenRates = () =>
  useQuery({
    queryKey: ["yen-rates"],
    queryFn: async () => (await authGet<{ rates: Record<string, number> }>(method("get_yen_rates"))).rates,
    staleTime: 30 * 60 * 1000,
  })

// One row of the wallet history (Seller, Buyer and Auction User share the same wallet).
export interface WalletTransaction {
  id: string
  date: string // YYYY-MM-DD
  transaction_id: string
  type: "Credit" | "Debit"
  description: string
  ship_id: string
  amount: number // + money in, - money out
  currency?: string // the currency of this row's amount
  status: "Completed" | "Pending"
}

export const useWalletTransactions = () =>
  useQuery({ queryKey: ["wallet", "transactions"], queryFn: () => authGet<WalletTransaction[]>(method("get_transactions")), staleTime: 15 * 1000 })

// Uploads the receipt image; returns its file url.
export async function uploadReceipt(file: File): Promise<string> {
  const sid = getStoredSid()
  const body = new FormData()
  body.append("file", file)
  body.append("is_private", "1")
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/api/method/upload_file`, {
      method: "POST",
      credentials: "include",
      headers: { "X-Frappe-CSRF-Token": getCsrfToken(), ...(sid ? { "X-Frappe-Session-Id": sid } : {}) },
      body,
    })
  } catch {
    throw new Error("Could not reach the server. Please check your connection and try again.")
  }
  if (res.status === 413) throw new Error("That file is too large. Please attach a smaller one.")
  if (!res.ok) throw new Error("The receipt could not be uploaded. Please try again.")
  const url = (await res.json())?.message?.file_url as string | undefined
  if (!url) throw new Error("The receipt could not be uploaded. Please try again.")
  return url
}

// A manual deposit: the images are uploaded, then saved as a Draft Payment Entry that the accounts team checks and
// submits. `bidAmount` is sent when the deposit is for a bid (the server makes sure it is at least 20% of it).
export async function sendManualDeposit(v: { mode: string; amount: number; files: File[]; bidAmount?: number; lotId?: string; invoice?: string }) {
  const receipt: string[] = []
  for (const f of v.files) receipt.push(await uploadReceipt(f))
  return authPost<{ name: string }>(method("submit_manual_deposit"), { mode: v.mode, amount: v.amount, receipt, bid_amount: v.bidAmount, lot_id: v.lotId, invoice: v.invoice })
}

// Logos we have for known wallets, matched on the Mode of Payment's name ("Easy Paisa" -> easypaisa).
const LOGOS: Record<string, string> = { easypaisa: easypaisa, jazzcash: jazzcash }
export const modeLogo = (name: string): string | undefined => LOGOS[name.toLowerCase().replace(/[^a-z]/g, "")]
