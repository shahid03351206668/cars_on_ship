// The card a seller's first "Message" about a Car Request puts in the chat.
// It travels as an ordinary Text message: the body starts with this marker
// followed by a compact JSON summary (built server-side in chat.py).

export const REQUEST_CARD_MARKER = "[[request-car]]"

export interface RequestCardData {
  request: string
  make?: string
  model?: string
  variant?: string
  colour?: string
  from_year?: string | number
  to_year?: string | number
  mileage?: number | string
  condition?: string
  from_budget?: number | string
  to_budget?: number | string
}

export function isRequestCardMessage(message?: string | null): boolean {
  return !!message && message.startsWith(REQUEST_CARD_MARKER)
}

export function parseRequestCard(message?: string | null): RequestCardData | null {
  if (!isRequestCardMessage(message)) return null
  try {
    return JSON.parse((message as string).slice(REQUEST_CARD_MARKER.length)) as RequestCardData
  } catch {
    return null
  }
}
