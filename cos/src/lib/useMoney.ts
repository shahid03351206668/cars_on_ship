import { useCallback } from "react"
import { useCurrencyRates } from "@/api/currencyRates"
import { BASE_CURRENCY, useCurrencyStore } from "@/store/currency"

const LOCALE: Record<string, string> = { PKR: "en-PK", USD: "en-US", GBP: "en-GB", JPY: "ja-JP", EUR: "de-DE" }

/**
 * Shows an ad price (stored in PKR) in the visitor's currency.
 *
 *   const money = useMoney()
 *   money(2500000)  ->  "PKR 2,500,000"   (visitor on PKR, or no rates yet)
 *                       "≈ £6,950"         (any other currency: an estimate)
 *
 * Display only. Offers, budgets, wallets and everything a user types stay in PKR.
 * Without a usable rate this quietly falls back to PKR rather than showing a wrong number.
 */
export function useMoney() {
  const currency = useCurrencyStore((s) => s.currency)
  const { data } = useCurrencyRates()
  const rate = currency === BASE_CURRENCY ? 1 : data?.rates?.[currency]

  return useCallback(
    (pkr: number | string | null | undefined): string | null => {
      const n = Number(pkr)
      if (pkr == null || pkr === "" || !Number.isFinite(n)) return null
      if (currency === BASE_CURRENCY || !rate) return `PKR ${n.toLocaleString()}`
      const converted = new Intl.NumberFormat(LOCALE[currency] ?? "en", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(n * rate)
      return `≈ ${converted}`
    },
    [currency, rate]
  )
}
