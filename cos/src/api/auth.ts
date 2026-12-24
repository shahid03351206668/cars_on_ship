import { useAuthStore } from "../store/auth";

export type UserRole = "Buyer" | "Sales User" | "Auction User" | "Auctioneer";

export interface RegisterPayload {
  user_name: string;
  email: string;
  password: string;
  phone: string;
  company_name?: string;
  country: string;
  role: UserRole;
}

interface ServerMessage<T> {
  session_success: boolean;
  success: boolean;
  success_key: number;
  message: string;
  data: T;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthUser {
  name: string;
  sid: string;
  username: string;
  email: string;
  user_image: string | null;
  role: UserRole;       // primary/original role — kept for back-compat
  roles: UserRole[];    // every app role this account currently holds
  user_type?: string;   // "System User" (staff) or "Website User"
}

export interface RoleStatus {
  roles: UserRole[];
  has_buyer_profile: boolean;
}

export interface BuyerProfileSetupPayload {
  full_name: string;
  phone: string;
  email?: string;
}

// ─── Base URL ─────────────────────────────────────────────────
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

// ─── Read sid from persisted Zustand store ────────────────────
export const getStoredSid = (): string | null => {
  try {
    const raw = localStorage.getItem("cos-auth");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { sid?: string } };
    return parsed?.state?.sid ?? null;
  } catch {
    return null;
  }
};

// ─── CSRF Token ───────────────────────────────────────────────
export const getCsrfToken = (): string => {
  const match = document.cookie.match(/csrftoken=([^;]+)/);
  return match ? match[1] : "fetch";
};

// ─── Error Parser ─────────────────────────────────────────────
const parseError = (data: Record<string, unknown>): string | null => {
  if (data._server_messages) {
    try {
      const messages = JSON.parse(data._server_messages as string);
      const inner = JSON.parse(messages[0]);
      return inner.message;
    } catch {
      return String(data._server_messages);
    }
  }
  if (data.exception) return String(data.exception);
  return null;
};

// ─── Session-expiry detection (frontend-only) ──────────────────
// Frappe returns 403 + exc_type "PermissionError" + a "Login to access"
// message when a request arrives as Guest — which is exactly what
// happens once the session has expired server-side. We detect that
// specific signature here, in one place, so every caller that routes
// through it gets automatic logout + redirect without individually
// handling it.
export const isSessionExpiredResponse = (status: number, data: any): boolean => {
  if (data?.session_expired === 1) return true; // Frappe sets this on native cookie expiry
  if (status === 403 && data?.exc_type === "PermissionError") {
    const raw = String(data?._server_messages ?? data?.exception ?? "");
    if (/login to access/i.test(raw)) return true;
  }
  return false;
};

let handlingExpiry = false; // guards against multiple concurrent 403s double-firing this

export const handleSessionExpired = () => {
  if (handlingExpiry) return;
  handlingExpiry = true;

  useAuthStore.getState().logout();

  if (window.location.pathname !== "/") {
    window.location.assign("/");
  }
};

// ─── Strip undefined/null keys before sending ──────────────────
// Mirrors the old URLSearchParams loop's behavior (which skipped
// undefined/null values) — JSON.stringify alone only drops `undefined`,
// not `null`, so we filter explicitly to keep both cases consistent.
const cleanBody = (body: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out;
};

// ─── Public POST (login, register — no auth needed) ───────────
export const postForm = async <T>(
  path: string,
  body: Record<string, unknown>
): Promise<T> => {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Frappe-CSRF-Token": getCsrfToken(),
    },
    body: JSON.stringify(cleanBody(body)),
  });

  const data = await res.json();
  const errMsg = parseError(data);
  if (errMsg) throw new Error(errMsg);

  const msg = data?.message;
  if (msg?.success === false || msg?.success_key === 0) {
    throw new Error(msg?.message ?? "Something went wrong");
  }
  if (!res.ok) throw new Error("Server Error");

  return msg as T;
};

// ─── Authenticated POST (attaches sid in header) ──────────────

export const authPost = async <T>(
  path: string,
  body: Record<string, unknown>
): Promise<T> => {
  const sid = getStoredSid();

  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Frappe-CSRF-Token": getCsrfToken(),
      ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
    },
    body: JSON.stringify(cleanBody(body)),
  });

  const data = await res.json();

  if (isSessionExpiredResponse(res.status, data)) {
    handleSessionExpired();
    throw new Error("Your session has expired. Please log in again.");
  }

  const errMsg = parseError(data);
  if (errMsg) throw new Error(errMsg);

  const msg = data?.message;
  if (msg?.success === false || msg?.success_key === 0) {
    throw new Error(msg?.message ?? "Something went wrong");
  }
  if (!res.ok) throw new Error("Server Error");

  return msg as T;
};

