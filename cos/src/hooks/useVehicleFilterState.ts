// src/hooks/useVehicleFilterState.ts
//
// Centralized filter state for the whole vehicle-search experience.
// Both the Hero quick bar and the advanced panel read from and write to
// this single hook instance — no more duplicated useState() calls spread
// across HeroSection and AdvancedSearchPanelHero.

import { useCallback, useMemo, useState } from "react"
import type { AdvancedFilters } from "@/components/AdvancedSearchPanel"
import {
  EMPTY_VEHICLE_FILTERS,
  ADVANCED_ONLY_KEYS,
  type VehicleFilterState,
} from "@/types/vehicleFilters"

export function useVehicleFilterState(initial?: Partial<VehicleFilterState>) {
  const [filters, setFilters] = useState<VehicleFilterState>({
    ...EMPTY_VEHICLE_FILTERS,
    ...initial,
  })

  // ── Generic setter for any single-value field ────────────────────────────
  const set = useCallback(
    <K extends keyof VehicleFilterState>(key: K, val: VehicleFilterState[K]) =>
      setFilters((f) => ({ ...f, [key]: val })),
    []
  )

  // ── Toggle helper for checkbox/multi-select fields ───────────────────────
  const toggleMulti = useCallback(
    (key: keyof VehicleFilterState, val: string) =>
      setFilters((f) => {
        const arr = f[key] as string[]
        return {
          ...f,
          [key]: arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val],
        }
      }),
    []
  )

  // ── Cascading quick-bar setters (mirrors the original HeroSection logic:
  //    changing Year/Make/Model clears whatever depends on it) ─────────────
  const setYear = useCallback((year: string) => {
    setFilters((f) => ({ ...f, year, variant: "" }))
  }, [])

  const setMake = useCallback((make: string) => {
    setFilters((f) => ({ ...f, make, model: "", variant: "" }))
  }, [])

  const setModel = useCallback((model: string) => {
    setFilters((f) => ({ ...f, model, variant: "" }))
  }, [])

  const setVariant = useCallback((variant: string) => set("variant", variant), [set])

  const reset = useCallback(() => setFilters(EMPTY_VEHICLE_FILTERS), [])

  // Only clears the advanced-panel fields, keeping Year/Make/Model/Variant —
  // used by the advanced panel's own "Reset" button, matching old behavior
  // where resetting the advanced panel didn't touch the Hero quick bar.
  const resetAdvanced = useCallback(() => {
    setFilters((f) => {
      const next = { ...f }
      for (const k of ADVANCED_ONLY_KEYS) {
        ;(next as any)[k] = (EMPTY_VEHICLE_FILTERS as any)[k]
      }
      return next
    })
  }, [])

  // Count of active advanced-panel filters (drives the badge on "Apply").
  const activeAdvancedCount = useMemo(
    () =>
      ADVANCED_ONLY_KEYS.reduce((acc, key) => {
        const v = filters[key]
        if (Array.isArray(v)) return acc + v.length
        return acc + (v ? 1 : 0)
      }, 0),
    [filters]
  )

  // Same merge logic HeroSection used to build navigation state:
  // an explicit advanced yearFrom/yearTo wins, otherwise fall back to the
  // single quick-bar Year select.
  const buildNavigationFilters = useCallback((): Partial<AdvancedFilters> => {
    const merged: Partial<AdvancedFilters> = {
      ...filters,
      make: filters.make || undefined,
      model: filters.model || undefined,
      variant: filters.variant || undefined,
      yearFrom: filters.yearFrom || filters.year || undefined,
      yearTo: filters.yearTo || filters.year || undefined,
    } as Partial<AdvancedFilters>
    return merged
  }, [filters])

  return {
    filters,
    set,
    setYear,
    setMake,
    setModel,
    setVariant,
    toggleMulti,
    reset,
    resetAdvanced,
    activeAdvancedCount,
    buildNavigationFilters,
  }
}

export type UseVehicleFilterStateReturn = ReturnType<typeof useVehicleFilterState>