// src/hooks/useAdSearchSuggestions.ts
//
// Builds the header search bar's autocomplete suggestions from ACTUAL ad
// inventory — distinct Make/Model/Year combinations that currently have
// listings — rather than the full static Make/Model catalog (which can
// list entries nobody has posted a car for yet).
//
// Deliberately does NOT go through the useAds() hook in useVehicles.ts.
// That hook always fires (no `enabled` control), and we want this query
// to stay dormant until the user actually starts typing in the search
// box. Calling useQuery directly here with `limit` set caps the fetch to
// a reasonable sample of recent listings — plenty to build a useful
// suggestion set without pulling the entire inventory over the wire on
// every keystroke's first fetch (OLX/PakWheels-style search bars work the
// same way: a capped, ranked shortlist, not an exhaustive index).

import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { getAds, type Ad } from "@/api/vehicles"

const STALE_TIME = 1000 * 60 * 5 // matches CACHE_TIMES.AD_LISTINGS elsewhere
const SUGGESTION_SAMPLE_SIZE = 300 // ads fetched to BUILD the suggestion pool
const DEFAULT_DROPDOWN_LIMIT = 6   // suggestions actually SHOWN, OLX/PakWheels-style

export interface AdSearchSuggestion {
  key: string
  label: string
  make: string
  model: string
  year?: string
}

export function useAdSearchSuggestions(enabled: boolean) {
  const { data: ads, isLoading } = useQuery<Ad[], Error>({
    queryKey: ["ads", { limit: SUGGESTION_SAMPLE_SIZE }],
    queryFn: () => getAds({ limit: SUGGESTION_SAMPLE_SIZE }),
    enabled,
    staleTime: STALE_TIME,
    gcTime: STALE_TIME * 2,
  })

  const suggestions = useMemo<AdSearchSuggestion[]>(() => {
    if (!ads) return []
    const seen = new Set<string>()
    const list: AdSearchSuggestion[] = []
    for (const ad of ads) {
      if (!ad.make || !ad.model) continue
      const key = `${ad.make}|${ad.model}|${ad.year ?? ""}`
      if (seen.has(key)) continue
      seen.add(key)
      list.push({
        key,
        label: [ad.make, ad.model, ad.year].filter(Boolean).join(" "),
        make: ad.make,
        model: ad.model,
        year: ad.year,
      })
    }
    return list.sort((a, b) => a.label.localeCompare(b.label))
  }, [ads])

  return { suggestions, isLoading }
}

/**
 * Filters + ranks the suggestion list against typed text, OLX/PakWheels
 * style: a short, relevance-ordered list rather than every partial match.
 *
 * Ranking (best first):
 *   1. Label starts with the full query          ("Suzuki Al…" for "suzuki al")
 *   2. Any word in the label starts with a word   ("Alto" for "alto")
 *      from the query
 *   3. Query words merely appear somewhere in      ("Grand Suzuki Vitara"
 *      the label                                    for "suzuki")
 * Ties within a rank break alphabetically. Capped to `limit` (default 6).
 */
export function filterAdSuggestions(
  suggestions: AdSearchSuggestion[],
  query: string,
  limit = DEFAULT_DROPDOWN_LIMIT
): AdSearchSuggestion[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const words = q.split(/\s+/).filter(Boolean)

  const ranked: { s: AdSearchSuggestion; rank: number }[] = []

  for (const s of suggestions) {
    const label = s.label.toLowerCase()
    const labelWords = label.split(/\s+/)

    const allWordsPresent = words.every((w) => label.includes(w))
    if (!allWordsPresent) continue

    let rank = 3
    if (label.startsWith(q)) {
      rank = 1
    } else if (words.every((w) => labelWords.some((lw) => lw.startsWith(w)))) {
      rank = 2
    }

    ranked.push({ s, rank })
  }

  ranked.sort((a, b) => a.rank - b.rank || a.s.label.localeCompare(b.s.label))

  return ranked.slice(0, limit).map((r) => r.s)
}