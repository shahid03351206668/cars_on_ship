import { useQuery } from "@tanstack/react-query"
import { authGet, authPost, getCsrfToken, getStoredSid } from "./auth"
import { BASE_URL } from "./vehicles"

const method = (name: string) => `/api/method/cars_on_ship.invoicing.${name}`

export type PayStatus = "Paid" | "Partially Paid" | "Unpaid"

export interface InvoicePayment {
  name: string // the Payment Entry; empty for credits that are not a Payment Entry
  date: string // YYYY-MM-DD, empty when not known
  amount: number
}

export interface Invoice {
  name: string // Sales Invoice number
  date: string // posting date, YYYY-MM-DD
  currency: string
  total: number
  paid: number
  outstanding: number
  status: PayStatus
  items: { description: string; amount: number }[]
  payments: InvoicePayment[]
}

export interface PaymentCar {
  name: string // COS Auction Bid
  lot_number: string
  year: string | number
  title: string
  chassis: string
  photo: string
  status: PayStatus | "No invoice"
  date: string // YYYY-MM-DD, the day the car was won
  main: Invoice | null // the vehicle invoice (the first one)
  extra: Invoice[] // additional charges
}

export const usePaymentsInvoices = () =>
  useQuery({
    queryKey: ["payments-invoices"],
    queryFn: () => authGet<{ cars: PaymentCar[] }>(method("get_payments_invoices")),
    staleTime: 30 * 1000,
  })

async function openFile(call: string, param: string, value: string, fallbackName: string, what: string) {
  const sid = getStoredSid()
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${method(call)}?${param}=${encodeURIComponent(value)}`, {
      credentials: "include",
      headers: { "X-Frappe-CSRF-Token": getCsrfToken(), ...(sid ? { "X-Frappe-Session-Id": sid } : {}) },
    })
  } catch {
    throw new Error("Could not reach the server. Please check your connection and try again.")
  }
  if (!res.ok) throw new Error(`The ${what} could not be opened. Please try again.`)
  const url = URL.createObjectURL(await res.blob())
  const win = window.open(url, "_blank")
  if (!win) {
    // pop-up blocked: download it instead
    const a = document.createElement("a")
    a.href = url
    a.download = fallbackName
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Opens the PDF of one of the user's invoices in a new tab. */
export const openInvoicePdf = (name: string) => openFile("download_invoice", "name", name, `${name}.pdf`, "invoice")

/** Opens the bill of lading (first shipping document) of one of the user's departed cars. */
export const openBillOfLading = (bid: string) => openFile("download_bill_of_lading", "bid", bid, "bill-of-lading", "document")

// ── General Purchase ─────────────────────────────────────────────────────

export interface PurchaseCar {
  name: string // COS Auction Bid
  lot_number: string
  make: string
  model: string
  year: string | number
  chassis: string
  photo: string
  auction_date: string // YYYY-MM-DD
  auction_house: string
  won_on: string // YYYY-MM-DD
  main: Invoice | null
  extra: Invoice[]
  // from the shipping stages the Auctioneer filled in; empty / false until then
  departed: boolean
  vessel: string
  booking_no: string
  etd: string
  eta: string
  bl_no: string
  has_bl: boolean // a shipping document is attached to the Shipped / Departed stage
  location: string
}

export const useGeneralPurchase = () =>
  useQuery({
    queryKey: ["general-purchase"],
    queryFn: () => authGet<{ cars: PurchaseCar[] }>(method("get_general_purchase")),
    staleTime: 30 * 1000,
  })

// ── Paying an invoice ────────────────────────────────────────────────────

export interface InvoicePayInfo {
  invoice: string
  currency: string
  outstanding: number // what the invoice still shows as unpaid
  waiting: number // already sent and waiting for our team to confirm
  due: number // outstanding minus waiting: what can be paid now
  usable: number // wallet money that is free to use
  wallet: number // the part of `due` paid from the wallet
  extra: number // the part left to deposit now (0 = the wallet covers it all)
}

export const useInvoicePayInfo = (invoice: string | null) =>
  useQuery({
    queryKey: ["invoice-pay", invoice],
    queryFn: () => authGet<InvoicePayInfo>(method("invoice_payment_info"), { invoice: invoice! }),
    enabled: !!invoice,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })

/** The wallet covers the whole invoice: apply it. */
export const payInvoiceFromWallet = (invoice: string) => authPost<{ paid: number; currency: string }>(method("pay_invoice_from_wallet"), { invoice })
