// ─── Base fetcher ─────────────────────────────────────────────
import type { AdvancedFilters } from "@/components/AdvancedSearchPanel";
import { getStoredSid } from "./auth";
import { viewerAmountToPkr } from "./currencyRates";
import { getFriendlyErrorMessage } from "./ad";
import { useMutation, useQueryClient } from "@tanstack/react-query";

// ─── Base URL ─────────────────────────────────────────────────
export const BASE_URL = import.meta.env.VITE_API_BASE_URL || window.location.origin;

// ─── Ad Types ─────────────────────────────────────────────────
export interface FavoriteAdResponse {
  name: string;
  ad: string;
  user: string;
}

export interface Ad {
  warranty?: string;
  name: string;
  user: string;
  seller_type: string;
  boot_space: string;
  make: string;
  model: string;
  variant?: string;
  colour: string;
  colour_code?: string;
  body_type: string;
  vehicle_status: string;
  year: string;
  fuel_type: string;
  seats: string;
  doors: string;
  gearbox: string;
  description?: string;
  from_port?: string;
  to_port?: string;
  from_country?: string;
  to_country?: string;
  from_city?: string;
  to_city?: string;
  sold?: number;
  images?: string[];
  acceleration?: string;
  price?: number;
  /** The currency the price is in (PKR for ads made before currencies existed). */
  currency?: string;
  mileage?: number;
  drive_type: string;
  engine_power?: string;
  fuel_consumption?: string;
  co2_emissions?: string;
  tax_per_year?: string;
  eta?: string;
  lot_number?: string;
  auction_report?: string;
  vin?: string;
  chassis_number?: string;
  creation?: string;
  emission_class?:string;
  range?:string;
  views?: number;
  favourite_count?: number;
  /** 1 = posted from the "My personal cars" form. */
  personal_car?: number;
  /** 1 = the auction sheet of this car is verified (shown as "Verified"). */
  verified_auction_sheet?: number;
  /** Seller's own lists only: Pending (paid, being checked) / Verified / Rejected. */
  verification_status?: string;
  /** Photos joined with "||" (safe for file names that contain commas). */
  image_list?: string;
  image_types?: string;
  // Ad lifetime: "Active" for 30 days after creation, then "Deactive".
  status?: "Active" | "Deactive" | string;
  expiry_date?: string;
  // Contact-method toggles set on the Add Car form's "Contact Information"
  // section — Frappe Check fields, come back as 0/1 (not true/false).
  show_contact_number?: number;
  enable_system_chat?: number;
  enable_whatsapp_contact?: number;
  show_other_contact_information?: number;
}

export interface AdDetail extends Ad {
  features: string[];
  attachments?: Array<{ image: string; image_type?: string | null; show_on_card?: number }>;
  ai_report?: Array<{ image: string; tchek_data?: string }>;
  tchek_id?: string;
  
}

export interface Feature {
  name: string;
}

export interface EnginePower {
  name: string;
}

// ─── Generic Option Type ──────────────────────────────────────
export interface Option {
  name: string;
}

// ─── Specific Types for Filters ───────────────────────────────
export interface Make extends Option {
  logo?: string;
}

export interface Model {
  name: string;
  make: string;
}

export interface Variant {
  name: string;      // the auto-generated key e.g. "Corolla-LE-2023"
  model: string;
  year?: string;
  variant?: string;  // the actual trim label e.g. "LE"
  // A plain single-value field (no longer a variant_engine_power child
  // table) — each Variant has at most one engine power.
  engine_power?: string;
}

export interface Year {
  name: string;
  year: number;
}

export interface Port extends Option {
  country?: string
}
export type VehicleStatus = Option;
export type Gearbox = Option;
export interface BodyType extends Option {
  icon?: string;
}

export interface Colour extends Option {
  color_code?: string;
}

export type DoorOption = Option;
export type SeatOption = Option;
export type FuelType = Option;
export type AccelerationRange = Option;
export type DriveType = Option;
export type BootSpace = Option;
export type SellerType = Option;

// ─── Response Types ───────────────────────────────────────────
interface ApiResponse<T> {
  message: T;
}

