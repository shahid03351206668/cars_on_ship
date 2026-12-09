// src/utils/filterCounts.ts
//
// Pure utility — zero network calls.
// Takes the in-memory Ad catalogue and the current filter state,
// returns a count map for every filterable dimension.
//
// COUNTING STRATEGY (faceted search):
// For each dimension, count ads that pass ALL other active filters
// but IGNORE the filter for that dimension itself.
// This means option counts show "how many results if I pick this".
//
// Year / Make / Model / Variant (the Hero quick bar) don't have their own
// facet-count display, so they're treated as always-active constraints —
// picking any of them narrows the counts shown for every filter below,
// exactly like the advanced-panel fields do for each other.

// ── TEMPORARY: unconditional module-load diagnostic ──────────────────────
// This runs the instant this file is imported/executed by the browser —
// no filter selection needed. If this doesn't appear in the console after
// a hard reload, the browser is not running this build of the file at all
// (stale bench assets / browser cache), and nothing below matters yet.
console.log("[filterCounts.ts] MODULE LOADED — build marker", new Date().toISOString())

import type { AdForCount } from "@/hooks/useAllAds"

// ─── Input type ───────────────────────────────────────────────────────────────
//
// Deliberately loose: every field is optional. This lets ANY filter shape in
// the app — VehicleFilterState (Hero + advanced-panel), the separate
// AdvancedFilters used by AdvancedSearchPanel.tsx on /cars, or any future
// filter bag — be passed straight in without needing every field to exist.
// Fields this function doesn't know about (fromCity, limit, etc.) are simply
// ignored; fields it does know about but the caller doesn't have (e.g. no
// quick "year" field) are treated as "not set".

export interface FilterCountableFilters {
  year?: string
  make?: string
  model?: string
  variant?: string
  yearFrom?: string
  yearTo?: string
  priceFrom?: string
  priceTo?: string
  mileageFrom?: string
  mileageTo?: string
  eta?: string
  fromPort?: string
  toPort?: string
  engineSizeFrom?: string
  engineSizeTo?: string
  vehicleStatuses?: string[]
  gearboxes?: string[]
  bodyTypes?: string[]
  colours?: string[]
  doors?: string[]
  seats?: string[]
  fuelTypes?: string[]
  accelerations?: string[]
  driveTypes?: string[]
  bootSpaces?: string[]
  sellerTypes?: string[]
}

// ─── Return type ──────────────────────────────────────────────────────────────

