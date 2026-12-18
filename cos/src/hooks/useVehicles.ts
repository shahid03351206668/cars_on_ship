import { useQuery, useQueries, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { fetchAPIAuthPost } from "../api/vehicles";
import { useCurrencyStore } from "../store/currency";
import { useMyCountry } from "./useMyCountry";

// ─── External API Imports ──────────────────────────────────────
import {
  getYears,
  getVehicleStatuses,
  getGearboxes,
  getBodyTypes,
  getColours,
  getDoorOptions,
  getSeatOptions,
  getFuelTypes,
  getAccelerationRanges,
  getDriveTypes,
  getBootSpaces,
  getSellerTypes,
  getPorts,
  getFeatures,
  getEnginePower,
  getMakes,
  getModels,
  getVariants,
  getVariantFeatures,
  getModelFeatures,
  getETAOptions,
  getEngineSizes,
  getCountries,
  getCities,
  createContactUsEntry,
  type ETAOption,
  type EngineSize,
  type Country,
  type City,
  type ContactUsSubmission
} from "../api/frappe-rest-api";

// ─── Local Vehicle API Imports ────────────────────────────────
import {
  getAds,
  getAdDetail,
  getUserwiseAd,
  getAllPorts,
  getMyProfile,
  type MyProfile,
  type Year,
  type VehicleStatus,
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
  type Port,
  type Feature,
  type EnginePower,
  type Ad,
  type AdDetail,
  type Make,
  type Model,
  type Variant,
  type PortOption,
} from "@/api/vehicles";

import type { AdvancedFilters } from "@/components/AdvancedSearchPanel";

export interface FaqItem {
  name: string
  question: string
  answer: string
}

// ─── CACHE TIME CONSTANTS ─────────────────────────────────────
const CACHE_TIMES = {
  REFERENCE_DATA: 1000 * 60 * 60, // 1 hour
  AD_LISTINGS: 1000 * 60 * 5,     // 5 minutes
  USER_SPECIFIC: 1000 * 60 * 5,   // 5 minutes
} as const;

// ─── REFERENCE DATA HOOKS ─────────────────────────────────────

export const useMakes = (): UseQueryResult<Make[], Error> =>
  useQuery({ queryKey: ["makes"], queryFn: getMakes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useModels = (make?: string): UseQueryResult<Model[], Error> =>
  useQuery({ queryKey: ["models", make], queryFn: () => getModels(make), enabled: !!make, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useVariants = (model?: string, year?: string): UseQueryResult<Variant[], Error> =>
  useQuery({
    queryKey: ["variants", model, year],
    queryFn: () => getVariants(model, year),
    enabled: !!model,
    staleTime: CACHE_TIMES.REFERENCE_DATA,
    gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
  });

// Fetches the `features` child table for each Variant in `variantNames`
// (in parallel) and returns the deduped union of all their feature
// values — used by Addcar.tsx for both cases: a single name when one
// specific Variant is selected, or every Variant matching the chosen
// Year+Model when none is. A child table only comes back on a
// single-document GET (see getVariantFeatures), so this is N requests
// rather than one list fetch — acceptable here since a given Model+Year
// realistically only ever has a handful of Variants.
export function useVariantsFeatures(variantNames: string[]): { data: string[]; isLoading: boolean } {
  const queries = useQueries({
    queries: variantNames.map((name) => ({
      queryKey: ["variant-features", name],
      queryFn: () => getVariantFeatures(name),
      staleTime: CACHE_TIMES.REFERENCE_DATA,
      gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
    })),
  });

  const isLoading = queries.some((q) => q.isLoading);
  const data = Array.from(new Set(queries.flatMap((q) => q.data ?? [])));
  return { data, isLoading };
}

// The features of one Model (its `features` child table), for Add Car's Features list.
// Nothing is fetched until a model is chosen.
export function useModelFeatures(modelName: string): { data: string[]; isLoading: boolean } {
  const query = useQuery({
    queryKey: ["model-features", modelName],
    queryFn: () => getModelFeatures(modelName),
    enabled: !!modelName,
    staleTime: CACHE_TIMES.REFERENCE_DATA,
    gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
  });
  return { data: query.data ?? [], isLoading: query.isLoading };
}

export const useYears = (): UseQueryResult<Year[], Error> =>
  useQuery({ queryKey: ["years"], queryFn: getYears, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const usePorts = (country?: string): UseQueryResult<Port[], Error> =>
  useQuery({
    queryKey: ["ports", country ?? "none"],
    queryFn: () => getPorts(country),
    enabled: !!country,
    staleTime: CACHE_TIMES.REFERENCE_DATA,
    gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
  });

export const useFeatures = (): UseQueryResult<Feature[], Error> =>
  useQuery({ queryKey: ["features"], queryFn: getFeatures, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useVehicleStatuses = (): UseQueryResult<VehicleStatus[], Error> =>
  useQuery({ queryKey: ["vehicle-statuses"], queryFn: getVehicleStatuses, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useEnginePower = (): UseQueryResult<EnginePower[], Error> =>
  useQuery({ queryKey: ["engine-power"], queryFn: getEnginePower, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useGearboxes = (): UseQueryResult<Gearbox[], Error> =>
  useQuery({ queryKey: ["gearboxes"], queryFn: getGearboxes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useBodyTypes = (): UseQueryResult<BodyType[], Error> =>
  useQuery({ queryKey: ["body-types"], queryFn: getBodyTypes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useColours = (): UseQueryResult<Colour[], Error> =>
  useQuery({ queryKey: ["colours"], queryFn: getColours, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useDoorOptions = (): UseQueryResult<DoorOption[], Error> =>
  useQuery({ queryKey: ["doors"], queryFn: getDoorOptions, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useSeatOptions = (): UseQueryResult<SeatOption[], Error> =>
  useQuery({ queryKey: ["seats"], queryFn: getSeatOptions, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useFuelTypes = (): UseQueryResult<FuelType[], Error> =>
  useQuery({ queryKey: ["fuel-types"], queryFn: getFuelTypes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useAccelerationRanges = (): UseQueryResult<AccelerationRange[], Error> =>
  useQuery({ queryKey: ["acceleration"], queryFn: getAccelerationRanges, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useDriveTypes = (): UseQueryResult<DriveType[], Error> =>
  useQuery({ queryKey: ["drive-types"], queryFn: getDriveTypes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useBootSpaces = (): UseQueryResult<BootSpace[], Error> =>
  useQuery({ queryKey: ["boot-spaces"], queryFn: getBootSpaces, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useSellerTypes = (): UseQueryResult<SellerType[], Error> =>
  useQuery({ queryKey: ["seller-types"], queryFn: getSellerTypes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useETAOptions = (): UseQueryResult<ETAOption[], Error> =>
  useQuery({ queryKey: ["eta-options"], queryFn: getETAOptions, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useEngineSizes = (): UseQueryResult<EngineSize[], Error> =>
  useQuery({ queryKey: ["engine-sizes"], queryFn: getEngineSizes, staleTime: CACHE_TIMES.REFERENCE_DATA, gcTime: CACHE_TIMES.REFERENCE_DATA * 2 });

export const useCountries = (): UseQueryResult<Country[], Error> =>
  useQuery({
    queryKey: ["countries"],
    queryFn: getCountries,
    staleTime: CACHE_TIMES.REFERENCE_DATA,
    gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
  });

export const useCities = (country?: string): UseQueryResult<City[], Error> =>
  useQuery({
    queryKey: ["cities", country ?? "all"],
    queryFn: () => getCities(country),
    staleTime: CACHE_TIMES.REFERENCE_DATA,
    gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
  });

// ─── AD LISTING HOOKS ─────────────────────────────────────────

/**
 * `forVisitorCountry`: the public site's lists show only the cars coming to the visitor's own country (an Ad's To
 * Country): the profile country when signed in, otherwise where they are browsing from. A To Country picked in the
 * filters wins over it. The list waits until that country is known.
 */
export const useAds = (
  filters?: Partial<AdvancedFilters>,
  options?: { forVisitorCountry?: boolean },
): UseQueryResult<Ad[], Error> => {
  // price filters are typed in the visitor's currency, so a currency change must search again
  const currency = useCurrencyStore((s) => s.currency);
  const forVisitor = !!options?.forVisitorCountry;
  const { country, ready } = useMyCountry(forVisitor);
  const effective = forVisitor && country && !filters?.toCountry ? { ...filters, toCountry: country } : filters;
  const query = useQuery({
    queryKey: ["ads", effective, effective?.priceFrom || effective?.priceTo ? currency : null],
    queryFn: () => getAds(effective),
    enabled: !forVisitor || ready,
    staleTime: CACHE_TIMES.AD_LISTINGS,
    gcTime: CACHE_TIMES.AD_LISTINGS * 2,
  });
  // while the country is still being found the list is "loading", not empty
  return (forVisitor && !ready ? { ...query, isLoading: true } : query) as UseQueryResult<Ad[], Error>;
};

export const useAdDetail = (name: string) =>
  useQuery({ queryKey: ['ad-detail', name], queryFn: () => getAdDetail(name), enabled: !!name, staleTime: CACHE_TIMES.AD_LISTINGS, gcTime: CACHE_TIMES.AD_LISTINGS * 2 });

export const useUserwiseAds = (): UseQueryResult<AdDetail[], Error> =>
  useQuery({ queryKey: ["userwise-ads"], queryFn: getUserwiseAd, staleTime: CACHE_TIMES.USER_SPECIFIC, gcTime: CACHE_TIMES.USER_SPECIFIC * 2 });

// ─── COMBINED FILTER HOOK ─────────────────────────────────────

export interface UseVehicleFiltersResult {
  makes: UseQueryResult<Make[], Error>;
  models: UseQueryResult<Model[], Error>;
  variants: UseQueryResult<Variant[], Error>;
  years: UseQueryResult<Year[], Error>;
  ports: UseQueryResult<Port[], Error>;
  statuses: UseQueryResult<VehicleStatus[], Error>;
  gearboxes: UseQueryResult<Gearbox[], Error>;
  bodyTypes: UseQueryResult<BodyType[], Error>;
  colours: UseQueryResult<Colour[], Error>;
  doors: UseQueryResult<DoorOption[], Error>;
  seats: UseQueryResult<SeatOption[], Error>;
  fuelTypes: UseQueryResult<FuelType[], Error>;
  acceleration: UseQueryResult<AccelerationRange[], Error>;
  driveTypes: UseQueryResult<DriveType[], Error>;
  bootSpaces: UseQueryResult<BootSpace[], Error>;
  sellerTypes: UseQueryResult<SellerType[], Error>;
  features: UseQueryResult<Feature[], Error>;
  enginePower: UseQueryResult<EnginePower[], Error>;
  etaOptions: UseQueryResult<ETAOption[], Error>;
  engineSizes: UseQueryResult<EngineSize[], Error>;
  countries: UseQueryResult<Country[], Error>;
}

export const useVehicleFilters = (make?: string, model?: string, year?: string): UseVehicleFiltersResult => ({
  makes: useMakes(),
  models: useModels(make),
  variants: useVariants(model, year),
  years: useYears(),
  ports: usePorts(),
  statuses: useVehicleStatuses(),
  gearboxes: useGearboxes(),
  bodyTypes: useBodyTypes(),
  colours: useColours(),
  doors: useDoorOptions(),
  seats: useSeatOptions(),
  fuelTypes: useFuelTypes(),
  acceleration: useAccelerationRanges(),
  driveTypes: useDriveTypes(),
  bootSpaces: useBootSpaces(),
  sellerTypes: useSellerTypes(),
  features: useFeatures(),
  enginePower: useEnginePower(),
  etaOptions: useETAOptions(),
  engineSizes: useEngineSizes(),
  countries: useCountries(),
});

// ─── OFFER MUTATIONS & QUERIES ────────────────────────────────

export interface CreateOfferResponse {
  status: string;
  offer_id: string;
  // The Chat Room between the buyer and the ad's seller — created (or
  // reused) server-side in create_offer() BEFORE the Offer itself is
  // inserted, so an Offer never exists without a chat thread the seller
  // can respond in. Used by BuyerCarDetail's onSuccess handler to route
  // the buyer straight into that chat after submitting an offer.
  room_id: string;
  message: string;
  action: 'created' | 'updated';
}

export interface ExistingOfferResponse {
  name: string;
  amount: number;
  /** The currency the buyer typed the offer in. */
  currency?: string;
  /** The binding offer, in the currency of the ad. */
  amount_in_ad_currency?: number;
  ad_currency?: string;
  creation: string;
  status: string;
}

export interface CancelOfferResponse {
  status: string;
  message: string;
}

export const createOffer = (amount: number, adName: string): Promise<CreateOfferResponse> =>
  // The buyer types the offer in the currency they are viewing prices in; the server fixes the rate when it is made.
  fetchAPIAuthPost('cars_on_ship.api.create_offer', { amount: amount.toString(), ad: adName, currency: useCurrencyStore.getState().currency }) as Promise<CreateOfferResponse>;

export const getExistingOffer = (adName: string): Promise<ExistingOfferResponse | null> =>
  fetchAPIAuthPost('cars_on_ship.api.get_existing_offer', { ad: adName }) as Promise<ExistingOfferResponse | null>;

export const cancelOffer = (offerId: string): Promise<CancelOfferResponse> =>
  fetchAPIAuthPost('cars_on_ship.api.cancel_offer', { offer_id: offerId }) as Promise<CancelOfferResponse>;

export const useCreateOfferMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ amount, adName }: { amount: number; adName: string }) => createOffer(amount, adName),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['offersForAd'], exact: false }),
  });
};

export const useCancelOfferMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (offerId: string) => cancelOffer(offerId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['offersForAd'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['myOffers'], exact: false });
    },
  });
};



export const useCreateContactUsMutation = () =>
  useMutation({
    mutationFn: (data: ContactUsSubmission) => createContactUsEntry(data),
  })



import { BASE_URL, getCsrfToken, unwrapMessage } from "@/api/vehicles"
// (only add this import if useVehicles.ts doesn't already have it)

export function useBuyerDistance(adName: string, enabled: boolean) {
  return useQuery({
    queryKey: ["buyer-distance", adName],
    queryFn: async () => {
      // `cache: "no-store"` forces the browser to bypass its own HTTP cache
      // and re-validate with the server on every call. This matters here
      // specifically because a GET request keyed only on a URL that some
      // CDN/reverse-proxy configs treat as "the same resource" regardless
      // of the `?ad=` query string can otherwise serve one ad's cached
      // distance response for a completely different ad — which matches
      // the symptom of an ad with no `to_city` still showing a distance
      // that actually belongs to another ad.
      const res = await fetch(
        new URL(
          `/api/method/cars_on_ship.api.get_buyer_distance?ad=${encodeURIComponent(adName)}`,
          BASE_URL
        ).toString(),
        {
          credentials: "include",
          cache: "no-store",
          headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
        }
      )
      const json = await res.json()
      // get_buyer_distance now returns make_response(success=False, ...)
      // for the "not logged in" case instead of throwing — unwrapMessage
      // detects that envelope and throws an ApiError so react-query puts
      // this query into a proper error state, instead of us silently
      // casting the {success:false,...} envelope as if it were
      // { distance_km, reason, ... }.
      return unwrapMessage<{
        distance_km: number | null
        reason?: string
        buyer_city?: string
        ad_city?: string
      }>(json.message)
    },
    enabled,
    staleTime: 1000 * 60 * 10, // cities don't move, cache 10 min
  })
}








async function fetchFaqs(role: 'Guest' | 'Buyer'): Promise<FaqItem[]> {
  const res = await fetch(
    new URL(`/api/method/cars_on_ship.api.get_faqs?role=${role}`, BASE_URL).toString(),
    { credentials: 'include', headers: { 'X-Frappe-CSRF-Token': getCsrfToken() } }
  )
  const json = await res.json()
  if (!json.message?.success) return []
  return json.message.data ?? []
}



export function useFaqs(role: 'Guest' | 'Buyer') {
  return useQuery({
    queryKey: ['faqs', role],
    queryFn: () => fetchFaqs(role),
    staleTime: 1000 * 60 * 10, // FAQs rarely change, cache for 10 min
  })
}



export const useAllPorts = (): UseQueryResult<PortOption[], Error> =>
  useQuery({
    queryKey: ["all-ports"],
    queryFn: getAllPorts,
    staleTime: CACHE_TIMES.REFERENCE_DATA,
    gcTime: CACHE_TIMES.REFERENCE_DATA * 2,
  });



// ─── Importers (all Saler Profiles) ────────────────────────────

export interface SellerListItem {
  user: string
  full_name: string
  email?: string
  image?: string
  creation?: string
  verified: boolean
  cars_listed: number
}

async function fetchAllSellers(): Promise<SellerListItem[]> {
  const res = await fetch(
    new URL(`/api/method/cars_on_ship.api.get_all_sellers`, BASE_URL).toString(),
    { credentials: 'include', headers: { 'X-Frappe-CSRF-Token': getCsrfToken() } }
  )
  const json = await res.json()
  return json?.message ?? []
}

export function useAllSellers(enabled: boolean = true) {
  return useQuery({
    queryKey: ['all-sellers'],
    queryFn: fetchAllSellers,
    enabled,
    staleTime: 1000 * 60 * 5,
  })
}

// ─── Importer Detail (single seller, full detail + their ads) ──
//
// Both endpoints are login-gated on the backend (not allow_guest), unlike
// fetchAllSellers above — this page shows additional fields (date of
// birth, shipping/billing address) that are only meant to be visible to
// a logged-in buyer, not any guest.

export interface SellerProfileDetail extends SellerListItem {
  phone?: string
  whatsapp?: string
  date_of_birth?: string
  country?: string
  default_port?: string
  shipping_address?: string
  billing_address?: string
  preffered_shipping_route?: string
}

async function fetchSellerProfileDetail(user: string): Promise<SellerProfileDetail> {
  const res = await fetch(
    new URL(
      `/api/method/cars_on_ship.api.get_seller_profile_detail?user=${encodeURIComponent(user)}`,
      BASE_URL
    ).toString(),
    { credentials: 'include', headers: { 'X-Frappe-CSRF-Token': getCsrfToken() } }
  )
  const json = await res.json()
  return json?.message as SellerProfileDetail
}

export function useSellerProfileDetail(user?: string) {
  return useQuery({
    queryKey: ['seller-profile-detail', user],
    queryFn: () => fetchSellerProfileDetail(user as string),
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  })
}

// get_ads_by_seller returns the exact same row shape as get_userwise_ad
// (which already powers useUserwiseAds elsewhere) — reusing the shared
// `Ad` type here (imported from @/api/vehicles at the top of this file)
// keeps these results drop-in compatible with the shared CarCard
// component, instead of needing a bespoke shape + a bespoke card.
async function fetchSellerAds(user: string): Promise<Ad[]> {
  const res = await fetch(
    new URL(
      `/api/method/cars_on_ship.api.get_ads_by_seller?user=${encodeURIComponent(user)}`,
      BASE_URL
    ).toString(),
    { credentials: 'include', headers: { 'X-Frappe-CSRF-Token': getCsrfToken() } }
  )
  const json = await res.json()
  return json?.message ?? []
}

export function useSellerAds(user?: string) {
  return useQuery({
    queryKey: ['seller-ads', user],
    queryFn: () => fetchSellerAds(user as string),
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  })
}




export function useMyProfile(role?: "buyer" | "seller") {
  return useQuery<MyProfile, Error>({
    queryKey: ["my-profile", role ?? "any"],
    queryFn: () => getMyProfile(role),
    staleTime: CACHE_TIMES.USER_SPECIFIC,
    gcTime: CACHE_TIMES.USER_SPECIFIC * 2,
  })
}
 