// ─── make_response() envelope handling ─────────────────────────
// Backend whitelisted methods used to raise via frappe.throw() on
// failure, which produced a non-200 response that `res.ok` caught below.
// They now call make_response(success=False, message="...", data=...)
// instead, which returns a normal 200 with this shape in the body:
//   { session_success, success, success_key, message, data }
// So `res.ok` alone no longer tells us whether the call actually
// succeeded — we have to inspect the body shape too. Some endpoints
// (e.g. submit_tchek_inspection) now also wrap their SUCCESS response the
// same way, in which case the real payload lives at `.data`.
// Endpoints that were never touched still return their raw payload
// directly as `message`, so this only unwraps when the make_response
// shape is actually present — everything else passes through untouched.
export class ApiError extends Error {
  data?: unknown;
  constructor(message: string, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.data = data;
  }
}

function isMakeResponseEnvelope(
  value: unknown
): value is { success: boolean; message: string; data: unknown } {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "success" in (value as Record<string, unknown>) &&
    "data" in (value as Record<string, unknown>) &&
    "message" in (value as Record<string, unknown>) &&
    typeof (value as Record<string, unknown>).success === "boolean"
  );
}

export function unwrapMessage<T>(message: unknown): T {
  if (isMakeResponseEnvelope(message)) {
    if (!message.success) {
      // "Request failed" fallback only fires if the backend's
      // make_response call was itself given an empty message — every
      // caller in this codebase currently supplies a real one, but this
      // keeps the fallback non-technical just in case.
      throw new ApiError(message.message || "Something went wrong. Please try again.", message.data);
    }
    return message.data as T;
  }
  return message as T;
}

// ─── CSRF Token ───────────────────────────────────────────────
export const getCsrfToken = (): string => {
  const match = document.cookie.match(/csrftoken=([^;]+)/);
  return match ? match[1] : "fetch";
};

// ─── Strips all non-digit characters from a string ────────────
const toIntString = (val: string): string => val.replace(/[^\d]/g, "");

// ─── Public Fetcher (no auth needed) ──────────────────────────
const fetchAPI = async <T extends object>(
  method: string,
  params?: Record<string, string>
): Promise<T> => {
  const url = new URL(`/api/method/${method}`, BASE_URL);

  if (params) {
    Object.entries(params).forEach(([key, val]) =>
      url.searchParams.append(key, val)
    );
  }

  console.log('[fetchAPI] Requesting:', url.toString());

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const errorText = await res.clone().text();
    console.error('[fetchAPI] Error response:', res.status, errorText);
    const message = await getFriendlyErrorMessage(res, "load that data");
    throw new Error(message);
  }

  const data: ApiResponse<T> = await res.json();
  return unwrapMessage<T>(data.message);
};

// ─── Authenticated Fetcher (includes sid header) ───────────────
export const fetchAPIAuth = async <T extends object>(
  method: string,
  params?: Record<string, string>
): Promise<T> => {
  const sid = getStoredSid();
  const url = new URL(`/api/method/${method}`, BASE_URL);

  if (params) {
    Object.entries(params).forEach(([key, val]) =>
      url.searchParams.append(key, val)
    );
  }

  console.log('[fetchAPIAuth] Requesting:', url.toString());

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const errorText = await res.clone().text();
    console.error('[fetchAPIAuth] Error response:', res.status, errorText);
    const message = await getFriendlyErrorMessage(res, "load that data");
    throw new Error(message);
  }

  const data: ApiResponse<T> = await res.json();
  return unwrapMessage<T>(data.message);
};

export const fetchAPIAuthPost = async <T extends object>(
  method: string,
  params?: Record<string, string>
): Promise<T> => {
  const sid = getStoredSid();
  const url = new URL(`/api/method/${method}`, BASE_URL);

  console.log('[fetchAPIAuthPost] Requesting:', url.toString());

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        "Content-Type": "application/json",
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error(
      "We couldn't reach the server. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const errorText = await res.clone().text();
    console.error('[fetchAPIAuthPost] Error response:', res.status, errorText);
    // Was: throw new Error(`API Error: ${res.status}`) — a raw status
    // code with zero context for the user.
    const message = await getFriendlyErrorMessage(res, "complete that request");
    throw new Error(message);
  }

  const data: ApiResponse<T> = await res.json();
  return unwrapMessage<T>(data.message);
};

