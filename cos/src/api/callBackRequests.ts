// Seller-side call-back requests + the "Requested Cars" sidebar count.
// Both read through whitelisted methods because they need other users'
// data (buyer phone numbers, requests aimed at this seller) that the plain
// REST endpoints don't expose.

import { fetchAPIAuth, fetchAPIAuthPost, BASE_URL } from "./vehicles"

export interface CallBackRequest {
  name: string
  creation: string
  prefer_time: string
  buyer: string
  buyer_name: string
  buyer_phone?: string | null
  ad: string
  make?: string
  model?: string
  year?: string | number
  image?: string | null
}

export const getCallBackRequests = () =>
  fetchAPIAuth<CallBackRequest[]>("cars_on_ship.api.get_call_back_requests")

export const getRequestedCarsCount = async (): Promise<number> => {
  const res = await fetchAPIAuth<{ count: number }>("cars_on_ship.api.get_requested_cars_count")
  return Number(res?.count ?? 0)
}

// Seller-safe room lookup — the caller is the seller replying to a buyer's
// request (the buyer-side getOrCreateChatRoom would treat them as the buyer).
export async function getOrCreateChatRoomForCallRequest(requestId: string): Promise<string> {
  const response = await fetchAPIAuthPost("cars_on_ship.chat.get_or_create_room_for_call_request", {
    request_id: requestId,
  })
  return (response as { room_id: string }).room_id
}

export const toAbsoluteImage = (path?: string | null): string | null => {
  if (!path) return null
  return path.startsWith("http") ? path : `${BASE_URL}${path}`
}

// ── Requested Cars (Request Car records aimed at this seller) ─────────────

export interface RequestedCar {
  name: string
  creation: string
  buyer: string
  buyer_name: string
  buyer_phone?: string | null
  buyer_whatsapp?: string | null
  responses?: number
  make?: string | null
  make_image?: string | null
  model?: string | null
  variant?: string | null
  from_year?: string | number | null
  to_year?: string | number | null
  colour?: string | null
  mileage?: number | string | null
  condition?: string | null
  steering?: string | null
  from_budget?: number | string | null
  to_budget?: number | string | null
  flexible_budget?: number | null
  expected_delivery_timeline?: string | null
  message?: string | null
  status?: string | null
}

export const getRequestedCars = () =>
  fetchAPIAuth<RequestedCar[]>("cars_on_ship.api.get_requested_cars")

// "Message" in the Contact Buyer popup: opens an ad-less chat room with the
// buyer. The first time, the server also drops a summary card of the request
// into the chat (never again for the same seller + request).
export async function getOrCreateChatRoomForRequestCar(
  requestId: string,
  sendCard = false
): Promise<{ roomId: string; cardSent: boolean }> {
  const response = await fetchAPIAuthPost("cars_on_ship.chat.get_or_create_room_for_request_car", {
    request_id: requestId,
    ...(sendCard ? { send_card: "1" } : {}),
  })
  const r = response as { room_id: string; card_sent?: boolean }
  return { roomId: r.room_id, cardSent: !!r.card_sent }
}