export interface FilterCounts {
  years:           Record<string, number>
  prices:          Record<string, number>
  mileages:        Record<string, number>
  etaOptions:      Record<string, number>
  fromPorts:       Record<string, number>
  toPorts:         Record<string, number>
  engineSizes:     Record<string, number>
  vehicleStatuses: Record<string, number>
  gearboxes:       Record<string, number>
  bodyTypes:       Record<string, number>
  colours:         Record<string, number>
  doors:           Record<string, number>
  seats:           Record<string, number>
  fuelTypes:       Record<string, number>
  accelerations:   Record<string, number>
  driveTypes:      Record<string, number>
  bootSpaces:      Record<string, number>
  sellerTypes:     Record<string, number>
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toNum = (v: unknown): number => {
  const n = Number(v)
  return isNaN(n) ? -Infinity : n
}

const eqCaseInsensitive = (a: string | undefined, b: string): boolean =>
  (a ?? "").trim().toLowerCase() === b.trim().toLowerCase()

/** Increment a string-keyed counter; skips null / undefined / empty string. */
function inc(map: Record<string, number>, key: string | number | undefined | null) {
  if (key == null || key === "") return
  const k = String(key)
  map[k] = (map[k] ?? 0) + 1
}

/**
 * Returns true if `ad` passes every active filter EXCEPT the dimensions
 * listed in `skip`.
 */
function passes(
  ad: AdForCount,
  f: FilterCountableFilters,
  skip: ReadonlySet<string>
): boolean {

  // ── Quick-bar filters (Year / Make / Model / Variant) ───────────────────
  // These always apply — there's no dedicated facet-count UI for them, so
  // they act as a constant narrowing constraint on every other dimension's
  // counts. Year is merged with the advanced yearFrom/yearTo range below
  // (same "quick year acts as an exact from+to" rule used at search time).
  // All optional here, so callers without a quick "year"/"make" field
  // (e.g. AdvancedSearchPanel.tsx's AdvancedFilters) are unaffected.
  if (f.make && !eqCaseInsensitive(ad.make, f.make)) return false
  if (f.model && !eqCaseInsensitive(ad.model, f.model)) return false
  if (f.variant && !eqCaseInsensitive(ad.variant, f.variant)) return false

  // ── Numeric range filters ────────────────────────────────────────────────
  if (!skip.has("year")) {
    const yearFrom = f.yearFrom || f.year
    const yearTo = f.yearTo || f.year
    if (yearFrom && toNum(ad.year) < toNum(yearFrom)) return false
    if (yearTo   && toNum(ad.year) > toNum(yearTo))   return false
  }
  if (!skip.has("price")) {
    if (f.priceFrom && toNum(ad.price) < toNum(f.priceFrom)) return false
    if (f.priceTo   && toNum(ad.price) > toNum(f.priceTo))   return false
  }
  if (!skip.has("mileage")) {
    if (f.mileageFrom && toNum(ad.mileage) < toNum(f.mileageFrom)) return false
    if (f.mileageTo   && toNum(ad.mileage) > toNum(f.mileageTo))   return false
  }
  if (!skip.has("engineSize")) {
    if (f.engineSizeFrom && toNum(ad.engine_size) < toNum(f.engineSizeFrom)) return false
    if (f.engineSizeTo   && toNum(ad.engine_size) > toNum(f.engineSizeTo))   return false
  }

  // ── ETA — field may be "eta" or "eta_days" on the Ad row ────────────────
  if (!skip.has("eta")) {
    const adEta = ad.eta_days ?? ad.eta  // normalised in useAllAds, but guard here too
    if (f.eta && toNum(adEta) > toNum(f.eta)) return false
  }

  // ── Port ─────────────────────────────────────────────────────────────────
  if (!skip.has("fromPort") && f.fromPort && ad.from_port !== f.fromPort) return false
  if (!skip.has("toPort")   && f.toPort   && ad.to_port   !== f.toPort)   return false

  // ── Checkbox array filters ───────────────────────────────────────────────
  const chk = (dim: string, adVal: string | undefined, sel: string[] | undefined) =>
    skip.has(dim) || !sel?.length || sel.includes(adVal ?? "")

  if (!chk("vehicleStatuses", ad.vehicle_status, f.vehicleStatuses)) return false
  if (!chk("gearboxes",       ad.gearbox,         f.gearboxes))       return false
  if (!chk("bodyTypes",       ad.body_type,        f.bodyTypes))       return false
  if (!chk("colours",         ad.colour,           f.colours))         return false
  if (!chk("doors",           ad.doors,            f.doors))           return false
  if (!chk("seats",           ad.seats,            f.seats))           return false
  if (!chk("fuelTypes",       ad.fuel_type,        f.fuelTypes))       return false
  if (!chk("accelerations",   ad.acceleration,     f.accelerations))   return false
  if (!chk("driveTypes",      ad.drive_type,       f.driveTypes))      return false
  if (!chk("bootSpaces",      ad.boot_space,       f.bootSpaces))      return false
  if (!chk("sellerTypes",     ad.seller_type,      f.sellerTypes))     return false

  return true
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function computeFilterCounts(
  allAds: AdForCount[],
  filters: FilterCountableFilters
): FilterCounts {

  // ── Temporary unconditional diagnostic (not gated behind import.meta.env.DEV,
  // so it prints in every build mode) ─────────────────────────────────────
  // Remove this block once Make/Model/Variant counting is confirmed working.
  if (filters.make || filters.model || filters.variant) {
    console.log("[computeFilterCounts] called with", {
      make: filters.make,
      model: filters.model,
      variant: filters.variant,
      totalAdsReceived: allAds.length,
      sampleAd: allAds[0],
    })
    if (allAds.length > 0) {
      const sample = allAds[0]
      console.log("[computeFilterCounts] sample ad has fields:", Object.keys(sample))
      if (filters.make) {
        const matches = allAds.filter(
          (ad) => (ad.make ?? "").trim().toLowerCase() === filters.make!.trim().toLowerCase()
        ).length
        console.log(`[computeFilterCounts] ads matching make="${filters.make}":`, matches, "of", allAds.length)
        console.log("[computeFilterCounts] distinct ad.make values seen:", [...new Set(allAds.map((a) => a.make))].slice(0, 15))
      }
    }
  }

  const years:           Record<string, number> = {}
  const prices:          Record<string, number> = {}
  const mileages:        Record<string, number> = {}
  const etaOptions:      Record<string, number> = {}
  const fromPorts:       Record<string, number> = {}
  const toPorts:         Record<string, number> = {}
  const engineSizes:     Record<string, number> = {}
  const vehicleStatuses: Record<string, number> = {}
  const gearboxes:       Record<string, number> = {}
  const bodyTypes:       Record<string, number> = {}
  const colours:         Record<string, number> = {}
  const doors:           Record<string, number> = {}
  const seats:           Record<string, number> = {}
  const fuelTypes:       Record<string, number> = {}
  const accelerations:   Record<string, number> = {}
  const driveTypes:      Record<string, number> = {}
  const bootSpaces:      Record<string, number> = {}
  const sellerTypes:     Record<string, number> = {}

  // Pre-build the skip sets once (avoids `new Set(...)` inside the loop)
  const SKIP: Record<string, ReadonlySet<string>> = {
    year:           new Set(["year"]),
    price:          new Set(["price"]),
    mileage:        new Set(["mileage"]),
    eta:            new Set(["eta"]),
    fromPort:       new Set(["fromPort"]),
    toPort:         new Set(["toPort"]),
    engineSize:     new Set(["engineSize"]),
    vehicleStatus:  new Set(["vehicleStatuses"]),
    gearbox:        new Set(["gearboxes"]),
    bodyType:       new Set(["bodyTypes"]),
    colour:         new Set(["colours"]),
    doors:          new Set(["doors"]),
    seats:          new Set(["seats"]),
    fuelType:       new Set(["fuelTypes"]),
    acceleration:   new Set(["accelerations"]),
    driveType:      new Set(["driveTypes"]),
    bootSpace:      new Set(["bootSpaces"]),
    sellerType:     new Set(["sellerTypes"]),
  }

  for (const ad of allAds) {
    // ── Numeric / select dimensions ────────────────────────────────────────
    if (passes(ad, filters, SKIP.year))      inc(years,      ad.year)
    if (passes(ad, filters, SKIP.price))     inc(prices,     ad.price)
    if (passes(ad, filters, SKIP.mileage))   inc(mileages,   ad.mileage)
    if (passes(ad, filters, SKIP.engineSize)) inc(engineSizes, ad.engine_size)
    if (passes(ad, filters, SKIP.fromPort))  inc(fromPorts,  ad.from_port)
    if (passes(ad, filters, SKIP.toPort))    inc(toPorts,    ad.to_port)

    // ETA: count ad under every ceiling bracket it qualifies for
    if (passes(ad, filters, SKIP.eta)) {
      const etaVal = toNum(ad.eta_days ?? ad.eta)
      if (etaVal !== -Infinity) {
        for (const cap of [7, 14, 30, 60]) {
          if (etaVal <= cap) inc(etaOptions, String(cap))
        }
      }
    }

    // ── Checkbox dimensions ────────────────────────────────────────────────
    if (passes(ad, filters, SKIP.vehicleStatus)) inc(vehicleStatuses, ad.vehicle_status)
    if (passes(ad, filters, SKIP.gearbox))       inc(gearboxes,       ad.gearbox)
    if (passes(ad, filters, SKIP.bodyType))      inc(bodyTypes,       ad.body_type)
    if (passes(ad, filters, SKIP.colour))        inc(colours,         ad.colour)
    if (passes(ad, filters, SKIP.doors))         inc(doors,           ad.doors)
    if (passes(ad, filters, SKIP.seats))         inc(seats,           ad.seats)
    if (passes(ad, filters, SKIP.fuelType))      inc(fuelTypes,       ad.fuel_type)
    if (passes(ad, filters, SKIP.acceleration))  inc(accelerations,   ad.acceleration)
    if (passes(ad, filters, SKIP.driveType))     inc(driveTypes,      ad.drive_type)
    if (passes(ad, filters, SKIP.bootSpace))     inc(bootSpaces,      ad.boot_space)
    if (passes(ad, filters, SKIP.sellerType))    inc(sellerTypes,     ad.seller_type)
  }

  return {
    years, prices, mileages, etaOptions, fromPorts, toPorts, engineSizes,
    vehicleStatuses, gearboxes, bodyTypes, colours, doors, seats,
    fuelTypes, accelerations, driveTypes, bootSpaces, sellerTypes,
  }
}

// ─── Label formatters ─────────────────────────────────────────────────────────

/**
 * Appends "(N)" when an exact-match count exists.
 * Used for: year, port, ETA options, checkbox labels.
 * e.g. withCount("Automatic", map, "Automatic") → "Automatic (42)"
 */
export function withCount(
  label: string,
  countMap: Record<string, number>,
  value: string
): string {
  const n = countMap[value]
  if (!n) return label
  return `${label} (${n.toLocaleString()})`
}

/** Alias — clearer name when used for exact-value select options (year, port). */
export const withExactCount = withCount

/**
 * For range-bracket selects (price, mileage, engine size):
 * sums all ads whose raw field value is ≤ upperBound.
 * e.g. withUpperBucketCount("50,000 km", mileageMap, "50000") → "50,000 km (88)"
 */
export function withUpperBucketCount(
  label: string,
  rawCountMap: Record<string, number>,  // raw ad field value → count of ads with that value
  upperBound: string
): string {
  const ub = Number(upperBound)
  if (isNaN(ub)) return label
  let total = 0
  for (const [k, c] of Object.entries(rawCountMap)) {
    if (Number(k) <= ub) total += c
  }
  if (!total) return label
  return `${label} (${total.toLocaleString()})`
}