export const getAds = async (
  filters?: Partial<AdvancedFilters>
): Promise<Ad[]> => {
  const params: Record<string, string> = {};

  if (filters) {
    if (filters.make) params.make = filters.make;
    if (filters.model) params.model = filters.model;
    if (filters.variant) params.variant = filters.variant;
    if (filters.yearFrom) params.year_from = filters.yearFrom;
    if (filters.yearTo) params.year_to = filters.yearTo;
    // price filters are typed in the visitor's currency; the server compares in PKR
    if (filters.priceFrom) params.price_from = await viewerAmountToPkr(filters.priceFrom);
    if (filters.priceTo) params.price_to = await viewerAmountToPkr(filters.priceTo);
    if (filters.mileageFrom) params.mileage_from = filters.mileageFrom;
    if (filters.mileageTo) params.mileage_to = filters.mileageTo;
    if (filters.eta) params.eta = filters.eta;

    if (filters.engineSizeFrom)
      params.engine_size_from = toIntString(filters.engineSizeFrom);
    if (filters.engineSizeTo)
      params.engine_size_to = toIntString(filters.engineSizeTo);

    if (filters.fromPort) params.from_port = filters.fromPort;
    if (filters.toPort) params.to_port = filters.toPort;
    if (filters.fromCountry) params.from_country = filters.fromCountry;
    if (filters.toCountry) params.to_country = filters.toCountry;
    if (filters.fromCity) params.from_city = filters.fromCity;
    if (filters.toCity) params.to_city = filters.toCity;
    if (filters.fromPostingDate) params.from_posting_date = filters.fromPostingDate;
    if (filters.toPostingDate) params.to_posting_date = filters.toPostingDate;

    // ─── NEW: limit param for "All (Latest 36)" filter ────────
    if (filters.limit) params.limit = String(filters.limit);

    // Arrays → comma-separated strings
    if (filters.vehicleStatuses?.length)
      params.vehicle_statuses = filters.vehicleStatuses.join(",");
    if (filters.gearboxes?.length)
      params.gearboxes = filters.gearboxes.join(",");
    if (filters.bodyTypes?.length)
      params.body_types = filters.bodyTypes.join(",");
    if (filters.colours?.length)
      params.colours = filters.colours.join(",");
    if (filters.doors?.length)
      params.doors = filters.doors.join(",");
    if (filters.seats?.length)
      params.seats = filters.seats.join(",");
    if (filters.fuelTypes?.length)
      params.fuel_types = filters.fuelTypes.join(",");
    if (filters.accelerations?.length)
      params.accelerations = filters.accelerations.join(",");
    if (filters.driveTypes?.length)
      params.drive_types = filters.driveTypes.join(",");
    if (filters.bootSpaces?.length)
      params.boot_spaces = filters.bootSpaces.join(",");
    if (filters.sellerTypes?.length)
      params.seller_types = filters.sellerTypes.join(",");
  }

  return fetchAPI<Ad[]>(
    "cars_on_ship.api.get_ad",
    Object.keys(params).length ? params : undefined
  );
};

// Most Watched row: unsold ads, most viewed first, one page at a time.
export const getMostWatchedAds = (offset: number, size: number): Promise<Ad[]> =>
  fetchAPI<Ad[]>("cars_on_ship.api.get_ad", {
    sort_by: "views",
    page_size: String(size),
    page_offset: String(offset),
    sold: "0",
  });

/**
 * Fetch a specific ad by name
 */
export const getAdDetail = (name: string): Promise<AdDetail> => {
  console.log('[getAdDetail] Fetching ad:', name);
  return fetchAPI<AdDetail>("cars_on_ship.api.get_ad_detail", { name });
};

// Fetch user-specific ads (requires authentication)
export const getUserwiseAd = (): Promise<AdDetail[]> =>
  fetchAPIAuth<AdDetail[]>("cars_on_ship.api.get_userwise_ad");

export const useToggleFavorite = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ adName, currentState }: { adName: string; currentState: boolean }) => {
      return await fetchAPIAuth("cars_on_ship.api.toggle_favorite", {
        ad: adName,
        enable: (!currentState).toString(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
    onError: (error) => {
      console.error("Failed to update favorite:", error);
    }
  });
};

export const fetchFavoriteAds = async (): Promise<FavoriteAdResponse[]> => {
  const sid = getStoredSid();
  const url = new URL("/api/method/cars_on_ship.api.get_favorite_ads", BASE_URL);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to load your favorites. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "load your favorites");
    throw new Error(message);
  }

  const data: ApiResponse<FavoriteAdResponse[]> = await res.json();
  return unwrapMessage<FavoriteAdResponse[]>(data.message) || [];
};

