// Rules shared by the profile pages (Auction User and Auctioneer). The same rules as the seller's profile page.
export const E164_MAX_DIGITS = 15
export const MIN_PHONE_DIGITS = 7
export const MAX_FULL_NAME_LENGTH = 100
export const MAX_COMPANY_LENGTH = 150
export const MAX_CODE_LENGTH = 50
export const MAX_EMAIL_LENGTH = 254
export const FULL_NAME_REGEX = /^[A-Za-zÀ-ſ][A-Za-zÀ-ſ'’.\-\s]{1,99}$/
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// digits and one leading "+" only, no more than 15 digits
export function sanitizePhoneInput(value: string): string {
  let cleaned = value.replace(/[^\d+\s]/g, "")
  cleaned = cleaned[0] === "+" ? "+" + cleaned.slice(1).replace(/\+/g, "") : cleaned.replace(/\+/g, "")
  let digits = 0
  let out = ""
  for (const ch of cleaned) {
    if (/\d/.test(ch)) {
      if (digits >= E164_MAX_DIGITS) continue
      digits += 1
    }
    out += ch
  }
  return out
}

export function isValidPhone(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === "") return true // optional
  const digitsOnly = trimmed.replace(/^\+/, "").replace(/\s/g, "")
  return /^\d+$/.test(digitsOnly) && digitsOnly.length >= MIN_PHONE_DIGITS && digitsOnly.length <= E164_MAX_DIGITS
}

export const phoneMessage = (label: string) => `${label} must be numeric, between ${MIN_PHONE_DIGITS} and ${E164_MAX_DIGITS} digits.`
export const inList = (value: string, names: string[]) => !value.trim() || names.some((n) => n.toLowerCase() === value.trim().toLowerCase())
export const canonical = (value: string, names: string[]) => names.find((n) => n.toLowerCase() === value.trim().toLowerCase()) ?? ""

