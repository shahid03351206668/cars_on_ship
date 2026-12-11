import { useQuery } from "@tanstack/react-query"
import { BASE_CURRENCY, useCurrencyStore } from "@/store/currency"

// How much of each currency one PKR is worth, kept by our server (cars_on_ship.currency_rates)
// and refreshed there every few hours. Open to guests: the public ad pages show converted prices too.
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

export interface CurrencyRates {
  base: string
  rates: Record<string, number> // {} when the server has none yet
  updated: string | null
}

// The last rates the page received, for code that runs outside React (the ad search converts price filters with it).
let latest: Record<string, number> = {}

async function fetchRates(): Promise<CurrencyRates> {
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.currency_rates.get_rates`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  latest = (data.message as CurrencyRates)?.rates ?? {}
  return data.message as CurrencyRates
}

/**
 * A price the visitor typed in their own currency (a filter), as PKR for the ad search, which compares in PKR.
 * Waits for the rates when they have not arrived yet, so a filter never goes out unconverted by accident.
 */
export async function viewerAmountToPkr(amount: string | number): Promise<string> {
  const currency = useCurrencyStore.getState().currency
  const n = Number(amount)
  if (currency === BASE_CURRENCY || !Number.isFinite(n)) return String(amount)
  if (!latest[currency]) {
    try {
      await fetchRates()
    } catch {
      return String(amount)
    }
  }
  const rate = latest[currency]
  return rate ? String(Math.round(n / rate)) : String(amount)
}

export const useCurrencyRates = () =>
  useQuery({
    queryKey: ["currency-rates"],
    queryFn: fetchRates,
    staleTime: 60 * 60 * 1000,
    gcTime: 6 * 60 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  })
