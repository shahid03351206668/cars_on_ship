// "Request Call" doctype — one row per call-back request:
//   user (Link → User), ad (Link → Ad), prefer_time (Data)
// Plain Frappe REST, no custom endpoint.

import { BASE_URL, getCsrfToken } from "./vehicles"
import { getStoredSid } from "./auth"

export const REQUEST_CALL_DOCTYPE = "Request Call"

export const CALL_BACK_TIMES = [
  "Any time",
  "Between 08am - 12pm",
  "Between 12pm - 5pm",
  "Between 5pm - 11pm",
] as const

export async function createRequestCall(user: string, ad: string, preferTime: string): Promise<void> {
  const sid = getStoredSid()
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/api/resource/${encodeURIComponent(REQUEST_CALL_DOCTYPE)}`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: JSON.stringify({ user, ad, prefer_time: preferTime }),
    })
  } catch {
    throw new Error("We couldn't reach the server. Please check your connection and try again.")
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error("Your session has expired. Please log in again and retry.")
  }
  if (!res.ok) throw new Error("Your request couldn't be sent. Please try again.")
}
