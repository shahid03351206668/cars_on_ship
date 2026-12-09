import type { Ad } from "../api/vehicles"

// ─── Types ─────────────────────────────────────────────────

export type CarFilterKey = "makeModel" | "price" | "year" | "mileage" | "gearbox" | "bodyType"

export interface CarFilters {
  make?: string
  model?: string
  yearFrom?: string
  yearTo?: string
  priceFrom?: string
  priceTo?: string
  mileageFrom?: string
  mileageTo?: string
  gearboxes?: string[]
  bodyTypes?: string[]
}

// ─── Client-side filter helper ─────────────────────────────
// Handles make / model / year / gearbox / bodyType locally.
// (price & mileage are forwarded to the API by the caller.)

export function applyCarFilters(cars: Ad[], filters: CarFilters): Ad[] {
  return cars.filter((car) => {
    if (filters.make && car.make?.toLowerCase() !== filters.make.toLowerCase()) return false
    if (filters.model && car.model?.toLowerCase() !== filters.model.toLowerCase()) return false

    const carYear = car.year != null ? Number(car.year) : null
    const hasYear = carYear != null && !isNaN(carYear)
    if (filters.yearFrom) {
      if (!hasYear) return false
      if (carYear! < Number(filters.yearFrom)) return false
    }
    if (filters.yearTo) {
      if (!hasYear) return false
      if (carYear! > Number(filters.yearTo)) return false
    }

    if (filters.gearboxes?.length) {
      if (!car.gearbox || !filters.gearboxes.includes(car.gearbox)) return false
    }
    if (filters.bodyTypes?.length) {
      if (!car.body_type || !filters.bodyTypes.includes(car.body_type)) return false
    }

    return true
  })
}