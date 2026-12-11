import { create } from "zustand"

// Ads are priced in PKR; this is the currency the visitor sees them in. It is never picked by hand:
// a signed-in user gets the currency of the country on their profile, and anyone else (a guest, or a user with no
// country set) gets a guess from the browser: the time zone first (it follows where the person really is), then the
// region of the browser's language (en-GB, en-US, ja-JP, ...).
export const CURRENCIES = ["PKR", "USD", "GBP", "JPY", "EUR"] as const
export type Currency = (typeof CURRENCIES)[number]

export const BASE_CURRENCY: Currency = "PKR"

const EURO_REGIONS = new Set(["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"])

const EURO_COUNTRIES = new Set([
  "Austria", "Belgium", "Cyprus", "Germany", "Estonia", "Spain", "Finland", "France", "Greece", "Croatia", "Ireland",
  "Italy", "Lithuania", "Luxembourg", "Latvia", "Malta", "Netherlands", "Portugal", "Slovenia", "Slovakia",
])

/** The currency of a country as named in the Country list ("United Kingdom" -> GBP); null when it is not one we show. */
export function currencyForCountry(country?: string | null): Currency | null {
  if (!country) return null
  if (country === "Pakistan") return "PKR"
  if (country === "United Kingdom") return "GBP"
  if (country === "United States") return "USD"
  if (country === "Japan") return "JPY"
  return EURO_COUNTRIES.has(country) ? "EUR" : null
}

function fromRegion(region: string): Currency | null {
  if (region === "PK") return "PKR"
  if (region === "GB") return "GBP"
  if (region === "JP") return "JPY"
  if (region === "US") return "USD"
  if (EURO_REGIONS.has(region)) return "EUR"
  return null
}

function fromTimeZone(): Currency | null {
  let zone = ""
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""
  } catch {
    return null
  }
  if (zone === "Asia/Karachi") return "PKR"
  if (zone === "Asia/Tokyo") return "JPY"
  if (zone === "Europe/London" || zone === "Europe/Belfast" || zone === "Europe/Jersey" || zone === "Europe/Guernsey" || zone === "Europe/Isle_of_Man") return "GBP"
  if (zone.startsWith("America/") || zone.startsWith("US/") || zone === "Pacific/Honolulu") return "USD"
  const euro: Record<string, string> = {
    "Europe/Berlin": "DE", "Europe/Paris": "FR", "Europe/Madrid": "ES", "Europe/Rome": "IT", "Europe/Amsterdam": "NL",
    "Europe/Brussels": "BE", "Europe/Vienna": "AT", "Europe/Dublin": "IE", "Europe/Lisbon": "PT", "Europe/Athens": "GR",
    "Europe/Helsinki": "FI", "Europe/Luxembourg": "LU", "Europe/Malta": "MT", "Europe/Tallinn": "EE", "Europe/Riga": "LV",
    "Europe/Vilnius": "LT", "Europe/Bratislava": "SK", "Europe/Ljubljana": "SI", "Europe/Zagreb": "HR",
  }
  return euro[zone] ? "EUR" : null
}

function fromLanguage(): Currency | null {
  const langs = typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const tag of langs) {
    const region = tag?.split("-")[1]?.toUpperCase()
    const found = region ? fromRegion(region) : null
    if (found) return found
  }
  return null
}

/** The currency guessed from the browser; PKR when nothing is recognised. */
export function detectCurrency(): Currency {
  return fromTimeZone() ?? fromLanguage() ?? BASE_CURRENCY
}

interface CurrencyState {
  currency: Currency
  /**
   * Called with the signed-in user's profile country (null for a guest, or when the profile has no country).
   * A country we show a currency for decides it; anything else falls back to the browser's guess.
   */
  applyCountry: (country?: string | null) => void
}

export const useCurrencyStore = create<CurrencyState>((set) => ({
  currency: detectCurrency(),
  applyCountry: (country) => set({ currency: currencyForCountry(country) ?? detectCurrency() }),
}))
