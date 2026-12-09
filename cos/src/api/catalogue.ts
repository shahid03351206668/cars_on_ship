import { useQuery } from "@tanstack/react-query"
import { authGet } from "./auth"
import type { AuctionLot, Photo } from "./japanAuction"

// The provider's Cars catalogue, read by our server (cars_on_ship.catalogue) and cached there for a day.
const method = (name: string) => `/api/method/cars_on_ship.catalogue.${name}`

export interface CatalogueOption {
  id: string
  modification: string
  chassis: string // "3BD-S700V"
  chassis_code: string // "S700V"
  engine: string
  drive: string
  gearbox: string
  volume: string
  power: string
  fuel: string
  price: string // thousands of yen
  period: string // "2024.11~"
  photo: Photo | null
  matched: boolean // fits the lot's chassis code and year
}

export interface CatalogueModels {
  make: string
  model: string
  options: CatalogueOption[]
  selected: string | null // the modification that fits the lot best
}

export type SpecKind = "text" | "exist" | "unknown" | "option"

export interface CatalogueSpec {
  id: string
  make: string
  model: string
  modification: string
  photos: Photo[]
  sections: { title: string; rows: { label: string; value: string; kind: SpecKind }[] }[]
  gear_ratio: { headers: string[]; values: string[] } | null
  colours: { hex: string; name: string }[]
}

export const useCatalogueModels = (lot: Pick<AuctionLot, "make_id" | "model_id" | "body" | "year" | "grade" | "drive" | "engine_cc" | "transmission">) =>
  useQuery({
    queryKey: ["catalogue", "models", lot.make_id, lot.model_id, lot.body, lot.year, lot.grade, lot.drive, lot.engine_cc, lot.transmission],
    queryFn: () =>
      authGet<CatalogueModels>(method("get_catalogue_models"), {
        make_id: String(lot.make_id),
        model_id: String(lot.model_id),
        kuzov: lot.body,
        year: String(lot.year),
        grade: lot.grade,
        drive: lot.drive,
        cc: String(lot.engine_cc),
        transmission: lot.transmission,
      }),
    enabled: lot.make_id > 0 && lot.model_id > 0,
    staleTime: 60 * 60 * 1000,
    retry: false,
  })

export const useCatalogueSpec = (id: string | null) =>
  useQuery({
    queryKey: ["catalogue", "spec", id],
    queryFn: () => authGet<CatalogueSpec>(method("get_catalogue_spec"), { catalog_id: id ?? "" }),
    enabled: !!id,
    staleTime: 60 * 60 * 1000,
    retry: false,
  })
