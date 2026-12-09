// src/hooks/useMakeModelIndex.ts
//
// Loads the FULL Make list and FULL Model list once, for client-side
// search matching (e.g. parsing "suzuki alto 2022" typed into the header
// search bar).
//
// Why this can't just reuse useModels() from frappe-rest-api.ts:
// getModels() only appends `limit=0` when a `make` filter is passed. Called
// with no make (make === undefined), it hits Frappe's default page size
// (usually 20 rows) — nowhere near the full catalog. useModels(make) is
// also `enabled: false` whenever make is empty, so it never even fires for
// the "no make typed" case (e.g. "land cruiser 2001", "alto 2022").
//
// This file adds one extra fetcher (getAllModels) that always sends
// limit=0, cached indefinitely just like the other reference-data hooks.

import { useQuery } from "@tanstack/react-query"
import { useMakes } from "@/api/frappe-rest-api"
import { getCsrfToken, BASE_URL, type Model } from "@/api/vehicles"

async function getAllModels(): Promise<Model[]> {
  const url = new URL(`/api/resource/Model`, BASE_URL)
  url.searchParams.append("fields", JSON.stringify(["name", "make"]))
  url.searchParams.append("limit", "0")
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })
  if (!res.ok) throw new Error("API Error")
  return (await res.json()).data
}

export function useAllModels() {
  return useQuery<Model[]>({
    queryKey: ["options", "all-models"],
    queryFn: getAllModels,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

/**
 * Combined Make + full Model list for search-matching purposes.
 * Both come from the existing STATIC-style cache config (Infinity
 * staleTime), so this costs one extra network request total, ever,
 * per session — not per keystroke.
 */
export function useMakeModelIndex() {
  const { data: makes, isLoading: makesLoading } = useMakes()
  const { data: models, isLoading: modelsLoading } = useAllModels()
  return {
    makes: makes ?? [],
    models: models ?? [],
    isLoading: makesLoading || modelsLoading,
  }
}