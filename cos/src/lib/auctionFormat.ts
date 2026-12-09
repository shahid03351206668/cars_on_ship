// Auction pages never invent a value: anything the auction service doesn't give
// us is shown as "-", so it is clear which data is missing.
export const DASH = "-"

// text: empty / missing → "-"
export const textOr = (value: string | number | null | undefined) =>
  value === undefined || value === null || String(value).trim() === "" ? DASH : String(value)

// numbers where 0 means "not given" (prices, year, engine size) → "-"
export const numberOr = (value: number | null | undefined, format: (n: number) => string = (n) => String(n)) =>
  value ? format(value) : DASH

export const spaced = (n: number) => Math.round(n).toLocaleString("en-US").replace(/,/g, " ")

// 4,500,000 PKR
export const money = (n: number, currency: string) => `${Math.round(n).toLocaleString("en-US")} ${currency}`
// 2026-11-10 -> 10-11-2026 ("" when there is no date)
export const dmy = (iso: string) => (iso ? iso.split("-").reverse().join("-") : "")
