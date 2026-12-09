// src/types/vehicleFilters.ts
//
// Single source of truth for every vehicle-filter field used across the app.
// Replaces the old split between:
//   - HeroSection's local (selectedYear, selectedMake, selectedModel, selectedVariant)
//   - AdvancedSearchPanelHero's local HeroAdvancedFilters
//
// Both the quick bar (Year / Make / Model / Variant) and the advanced panel
// (price, mileage, body type, colour, etc.) now read/write this one shape.

export interface VehicleFilterState {
  // ── Quick filters (Hero search bar) ──────────────────────────────────────
  year: string
  make: string
  model: string
  variant: string

  // ── Advanced filters (formerly HeroAdvancedFilters) ──────────────────────
  yearFrom: string
  yearTo: string
  fromCountry: string
  toCountry: string
  priceFrom: string
  priceTo: string
  mileageFrom: string
  mileageTo: string
  eta: string
  fromPort: string
  toPort: string
  fromPostingDate: string
  toPostingDate: string
  vehicleStatuses: string[]
  gearboxes: string[]
  bodyTypes: string[]
  colours: string[]
  doors: string[]
  seats: string[]
  fuelTypes: string[]
  accelerations: string[]
  driveTypes: string[]
  bootSpaces: string[]
  sellerTypes: string[]
  engineSizeFrom: string
  engineSizeTo: string
}

export const EMPTY_VEHICLE_FILTERS: VehicleFilterState = {
  year: "", make: "", model: "", variant: "",

  yearFrom: "", yearTo: "",
  priceFrom: "", priceTo: "",
  fromCountry: "", toCountry: "",
  mileageFrom: "", mileageTo: "",
  eta: "", fromPort: "", toPort: "",
  fromPostingDate: "", toPostingDate: "",
  vehicleStatuses: [], gearboxes: [],
  bodyTypes: [], colours: [], doors: [], seats: [],
  fuelTypes: [], accelerations: [], driveTypes: [],
  bootSpaces: [], sellerTypes: [],
  engineSizeFrom: "", engineSizeTo: "",
}

// Keys that count toward the "N active filters" badge on the Apply button.
// Year/Make/Model/Variant are surfaced directly in the quick bar, so they're
// excluded from that badge exactly like before (the old badge only counted
// the advanced-panel fields).
export const ADVANCED_ONLY_KEYS: (keyof VehicleFilterState)[] = [
  "yearFrom", "yearTo", "fromCountry", "toCountry", "priceFrom", "priceTo",
  "mileageFrom", "mileageTo", "eta", "fromPort", "toPort",
  "fromPostingDate", "toPostingDate", "vehicleStatuses", "gearboxes",
  "bodyTypes", "colours", "doors", "seats", "fuelTypes", "accelerations",
  "driveTypes", "bootSpaces", "sellerTypes", "engineSizeFrom", "engineSizeTo",
]

// Backward-compat alias — `computeFilterCounts` / `AdvancedSearchPanelHero`
// callers that still import `HeroAdvancedFilters` keep working unchanged,
// since VehicleFilterState is a structural superset of the old shape.
export type HeroAdvancedFilters = VehicleFilterState