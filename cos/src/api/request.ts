import { getCsrfToken, BASE_URL } from "./vehicles";

const getStoredAuth = (): { sid: string | null; user: string | null } => {
  try {
    const raw = localStorage.getItem("cos-auth");
    if (!raw) return { sid: null, user: null };
    const parsed = JSON.parse(raw) as {
      state?: { sid?: string; user?: string | { name?: string } };
    };
    const sid = parsed?.state?.sid ?? null;
    const rawUser = parsed?.state?.user;
    let user: string | null = null;
    if (typeof rawUser === "string") user = rawUser;
    else if (typeof rawUser === "object" && rawUser?.name) user = rawUser.name;
    return { sid, user };
  } catch (err) {
    console.error("[getStoredAuth] parse error:", err);
    return { sid: null, user: null };
  }
};

export const getSessionUser = (): string => {
  const { user } = getStoredAuth();
  if (!user) throw new Error("No session user found");
  return user;
};

const authHeaders = (): Record<string, string> => {
  const { sid } = getStoredAuth();
  return {
    "X-Frappe-CSRF-Token": getCsrfToken(),
    ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
  };
};

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Condition {
  name: string;
}

export interface Steering {
  name: string;
}

export interface ExpectedDeliveryTimeline {
  name: string;
}

// Removed: rating, successful_deals
export interface SellerProfile {
  name: string;
  full_name: string;
  user: string;
  user_image?: string;
}

export interface RequestCarPayload {
  buyer?: string;
  make?: string;
  model?: string;
  variant?: string;
  from_year?: string;
  to_year?: string;
  colour?: string;
  mileage?: number;
  condition?: string;
  steering?: string;
  importers?: { user: string }[];   // child table — empty = send to all
  from_budget?: number;
  to_budget?: number;
  flexible_budget?: boolean;
  expected_delivery_timeline?: string;
  message?: string;
}

export interface RequestCarRecord extends Omit<RequestCarPayload, "importers"> {
  name: string
  creation: string
  status?: string
  importer_from?: { user: string }[]
}

// ─── Fetchers ─────────────────────────────────────────────────────────────────

export const getConditions = async (): Promise<Condition[]> => {
  const url = new URL(`/api/resource/Condition`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  const res = await fetch(url.toString(), { method: "GET", credentials: "include", headers: authHeaders() });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getSteeringOptions = async (): Promise<Steering[]> => {
  const url = new URL(`/api/resource/Steering`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  const res = await fetch(url.toString(), { method: "GET", credentials: "include", headers: authHeaders() });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getDeliveryTimelines = async (): Promise<ExpectedDeliveryTimeline[]> => {
  const url = new URL(`/api/resource/Expected Delivery Timeline`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  const res = await fetch(url.toString(), { method: "GET", credentials: "include", headers: authHeaders() });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

// Single endpoint for both the dropdown AND the seller cards
export const getSalesUsers = async (filterByUser?: string): Promise<SellerProfile[]> => {
  const url = new URL(`/api/method/cars_on_ship.api.get_sales_users`, BASE_URL);
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("API Error");
  const json = await res.json();
  const all: SellerProfile[] = (json.message ?? []).map((u: any) => ({
    name: u.name,
    full_name: u.full_name,
    user: u.name,
    user_image: u.user_image,
  }));
  // if a specific importer was picked in the dropdown, filter client-side
  if (filterByUser) return all.filter((s) => s.user === filterByUser);
  return all;
};

// ─── Request Car ──────────────────────────────────────────────────────────────

export const getRequestCars = async (): Promise<RequestCarRecord[]> => {
  const currentUser = getSessionUser();

  const url = new URL(`/api/resource/Request Car`, BASE_URL);
url.searchParams.append("fields", JSON.stringify([
  "name", "buyer", "make", "model", "variant", "from_year", "to_year",
  "colour", "mileage", "condition", "steering", "importer_from",
  "from_budget", "to_budget", "expected_delivery_timeline", "message", "creation",
  "status", // ← add this
]));
  url.searchParams.append("filters", JSON.stringify([["buyer", "=", currentUser]]));
  url.searchParams.append("order_by", "creation desc");

  const res = await fetch(url.toString(), { method: "GET", credentials: "include", headers: authHeaders() });
  const json = await res.json();
  if (!res.ok) throw new Error(`API Error: ${res.status}`);
  return json.data;
};

// Frappe's list endpoint (GET /api/resource/Request Car?fields=[...]),
// which getRequestCars() above uses, does NOT hydrate child tables even
// when you name them in `fields` — importer_from only ever comes back
// populated on a single-document fetch (this), which internally loads
// the full doc via frappe.get_doc(). Needed before messaging importers
// on deactivate, since the already-loaded list rows never actually have
// their importer_from filled in.
export const getRequestCarDetail = async (name: string): Promise<RequestCarRecord> => {
  const url = new URL(`/api/resource/Request Car/${encodeURIComponent(name)}`, BASE_URL);
  const res = await fetch(url.toString(), { method: "GET", credentials: "include", headers: authHeaders() });
  const json = await res.json();
  if (!res.ok) throw new Error(`API Error: ${res.status}`);
  return json.data;
};

export const deleteRequestCar = async (name: string): Promise<void> => {
  const url = new URL(`/api/resource/Request Car/${encodeURIComponent(name)}`, BASE_URL);
  const res = await fetch(url.toString(), { method: "DELETE", credentials: "include", headers: authHeaders() });
  if (!res.ok) throw new Error("API Error");
};

export const submitRequestCar = async (payload: RequestCarPayload): Promise<RequestCarRecord> => {
  const url = new URL(`/api/resource/Request Car`, BASE_URL);
  const res = await fetch(url.toString(), {
    method: "POST",
    credentials: "include",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};


export const deactivateRequestCar = async (name: string): Promise<void> => {
  const url = new URL(`/api/resource/Request Car/${encodeURIComponent(name)}`, BASE_URL);
  const res = await fetch(url.toString(), {
    method: "PUT",
    credentials: "include",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Deactivate" }),
  });
  if (!res.ok) throw new Error("API Error");
};