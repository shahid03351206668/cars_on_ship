import { useQuery } from "@tanstack/react-query";
import { 
  getCsrfToken, 
  BASE_URL,
  type Year, 
  type Port, 
  type VehicleStatus, 
  type Feature, 
  type EnginePower, 
  type Gearbox, 
  type BodyType, 
  type Colour, 
  type DoorOption, 
  type SeatOption, 
  type FuelType, 
  type AccelerationRange, 
  type DriveType, 
  type BootSpace, 
  type SellerType,
  type Make,
  type Model,
  type Variant,
} from "./vehicles";

// ─── New Dynamic Option Types ─────────────────────────────────

/** ETA doctype — only has `name` field (e.g. "7 Days", "30 Days") */
export interface ETAOption {
  name: string
}

/** Engine Size doctype — only has `name` field (e.g. "660cc", "2000cc") */
export interface EngineSize {
  name: string
}





// ─── Fetchers ─────────────────────────────────────────────────

export const getYears = async (): Promise<Year[]> => {
  const url = new URL(`/api/resource/Year`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "year"]));
  url.searchParams.append("limit", "0"); // all years, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getPorts = async (country?: string): Promise<Port[]> => {
  const url = new URL(`/api/resource/Port`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "country"]));
  url.searchParams.append("limit", "0");
  if (country) {
    url.searchParams.append("filters", JSON.stringify([["country", "=", country]]));
  }
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getVehicleStatuses = async (): Promise<VehicleStatus[]> => {
  const url = new URL(`/api/resource/Vehicle Status`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getFeatures = async (): Promise<Feature[]> => {
  const url = new URL(`/api/resource/Features`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getEnginePower = async (): Promise<EnginePower[]> => {
  const url = new URL(`/api/resource/Engine Power`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getGearboxes = async (): Promise<Gearbox[]> => {
  const url = new URL(`/api/resource/Gearbox`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getBodyTypes = async (): Promise<BodyType[]> => {
  const url = new URL(`/api/resource/Body type`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "icon"]))
  url.searchParams.append("limit", "0"); // Get all records
  
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getColours = async (): Promise<Colour[]> => {
  const url = new URL(`/api/resource/Colour`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "color_code"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getDoorOptions = async (): Promise<DoorOption[]> => {
  const url = new URL(`/api/resource/Doors`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getSeatOptions = async (): Promise<SeatOption[]> => {
  const url = new URL(`/api/resource/Seats`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getFuelTypes = async (): Promise<FuelType[]> => {
  const url = new URL(`/api/resource/Fuel Type`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getAccelerationRanges = async (): Promise<AccelerationRange[]> => {
  const url = new URL(`/api/resource/Acceleration`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getDriveTypes = async (): Promise<DriveType[]> => {
  const url = new URL(`/api/resource/Drive type`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getBootSpaces = async (): Promise<BootSpace[]> => {
  const url = new URL(`/api/resource/Boot space`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getSellerTypes = async (): Promise<SellerType[]> => {
  const url = new URL(`/api/resource/Seller type`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getMakes = async (): Promise<Make[]> => {
  const url = new URL(`/api/resource/Make`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "logo"]));
  url.searchParams.append("limit", "0"); // 0 = no limit, returns all records
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getModels = async (make?: string): Promise<Model[]> => {
  const url = new URL(`/api/resource/Model`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "make"]));
  url.searchParams.append("limit", "0"); // all models, not just the first 20
  if (make) {
    url.searchParams.append("filters", JSON.stringify([["make", "=", make]]));
  }
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const getVariants = async (model?: string, year?: string): Promise<Variant[]> => {
  const url = new URL(`/api/resource/Variant`, BASE_URL);
  // engine_power is a plain field on Variant now (one value per variant,
  // no longer a child table) — a list fetch can return it directly for
  // every matching variant, unlike a child table which needs a
  // single-document GET per record (see getVariantFeatures below).
  url.searchParams.append("fields", JSON.stringify(["name", "model", "year", "variant", "engine_power"]));
  const filters: [string, string, string][] = [];
  if (model) filters.push(["model", "=", model]);
  if (year) filters.push(["year", "=", year]);
  if (filters.length) url.searchParams.append("filters", JSON.stringify(filters));
  url.searchParams.append("limit", "0");
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

/**
 * The specific Variant record's own `features` child table — rows of the
 * shared "Ad Features" child doctype (the same one the Ad doctype's own
 * ad_features field uses), whose value column is itself called
 * `features`. Unlike getVariants() (a list fetch), this hits the
 * single-document endpoint, since Frappe's list endpoint doesn't return
 * child table rows even when you name them in `fields` — only a
 * single-document GET (which loads the full doc server-side) does.
 */
interface VariantFeatureRow {
  features: string;
}

export const getVariantFeatures = async (variantName: string): Promise<string[]> => {
  const url = new URL(`/api/resource/Variant/${encodeURIComponent(variantName)}`, BASE_URL);
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  const json = await res.json();
  const rows = (json.data?.features ?? []) as VariantFeatureRow[];
  return rows.map((r) => r.features).filter(Boolean);
};

/**
 * The `features` child table of one Model — the feature choices Add Car offers once a model is
 * picked. Like getVariantFeatures, a child table only comes back on a single-document GET.
 */
export const getModelFeatures = async (modelName: string): Promise<string[]> => {
  const url = new URL(`/api/resource/Model/${encodeURIComponent(modelName)}`, BASE_URL);
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  const json = await res.json();
  const rows = (json.data?.features ?? []) as VariantFeatureRow[];
  return rows.map((r) => r.features).filter(Boolean);
};

/**
 * ETA doctype — fetches `name` only (e.g. "7 Days", "14 Days", "30 Days").
 * The `name` field is used as both the display label and the submitted filter value.
 */
export const getETAOptions = async (): Promise<ETAOption[]> => {
  const url = new URL(`/api/resource/ETA`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

/**
 * Engine Size doctype — fetches `name` only (e.g. "660cc", "2000cc").
 * The `name` field is used as both the display label and the submitted filter value.
 */
export const getEngineSizes = async (): Promise<EngineSize[]> => {
  const url = new URL(`/api/resource/Engine Size`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0"); // all records, not just the first 20
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

// ─── TanStack Query hooks ─────────────────────────────────────
const STATIC = {
  staleTime: Infinity,
  gcTime: Infinity,
} as const;

export const useYears              = () => useQuery<Year[]>            ({ queryKey: ["options", "years"],            queryFn: getYears,            ...STATIC });
export const usePorts = (country?: string) =>
  useQuery<Port[]>({
    queryKey: ["options", "ports", country ?? "none"],
    queryFn: () => getPorts(country),
    enabled: !!country,
    ...STATIC,
  });
export const useVehicleStatuses    = () => useQuery<VehicleStatus[]>   ({ queryKey: ["options", "vehicleStatuses"],  queryFn: getVehicleStatuses,  ...STATIC });
export const useFeatures           = () => useQuery<Feature[]>         ({ queryKey: ["options", "features"],         queryFn: getFeatures,         ...STATIC });
export const useEnginePower        = () => useQuery<EnginePower[]>     ({ queryKey: ["options", "enginePower"],      queryFn: getEnginePower,      ...STATIC });
export const useGearboxes          = () => useQuery<Gearbox[]>         ({ queryKey: ["options", "gearboxes"],        queryFn: getGearboxes,        ...STATIC });
export const useBodyTypes          = () => useQuery<BodyType[]>        ({ queryKey: ["options", "bodyTypes"],        queryFn: getBodyTypes,        ...STATIC });
export const useColours            = () => useQuery<Colour[]>          ({ queryKey: ["options", "colours"],          queryFn: getColours,          ...STATIC });
export const useDoorOptions        = () => useQuery<DoorOption[]>      ({ queryKey: ["options", "doorOptions"],      queryFn: getDoorOptions,      ...STATIC });
export const useSeatOptions        = () => useQuery<SeatOption[]>      ({ queryKey: ["options", "seatOptions"],      queryFn: getSeatOptions,      ...STATIC });
export const useFuelTypes          = () => useQuery<FuelType[]>        ({ queryKey: ["options", "fuelTypes"],        queryFn: getFuelTypes,        ...STATIC });
export const useAccelerationRanges = () => useQuery<AccelerationRange[]>({ queryKey: ["options", "accelerationRanges"], queryFn: getAccelerationRanges, ...STATIC });
export const useDriveTypes         = () => useQuery<DriveType[]>       ({ queryKey: ["options", "driveTypes"],       queryFn: getDriveTypes,       ...STATIC });
export const useBootSpaces         = () => useQuery<BootSpace[]>       ({ queryKey: ["options", "bootSpaces"],       queryFn: getBootSpaces,       ...STATIC });
export const useSellerTypes        = () => useQuery<SellerType[]>      ({ queryKey: ["options", "sellerTypes"],      queryFn: getSellerTypes,      ...STATIC });
export const useMakes              = () => useQuery<Make[]>            ({ queryKey: ["options", "makes"],            queryFn: getMakes,            ...STATIC });
export const useETAOptions         = () => useQuery<ETAOption[]>       ({ queryKey: ["options", "etaOptions"],       queryFn: getETAOptions,       ...STATIC });
export const useEngineSizes        = () => useQuery<EngineSize[]>       ({ queryKey: ["options", "engineSizes"],      queryFn: getEngineSizes,      ...STATIC });

export const useModels = (make?: string) =>
  useQuery<Model[]>({
    queryKey: ["options", "models", make ?? "all"],
    queryFn: () => getModels(make),
    enabled: make !== undefined ? make.length > 0 : true,
    ...STATIC,
  });

export const useVariants = (model?: string, year?: string) =>
  useQuery<Variant[]>({
    queryKey: ["options", "variants", model ?? "all", year ?? "all"],
    queryFn: () => getVariants(model, year),
    enabled: !!model,
    ...STATIC,
  });



export interface Country {
  name: string
}
export const getCountries = async (): Promise<Country[]> => {
  const url = new URL(`/api/resource/Country`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name"]));
  url.searchParams.append("limit", "0");
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};



export const useCountries = () =>
  useQuery<Country[]>({
    queryKey: ["options", "countries"],
    queryFn: getCountries,
    ...STATIC,
});

// ─── City ──────────────────────────────────────────────────────
// NOTE: assumes the City doctype has a link field named "country".
// If your field is named differently, change "country" below to match.

export interface City {
  name: string
  country?: string
}

export const getCities = async (country?: string): Promise<City[]> => {
  const url = new URL(`/api/resource/City`, BASE_URL);
  url.searchParams.append("fields", JSON.stringify(["name", "country"]));
  url.searchParams.append("limit", "0");
  if (country) {
    url.searchParams.append("filters", JSON.stringify([["country", "=", country]]));
  }
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  });
  if (!res.ok) throw new Error("API Error");
  return (await res.json()).data;
};

export const useCities = (country?: string, enabled = true) =>
  useQuery<City[]>({
    queryKey: ["options", "cities", country ?? "all"],
    queryFn: () => getCities(country),
    enabled,
    ...STATIC,
  });



export interface ContactUsSubmission {
  full_name: string
  country: string
  message: string
  phone: string
  email: string
}

export const createContactUsEntry = async (
  data: ContactUsSubmission
): Promise<{ name: string }> => {
  const url = new URL(`/api/resource/Contact Us`, BASE_URL)

  const res = await fetch(url.toString(), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Frappe-CSRF-Token": getCsrfToken(),
    },
    body: JSON.stringify(data),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => null)
    throw new Error(err?.message || err?._server_messages || "Failed to submit contact form")
  }

  return (await res.json()).data
}