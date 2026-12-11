/**
 * What a user may type into a price or offer box: whole numbers only. Letters, "-", "+", "e" and "." are dropped,
 * leading zeros are removed ("090" becomes "90", "0" becomes empty), and the length is capped so it can never go
 * past the largest price the app accepts.
 */
export function cleanAmount(value: string, maxDigits = 10): string {
  return value.replace(/\D/g, "").replace(/^0+/, "").slice(0, maxDigits)
}
