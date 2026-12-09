// src/hooks/useAllAds.ts
//
// Fetches the complete Ad catalogue ONCE using the existing custom API
// (cars_on_ship.api.get_ad) — the same endpoint useAds() already uses.
// Cached for 5 min via React-Query; shared across all consumers.

import { useQuery } from "@tanstack/react-query"
import { BASE_URL, getCsrfToken } from "@/api/vehicles"

export interface AdForCount {
  name: string
  year?: number | string
  make?: string
  model?: string
  variant?: string
  price?: number | string
  mileage?: number | string
  eta?: number | string       // actual field name on the Ad DocType
  eta_days?: number | string  // normalised alias used by filterCounts
  vehicle_status?: string
  gearbox?: string
  body_type?: string
  colour?: string
  doors?: string
  seats?: string
  fuel_type?: string
  acceleration?: string
  drive_type?: string
  boot_space?: string
  seller_type?: string
  engine_size?: number | string
  from_port?: string
  to_port?: string
  from_country?: string
  to_country?: string
}

// ─── Auth helper (mirrors your existing pattern) ──────────────────────────────

const getStoredAuth = (): { sid: string | null } => {
  try {
    const raw = localStorage.getItem("cos-auth")
    if (!raw) return { sid: null }
    const parsed = JSON.parse(raw) as { state?: { sid?: string } }
    return { sid: parsed?.state?.sid ?? null }
  } catch {
    return { sid: null }
  }
}

const authHeaders = (): Record<string, string> => {
  const { sid } = getStoredAuth()
  return {
    "X-Frappe-CSRF-Token": getCsrfToken(),
    ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
  }
}

// ─── Fetcher ──────────────────────────────────────────────────────────────────

const fetchAllAds = async (): Promise<AdForCount[]> => {
  // Use the exact same custom API endpoint that already works in your app.
  // No filters = returns all ads. This avoids the 417 from /api/resource/Ad.
  const url = new URL(
    "/api/method/cars_on_ship.api.get_ad",
    BASE_URL
  )

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: authHeaders(),
  })

  if (!res.ok) throw new Error(`Failed to fetch all ads: ${res.status}`)

  const json = await res.json()
  // Custom API returns { message: [...] }
  const data: AdForCount[] = Array.isArray(json.message) ? json.message : []


  return data.map((ad) => ({
    ...ad,
    eta_days: ad.eta_days ?? ad.eta,
  }))
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Returns the full Ad catalogue with only the fields needed for counting.
 * One network request per session; result shared via React-Query cache.
 */
export function useAllAds() {
  return useQuery<AdForCount[]>({
    queryKey: ["all-ads"],
    queryFn: fetchAllAds,
    staleTime: 1000 * 60 * 5,   // re-fetch after 5 min
    gcTime:    1000 * 60 * 10,  // keep in memory for 10 min
  })
}