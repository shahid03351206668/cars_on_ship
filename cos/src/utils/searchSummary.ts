import type { SearchFilters } from "@/api/savedSearches"

function range(from?: string, to?: string): string {
  if (from && to) return from === to ? from : `${from} - ${to}`
  if (from) return `${from}+`
  if (to) return `up to ${to}`
  return ""
}

// "Toyota Prado 2018 - 2026" — page heading above the results.
export function buildSearchHeading(f: SearchFilters): string {
  const parts = [f.make, f.model, range(f.yearFrom, f.yearTo)].filter(Boolean)
  return parts.length ? parts.join(" ") : "All Cars"
}

const LIST_LABELS: [keyof SearchFilters, string][] = [
  ["vehicleStatuses", "Status"],
  ["gearboxes", "Gearbox"],
  ["bodyTypes", "Body Type"],
  ["colours", "Colour"],
  ["doors", "Doors"],
  ["seats", "Seats"],
  ["fuelTypes", "Fuel"],
  ["accelerations", "Acceleration"],
  ["driveTypes", "Drive"],
  ["bootSpaces", "Boot Space"],
  ["sellerTypes", "Seller"],
]

const SCALAR_LABELS: [keyof SearchFilters, string][] = [
  ["eta", "ETA"],
  ["fromCountry", "From Country"],
  ["toCountry", "To Country"],
  ["fromPort", "From Port"],
  ["toPort", "To Port"],
  ["fromCity", "From City"],
  ["toCity", "To City"],
]

// "Make: Toyota / Model: Prado / Year: 2018 - 2026 / Mileage: 20000" — one
// line per saved search in the Saved Searches list.
export function buildSearchSummary(f: SearchFilters): string {
  const parts: string[] = []
  if (f.make) parts.push(`Make: ${f.make}`)
  if (f.model) parts.push(`Model: ${f.model}`)
  const year = range(f.yearFrom, f.yearTo)
  if (year) parts.push(`Year: ${year}`)
  const mileage = range(f.mileageFrom, f.mileageTo)
  if (mileage) parts.push(`Mileage: ${mileage}`)
  const price = range(f.priceFrom, f.priceTo)
  if (price) parts.push(`Price: ${price}`)
  const engine = range(f.engineSizeFrom, f.engineSizeTo)
  if (engine) parts.push(`Engine: ${engine}`)
  for (const [key, label] of SCALAR_LABELS) {
    const v = f[key]
    if (typeof v === "string" && v) parts.push(`${label}: ${v}`)
  }
  for (const [key, label] of LIST_LABELS) {
    const v = f[key]
    if (Array.isArray(v) && v.length) parts.push(`${label}: ${v.join(", ")}`)
  }
  const posted = range(f.fromPostingDate, f.toPostingDate)
  if (posted) parts.push(`Posted: ${posted}`)
  return parts.length ? parts.join(" / ") : "All cars"
}
