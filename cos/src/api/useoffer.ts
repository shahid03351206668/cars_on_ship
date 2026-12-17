import { useQuery } from "@tanstack/react-query"
import { fetchAPIAuthPost, BASE_URL } from "../api/vehicles"
import { getStoredSid, getCsrfToken } from "../api/auth"
import { getFriendlyErrorMessage } from "../api/ad"

export interface OfferWithAd {
  name: string
  ad: string
  user: string
  amount: number
  /** The currency the buyer typed the offer in; the binding figure is amount_in_ad_currency (in ad_currency). */
  currency?: string
  amount_in_ad_currency?: number
  ad_currency?: string
  creation: string
  price: number
  make: string
  model: string
  year: string
  image: string | null
  chassisNo: string
  importerName: string
  eta: string
  dealStatus: string
  expiryDate?: string | null
  sellerId: string
  // Ad.system_chat — per-ad toggle, not a profile setting. 0/1.
  system_chat?: number
}

// Fetch offers by status (Active, Cancelled, Expired)
export const useOffersByStatus = (status: "all" | "active" | "cancelled" | "expired" | "accepted") => {
  return useQuery<OfferWithAd[], Error>({
    queryKey: ["myOffers", status],
    queryFn: async () => {
      try {
        const response = await fetchAPIAuthPost("cars_on_ship.api.get_user_offers_by_status", {
          status,
        })
        return response as OfferWithAd[]
      } catch (error) {
        throw new Error(
          error instanceof Error 
            ? error.message 
            : "Failed to fetch offers"
        )
      }
    },
    staleTime: 1000 * 60 * 5, // Cache for 5 minutes
  })
}

// Fetch all offers for current user
export const useMyOffers = () => {
  return useQuery<OfferWithAd[], Error>({
    queryKey: ["myOffers"],
    queryFn: async () => {
      try {
        const response = await fetchAPIAuthPost("cars_on_ship.api.get_user_offers", {})
        return response as OfferWithAd[]
      } catch (error) {
        throw new Error(
          error instanceof Error 
            ? error.message 
            : "Failed to fetch offers"
        )
      }
    },
    staleTime: 1000 * 60 * 5,
  })
}



export interface AdOffer {
  name: string
  ad: string
  user: string
  buyerName: string
  buyerAvatar: string | null
  // Sourced from the User doctype's own `phone` field (not the Buyer/
  // Saler Profile's phone) — can be null if unset.
  buyerPhone: string | null
  amount: number
  /** The currency the buyer typed the offer in; the binding figure is amount_in_ad_currency (in ad_currency). */
  currency?: string
  amount_in_ad_currency?: number
  ad_currency?: string
  creation: string
  // Widened to include the seller-driven statuses — Active is the only
  // one that's still actionable (can be Accepted/Held/Rejected); the
  // others are terminal/resolved states.
  status: 'Active' | 'Cancelled' | 'Expired' | 'Accepted' | 'On Hold' | 'Rejected'
}

export const useOffersForAd = (adName: string | undefined) => {
  return useQuery<AdOffer[], Error>({
    queryKey: ['offersForAd', adName],
    queryFn: async () => {
      const response = await fetchAPIAuthPost(
        'cars_on_ship.api.get_offers_for_ad',
        { ad_name: adName! }  // ← just add !
      )
      return response as AdOffer[]
    },
    enabled: !!adName,
    staleTime: 1000 * 60 * 2,
  })
}

// ─── Seller offer actions ──────────────────────────────────────────────────
// Both require the caller to own the Ad the offer belongs to (enforced
// server-side) — see accept_offer/hold_offer in the backend api module.

export interface OfferActionResponse {
  status: string
  message: string
}

export async function acceptOffer(offerId: string): Promise<OfferActionResponse> {
  const response = await fetchAPIAuthPost('cars_on_ship.api.accept_offer', { offer_id: offerId })
  return response as OfferActionResponse
}

export async function holdOffer(offerId: string): Promise<OfferActionResponse> {
  const response = await fetchAPIAuthPost('cars_on_ship.api.hold_offer', { offer_id: offerId })
  return response as OfferActionResponse
}

export async function rejectOffer(offerId: string): Promise<OfferActionResponse> {
  const response = await fetchAPIAuthPost('cars_on_ship.api.reject_offer', { offer_id: offerId })
  return response as OfferActionResponse
}

// Same "PUT straight to /api/resource/Ad/<name>" pattern SellerCarDetails.tsx
// already uses for its own sold-toggle (updateFrappeDoc there) — reused
// here instead of adding a new whitelisted backend method, since sellers
// already have write permission on their own Ad docs via Frappe's normal
// doctype permission engine.
export async function markAdSold(adName: string): Promise<void> {
  const sid = getStoredSid()
  const url = `${BASE_URL}/api/resource/Ad/${encodeURIComponent(adName)}`

  let res: Response
  try {
    res = await fetch(url, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Frappe-CSRF-Token': getCsrfToken(),
        ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
      },
      body: JSON.stringify({ sold: 1 }),
    })
  } catch {
    throw new Error(
      "We couldn't reach the server to save your changes. Please check your internet connection and try again."
    )
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, 'mark this ad as sold')
    throw new Error(message)
  }
}

// ─── Seller Offers page: ads-with-offers overview ─────────────────────────

export interface SellerOfferAd {
  name: string
  make: string
  model: string
  year: string
  price: number | null
  /** The currency the price is in. */
  currency?: string
  sold: number
  image: string | null
  offer_count: number
  /** When the newest offer on this ad was made. */
  last_offer?: string | null
}

export const useSellerOfferAds = () => {
  return useQuery<SellerOfferAd[], Error>({
    queryKey: ['sellerOfferAds'],
    queryFn: async () => {
      const response = await fetchAPIAuthPost('cars_on_ship.api.get_seller_offer_ads', {})
      return response as SellerOfferAd[]
    },
    staleTime: 1000 * 60 * 2,
  })
}

// ─── Wallet page: Active Offers card ───────────────────────────────────────

export interface SellerActiveOffer {
  name: string
  ad: string
  make: string
  model: string
  year: string
  image: string | null
  amount: number
  /** The currency the buyer typed the offer in; the binding figure is amount_in_ad_currency (in ad_currency). */
  currency?: string
  amount_in_ad_currency?: number
  ad_currency?: string
  creation: string
  buyerName: string
  buyerAvatar: string | null
}

export const useSellerActiveOffers = () => {
  return useQuery<SellerActiveOffer[], Error>({
    queryKey: ['sellerActiveOffers'],
    queryFn: async () => {
      const response = await fetchAPIAuthPost('cars_on_ship.api.get_seller_active_offers', {})
      return response as SellerActiveOffer[]
    },
    staleTime: 1000 * 60 * 2,
  })
}