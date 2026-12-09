// src/lib/parseVehicleSearch.ts
//
// Turns free-text search input into Make / Model / Year filter values.
//
// Handles, order-independent:
//   "alto 2022"            -> model: Alto,          year: 2022  (make looked up from catalog)
//   "suzuki alto"           -> make: Suzuki,         model: Alto
//   "alto suzuki"           -> make: Suzuki,         model: Alto  (order doesn't matter)
//   "land cruiser 2001"     -> model: Land Cruiser,  year: 2001  (multi-word model)
//   "honda city"            -> make: Honda,          model: City
//   "honda 2002"            -> make: Honda,          year: 2002  (no model typed)
//
// This is a pure function — no network calls — so it's easy to unit test
// and reuse from anywhere (Header search bar today; could back a future
// search-suggestions dropdown later).

import type { Make, Model } from "@/api/vehicles"

export interface ParsedVehicleSearch {
  make?: string
  model?: string
  yearFrom?: string
  yearTo?: string
  // Not produced by parseVehicleSearch() itself — this is here so the
  // Header can hand the exact same shape to navigate({ state: { searchFilters } })
  // whether it's carrying real values or explicitly signaling "the user
  // submitted an empty search, clear whatever filters are active."
  reset?: boolean
}

const YEAR_RE = /\b(19|20)\d{2}\b/

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Finds the longest name from `candidates` that appears as a whole
 * word/phrase match inside `text` (case-insensitive). Longest-first so a
 * multi-word name like "Land Cruiser" wins over a shorter unrelated
 * partial match. Returns the matched candidate's original casing plus the
 * input text with that match blanked out, so a second pass (e.g. matching
 * Make after Model) doesn't re-match the same words.
 */
function extractLongestMatch(
  text: string,
  candidates: string[]
): { match: string | null; remaining: string } {
  const sorted = [...candidates].sort((a, b) => b.length - a.length)
  for (const candidate of sorted) {
    if (!candidate) continue
    const pattern = new RegExp(`\\b${escapeRegex(candidate.toLowerCase())}\\b`, "i")
    if (pattern.test(text)) {
      return { match: candidate, remaining: text.replace(pattern, " ").trim() }
    }
  }
  return { match: null, remaining: text }
}

export function parseVehicleSearch(
  rawQuery: string,
  makes: Make[],
  models: Model[]
): ParsedVehicleSearch {
  let text = rawQuery.toLowerCase().trim().replace(/\s+/g, " ")
  if (!text) return {}

  // ── Year ──────────────────────────────────────────────────────────────
  const yearMatch = text.match(YEAR_RE)
  const year = yearMatch ? yearMatch[0] : undefined
  if (yearMatch) {
    text = text.replace(YEAR_RE, " ").trim().replace(/\s+/g, " ")
  }

  // ── Model first — multi-word names like "Land Cruiser" need matching
  //    before Make, otherwise a leftover word like "cruiser" could get
  //    treated as noise once Make removal runs first. ────────────────────
  const modelNames = models.map((m) => m.name)
  const { match: modelMatch, remaining: afterModel } = extractLongestMatch(text, modelNames)

  // ── Make — search whatever's left after removing the model name, so
  //    "suzuki alto" and "alto suzuki" both resolve the same way. ────────
  const makeNames = makes.map((m) => m.name)
  const { match: makeMatch } = extractLongestMatch(afterModel || text, makeNames)

  // If a model matched but the typed text didn't separately name a make
  // (e.g. "alto 2022"), fall back to the model's own make from the
  // catalog so the filter is still fully resolved.
  let resolvedMake = makeMatch ?? undefined
  if (modelMatch && !resolvedMake) {
    resolvedMake = models.find((m) => m.name === modelMatch)?.make
  }

  return {
    make: resolvedMake,
    model: modelMatch ?? undefined,
    yearFrom: year,
    yearTo: year,
  }
}