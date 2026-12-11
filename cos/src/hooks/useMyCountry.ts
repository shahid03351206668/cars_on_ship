import { useQuery } from "@tanstack/react-query"
import { authGet } from "@/api/auth"
import { useCountries } from "@/api/frappe-rest-api"
import { useAuthStore } from "@/store/auth"
import { useVisitorCountry } from "@/hooks/useVisitorCountry"

/**
 * The country on the signed-in Buyer / Seller / Auction User's profile (`eligible` is false for a guest and for
 * accounts with no such profile). Shared by the currency and by the country-based ad lists.
 */
export function useProfileCountry() {
  const user = useAuthStore((s) => s.user)
  const roles = user?.roles ?? []
  const eligible = !!user && roles.some((r) => r === "Buyer" || r === "Sales User" || r === "Auction User")
  const role = roles.includes("Sales User") || roles.includes("Auction User") ? "seller" : "buyer"

  const query = useQuery({
    queryKey: ["profile-country", user?.name, role],
    queryFn: () => authGet<{ country?: string | null }>("/api/method/cars_on_ship.api.get_my_profile", { role }),
    enabled: eligible,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return { eligible, ...query }
}

/**
 * Which country this person is in, for showing them the cars that are coming to it (an Ad's To Country).
 *   - signed in with a country on their profile: that country;
 *   - otherwise (a guest, or no country on the profile): where they are browsing from, found by IP address with the
 *     browser's language as the fallback.
 * Only a country our own list has is returned, so what comes back always matches an Ad's To Country exactly.
 * `ready` turns true once the answer is known, so a list can wait for it instead of flashing every country first.
 * Pass `enabled: false` where the country is not wanted: nothing is fetched and `ready` is true at once.
 */
export function useMyCountry(enabled = true): { country: string | null; ready: boolean } {
  const profile = useProfileCountry()
  const profileCountry = enabled && profile.eligible ? profile.data?.country || null : null
  const needVisitor = enabled && (!profile.eligible || (!profile.isPending && !profileCountry))
  const visitor = useVisitorCountry(needVisitor)
  const countries = useCountries()

  if (!enabled) return { country: null, ready: true }

  const wanted = profileCountry ?? (needVisitor ? visitor.data ?? null : null)
  const known = countries.data?.find((c) => c.name.toLowerCase() === (wanted ?? "").toLowerCase())?.name ?? null

  const waiting = countries.isPending || (profile.eligible && profile.isPending) || (needVisitor && visitor.isPending)
  return { country: known, ready: !waiting }
}