export const getAdsByIds = async (ids: string[]): Promise<Ad[]> => {
  if (ids.length === 0) return [];

  const sid = getStoredSid();
  const url = new URL(`/api/method/cars_on_ship.api.get_ad`, BASE_URL);
  url.searchParams.append("names", ids.join(","));

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to load these listings. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "load these listings");
    throw new Error(message);
  }

  const data: Ad[] = unwrapMessage<Ad[]>((await res.json()).message);

  const indexMap = new Map(ids.map((id, i) => [id, i]));
  return data.sort((a, b) => (indexMap.get(a.name) ?? 99) - (indexMap.get(b.name) ?? 99));
};

export const getFavoriteAdsCount = async (): Promise<number> => {
  const sid = getStoredSid();

  const raw = localStorage.getItem("cos-auth");
  const parsed = raw ? JSON.parse(raw) : null;
  const rawUser = parsed?.state?.user;
  const user = typeof rawUser === "string" ? rawUser : rawUser?.name;

  if (!user) return 0;

  const url = new URL(`/api/resource/Favourite Ad`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("filters", JSON.stringify([["user", "=", user]]));
  url.searchParams.append("limit", "0");

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to load your favorites count. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "load your favorites count");
    throw new Error(message);
  }
  return ((await res.json()).data as unknown[]).length;
};

export const getRequestedCarsCount = async (): Promise<number> => {
  const sid = getStoredSid();

  const raw = localStorage.getItem("cos-auth");
  const parsed = raw ? JSON.parse(raw) : null;
  const rawUser = parsed?.state?.user;
  const user = typeof rawUser === "string" ? rawUser : rawUser?.name;

  if (!user) return 0;

  const url = new URL(`/api/resource/Request Car`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("filters", JSON.stringify([["buyer", "=", user],["status", "!=", "Deactivate"],]));
  url.searchParams.append("limit", "0");

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to load your requested cars count. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "load your requested cars count");
    throw new Error(message);
  }
  return ((await res.json()).data as unknown[]).length;
};

export const getSoldAds = async (): Promise<Ad[]> => {
  const sid = getStoredSid();
  const url = new URL(`/api/method/cars_on_ship.api.get_ad`, BASE_URL);
  url.searchParams.append("sold", "1");

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to load sold listings. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "load sold listings");
    throw new Error(message);
  }
  return unwrapMessage<Ad[]>((await res.json()).message);
};


export const incrementAdView = (adName: string): Promise<{ status: string; counted: boolean }> =>
  fetchAPIAuthPost('cars_on_ship.api.increment_ad_view', { ad_name: adName }) as Promise<{ status: string; counted: boolean }>;


export interface ChatCountResponse {
  count: number;
}


export const getChatCountForAd = (adName: string): Promise<ChatCountResponse> =>
  fetchAPI<ChatCountResponse>("cars_on_ship.api.get_chat_count_for_ad", { ad_name: adName });


export interface PortOption {
  name: string;
}

export const getAllPorts = async (): Promise<PortOption[]> => {
  const sid = getStoredSid();
  const url = new URL(`/api/resource/Port`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0");
  url.searchParams.append("order_by", "name asc");

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to load ports. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "load ports");
    throw new Error(message);
  }

  return ((await res.json()).data as PortOption[]) ?? [];
};




export interface MyProfile {
  name: string
  user: string
  full_name: string
  email?: string
  phone?: string
  creation?: string
  date_of_birth?: string
  nationality?: string
  default_port?: string
  shipping_address?: string
  billing_address?: string
  preffered_shipping_route?: string
  two_factor_authentication?: number
  verification?: number
  image?: string
  // The field this whole feature hinges on — set on Buyer Profile for
  // buyer-only accounts, and on Saler Profile for accounts that hold the
  // Sales User role (including dual-role Sales User + Buyer accounts,
  // which never get their own Buyer Profile doc — see get_my_profile's
  // doctype-selection comment on the backend).
  time_zone?: string
  doctype: "Buyer Profile" | "Saler Profile"
}
 
// `role` is optional and only used server-side to ASSERT the caller
// actually holds that role (see get_my_profile) — it does not pick which
// doctype gets queried, that's automatic based on the user's roles.
export const getMyProfile = (role?: "buyer" | "seller"): Promise<MyProfile> =>
  fetchAPIAuth<MyProfile>(
    "cars_on_ship.api.get_my_profile",
    role ? { role } : undefined
  );