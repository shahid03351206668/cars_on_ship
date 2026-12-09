// Saved Search / Car Alert — plain Frappe REST (/api/resource), no custom
// endpoints. Doctype names live here only: rename them in one place if the
// doctypes are called something else on the server.

import type { AdvancedFilters } from "@/components/AdvancedSearchPanel"
import { BASE_URL, getCsrfToken } from "./vehicles"
import { getStoredSid } from "./auth"

export const SAVED_SEARCH_DOCTYPE = "Saved Search"
export const CAR_ALERT_DOCTYPE = "Car Alert"

export type SearchFilters = Partial<AdvancedFilters>

export interface SavedSearch {
  name: string
  title: string
  filters: SearchFilters
  key: string
}

export interface CarAlert {
  name: string
  saved_search: string
  is_active: number
}

// Canonical form of a filter object — empty values dropped, keys and array
// items sorted — so the same search always produces the same key no matter
// how it was assembled.
export function filtersKey(filters: SearchFilters): string {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(filters).sort()) {
    if (k === "limit") continue
    const v = (filters as Record<string, unknown>)[k]
    if (Array.isArray(v)) {
      if (v.length) out[k] = [...v].sort()
    } else if (v !== undefined && v !== null && v !== "") {
      out[k] = v
    }
  }
  return JSON.stringify(out)
}

async function frappe<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  options: { params?: Record<string, string>; body?: unknown } = {}
): Promise<T> {
  const sid = getStoredSid()
  const url = new URL(path, BASE_URL)
  Object.entries(options.params ?? {}).forEach(([k, v]) => url.searchParams.append(k, v))

  let res: Response
  try {
    res = await fetch(url.toString(), {
      method,
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new Error("We couldn't reach the server. Please check your connection and try again.")
  }

  if (!res.ok) throw new Error("Something went wrong. Please try again.")
  const json = await res.json()
  return json?.data as T
}

const resource = (doctype: string, name?: string) =>
  `/api/resource/${encodeURIComponent(doctype)}${name ? `/${encodeURIComponent(name)}` : ""}`

function parseFilters(raw: unknown): SearchFilters {
  if (raw && typeof raw === "object") return raw as SearchFilters
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === "object") return parsed as SearchFilters
    } catch {
      /* fall through */
    }
  }
  return {}
}

export async function fetchSavedSearches(): Promise<SavedSearch[]> {
  const rows = await frappe<{ name: string; title?: string; filters?: unknown }[]>(
    "GET",
    resource(SAVED_SEARCH_DOCTYPE),
    {
      params: {
        fields: JSON.stringify(["name", "title", "filters"]),
        order_by: "creation desc",
        limit_page_length: "0",
      },
    }
  )
  return (rows ?? []).map((r) => {
    const filters = parseFilters(r.filters)
    return { name: r.name, title: r.title ?? "", filters, key: filtersKey(filters) }
  })
}

export async function createSavedSearch(
  user: string,
  title: string,
  filters: SearchFilters
): Promise<SavedSearch> {
  const clean = JSON.parse(filtersKey(filters)) as SearchFilters
  const row = await frappe<{ name: string }>("POST", resource(SAVED_SEARCH_DOCTYPE), {
    body: { user, title, filters: JSON.stringify(clean) },
  })
  return { name: row.name, title, filters: clean, key: filtersKey(clean) }
}

export async function fetchCarAlerts(): Promise<CarAlert[]> {
  const rows = await frappe<CarAlert[]>("GET", resource(CAR_ALERT_DOCTYPE), {
    params: {
      fields: JSON.stringify(["name", "saved_search", "is_active"]),
      limit_page_length: "0",
    },
  })
  return rows ?? []
}

export async function createCarAlert(user: string, savedSearch: string): Promise<CarAlert> {
  return frappe<CarAlert>("POST", resource(CAR_ALERT_DOCTYPE), {
    body: { user, saved_search: savedSearch, is_active: 1 },
  })
}

export async function deleteCarAlert(name: string): Promise<void> {
  await frappe("DELETE", resource(CAR_ALERT_DOCTYPE, name))
}

// A Car Alert links to its Saved Search, and Frappe refuses to delete a
// document that is still linked — so the alerts go first.
export async function deleteSavedSearch(name: string): Promise<void> {
  const alerts = await frappe<{ name: string }[]>("GET", resource(CAR_ALERT_DOCTYPE), {
    params: {
      fields: JSON.stringify(["name"]),
      filters: JSON.stringify([["saved_search", "=", name]]),
      limit_page_length: "0",
    },
  })
  for (const a of alerts ?? []) await deleteCarAlert(a.name)
  await frappe("DELETE", resource(SAVED_SEARCH_DOCTYPE, name))
}
