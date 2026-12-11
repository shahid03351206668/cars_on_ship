// The car card a buyer's first "Message" about an ad puts in the chat.
// It travels as an ordinary Text message: the body starts with this marker
// followed by a compact JSON summary (built server-side in chat.py).

export const AD_CARD_MARKER = "[[ad-card]]"

export interface AdCardData {
  ad: string
  seller?: string
  title?: string
  /** e.g. "3.0 D-4D VX 5dr (8 Seat)" */
  variant?: string | null
  price?: number | string | null
  currency?: string | null
  image?: string | null
}

export function parseAdCard(message?: string | null): AdCardData | null {
  if (!message || !message.startsWith(AD_CARD_MARKER)) return null
  try {
    return JSON.parse(message.slice(AD_CARD_MARKER.length)) as AdCardData
  } catch {
    return null
  }
}