// ─── Authenticated GET ────────────────────────────────────────
export const authGet = async <T>(
  path: string,
  params?: Record<string, string>
): Promise<T> => {
  const sid = getStoredSid();
  const query = params ? "?" + new URLSearchParams(params).toString() : "";

  const res = await fetch(`${BASE_URL}${path}${query}`, {
    method: "GET",
    credentials: "include",
    headers: {
      "X-Frappe-CSRF-Token": getCsrfToken(),
      ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
    },
  });

  const data = await res.json();

  if (isSessionExpiredResponse(res.status, data)) {
    handleSessionExpired();
    throw new Error("Your session has expired. Please log in again.");
  }

  const errMsg = parseError(data);
  if (errMsg) throw new Error(errMsg);

  const msg = data?.message;
  if (msg?.success === false || msg?.success_key === 0) {
    throw new Error(msg?.message ?? "Something went wrong");
  }
  if (!res.ok) throw new Error("Server Error");

  return msg as T;
};

// ─── Register ─────────────────────────────────────────────────
// The country names the sign-up form offers (the server's Country list; open to guests).
export const getSignupCountries = async (): Promise<string[]> => {
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.authentication.get_signup_countries`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("Could not load the countries");
  return ((await res.json()).message ?? []) as string[];
};

export const registerUser = async (
  payload: RegisterPayload
): Promise<AuthUser> => {
  const msg = await postForm<ServerMessage<AuthUser>>(
    "/api/method/cars_on_ship.authentication.create_user",
    {
      user: payload.user_name,
      email: payload.email,
      password: payload.password,
      phone: payload.phone,
      company_name: payload.company_name,
      country: payload.country,
      role: payload.role,
    }
  );

  const user = msg.data;

  if (!user?.sid) {
    throw new Error("Registration succeeded but login failed. Please log in.");
  }

  return user;
};


// ─── Login ────────────────────────────────────────────────────
// Thrown when the e-mail and password are right but the Auction User account has been switched off (it can be renewed).
export class AccountDisabledError extends Error {}

export const loginUser = async (
  payload: LoginPayload
): Promise<AuthUser> => {
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.authentication.login`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Frappe-CSRF-Token": "fetch",
    },
    body: JSON.stringify({ usr: payload.email.trim(), pwd: payload.password }),
  })

  const data = await res.json()

  if (data?.message?.success === false) {
    if (data.message.data?.account_disabled) throw new AccountDisabledError(data.message.message)
    throw new Error(data.message.message || "Invalid login credentials")
  }

  const user = data?.message?.data
  if (!user?.sid) {
    throw new Error("Invalid login credentials")
  }

  return user as AuthUser
}


// Switches a disabled Auction User account back on (free for now); needs the e-mail and password again.
export const renewAccount = async (payload: LoginPayload): Promise<void> => {
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.auction_access.renew`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-Frappe-CSRF-Token": "fetch" },
    body: JSON.stringify({ usr: payload.email.trim(), pwd: payload.password }),
  })
  const data = await res.json()
  if (!data?.message?.success) throw new Error(data?.message?.message || "We couldn't renew your account. Please try again.")
}

// ─── Forgot password ──────────────────────────────────────────
// Frappe's own function: it e-mails the person a link to Frappe's standard "Update Password" page.
export const requestPasswordReset = async (email: string): Promise<void> => {
  // Frappe answers a good request with a plain notice ("Password reset instructions have been sent to your email"),
  // which postForm would read as an error, so this checks the reply itself.
  const res = await fetch(`${BASE_URL}/api/method/frappe.core.doctype.user.user.reset_password`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-Frappe-CSRF-Token": getCsrfToken() },
    body: JSON.stringify({ user: email.trim() }),
  });
  if (res.ok) return;
  let message = "";
  try {
    message = parseError(await res.json()) || "";
  } catch {
    /* not JSON */
  }
  throw new Error(message || "We could not send the reset link. Please try again.");
};

// ─── Role status (does this user already have a Buyer Profile?) ───
export const getRoleStatus = async (): Promise<RoleStatus> => {
  const msg = await authGet<ServerMessage<RoleStatus>>(
    "/api/method/cars_on_ship.authentication.get_role_status"
  );
  return msg.data;
};

// ─── Switch to buyer (user already has Buyer role + profile) ──
export const switchToBuyer = async (): Promise<AuthUser> => {
  const msg = await authPost<ServerMessage<AuthUser>>(
    "/api/method/cars_on_ship.authentication.switch_to_buyer",
    {}
  );
  return msg.data;
};

// ─── First-time buyer setup (Seller → Buyer, same account) ────
export const createBuyerProfile = async (
  payload: BuyerProfileSetupPayload
): Promise<AuthUser> => {
  const msg = await authPost<ServerMessage<AuthUser>>(
    "/api/method/cars_on_ship.authentication.create_buyer_profile",
    { ...payload }
  );
  return msg.data;
};