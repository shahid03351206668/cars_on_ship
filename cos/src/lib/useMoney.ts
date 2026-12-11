import { useCallback } from "react"
import { useCurrencyRates } from "@/api/currencyRates"
import { BASE_CURRENCY, useCurrencyStore } from "@/store/currency"

const LOCALE: Record<string, string> = { PKR: "en-PK", USD: "en-US", GBP: "en-GB", JPY: "ja-JP", EUR: "de-DE" }

function plain(n: number, currency: string): string {
  if (currency === BASE_CURRENCY) return `PKR ${n.toLocaleString()}`
  return new Intl.NumberFormat(LOCALE[currency] ?? "en", { style: "currency", currency, maximumFractionDigits: 0 }).format(n)
}

/**
 * Shows an amount in the visitor's currency.
 *
 *   const money = useMoney()
 *   money(2500000)         // an ad price in PKR   -> "≈ £6,950"  (or "PKR 2,500,000" for a PKR visitor)
 *   money(5000, "GBP")     // an amount in GBP     -> "£5,000" for a GBP visitor, "≈ PKR..." for others
 *
 * A figure already in the visitor's currency is shown exactly. Any other is converted at today's rate and marked "≈"
 * as an estimate. Without a usable rate it falls back to the amount in its own currency, never a wrong number.
 * Display only: what the user types is sent in the currency they typed it in.
 */
export function useMoney() {
  const currency = useCurrencyStore((s) => s.currency)
  const { data } = useCurrencyRates()
  const rates = data?.rates

  return useCallback(
    (amount: number | string | null | undefined, from: string = BASE_CURRENCY): string | null => {
      const n = Number(amount)
      if (amount == null || amount === "" || !Number.isFinite(n)) return null
      if (from === currency) return plain(n, currency)
      const fromRate = from === BASE_CURRENCY ? 1 : rates?.[from]
      const toRate = currency === BASE_CURRENCY ? 1 : rates?.[currency]
      if (!fromRate || !toRate) return plain(n, from)
      return `≈ ${plain((n / fromRate) * toRate, currency)}`
    },
    [currency, rates]
  )
}

/** What an offer carries about its money (see cars_on_ship.api: currency typed, binding amount in the ad's currency). */
export interface OfferAmount {
  amount: number
  currency?: string
  amount_in_ad_currency?: number
  ad_currency?: string
}

/**
 * An offer in the visitor's currency. If it was typed in the visitor's own currency that exact figure is shown;
 * otherwise the binding figure (in the ad's currency) is converted.
 */
export function useOfferMoney() {
  const money = useMoney()
  const viewer = useCurrencyStore((s) => s.currency)
  return useCallback(
    (o: OfferAmount): string | null => {
      const typed = o.currency || BASE_CURRENCY
      if (typed === viewer || o.amount_in_ad_currency == null) return money(o.amount, typed)
      return money(o.amount_in_ad_currency, o.ad_currency || BASE_CURRENCY)
    },
    [money, viewer]
  )
}

/** The visitor's currency, for labels like "Offer Price (GBP)". */
export const useViewerCurrency = () => useCurrencyStore((s) => s.currency)
