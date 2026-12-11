import { useQuery } from "@tanstack/react-query"

// How much of each currency one PKR is worth, kept by our server (cars_on_ship.currency_rates)
// and refreshed there every few hours. Open to guests: the public ad pages show converted prices too.
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

export interface CurrencyRates {
  base: string
  rates: Record<string, number> // {} when the server has none yet
  updated: string | null
}

async function fetchRates(): Promise<CurrencyRates> {
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.currency_rates.get_rates`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  return data.message as CurrencyRates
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
