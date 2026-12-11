import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { authGet } from "@/api/auth"
import { useAuthStore } from "@/store/auth"
import { useCurrencyStore } from "@/store/currency"

// Renders nothing. Once a Buyer, Seller or Auction User is signed in, the country on their profile sets the currency
// prices are shown in. With no country on the profile, or when nobody is signed in, the browser's guess is used.
export default function CurrencyFromProfile() {
  const user = useAuthStore((s) => s.user)
  const applyCountry = useCurrencyStore((s) => s.applyCountry)
  const queryClient = useQueryClient()

  const roles = user?.roles ?? []
  const eligible = !!user && roles.some((r) => r === "Buyer" || r === "Sales User" || r === "Auction User")
  const role = roles.includes("Sales User") || roles.includes("Auction User") ? "seller" : "buyer"

  const { data, isFetched } = useQuery({
    queryKey: ["profile-country", user?.name, role],
    queryFn: () => authGet<{ country?: string | null }>("/api/method/cars_on_ship.api.get_my_profile", { role }),
    enabled: eligible,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    if (!eligible) applyCountry(null)
    else if (isFetched) applyCountry(data?.country)
    // a new country means a new currency: fetch the latest rates, and every price on screen redraws at once
    queryClient.invalidateQueries({ queryKey: ["currency-rates"] })
  }, [eligible, isFetched, data?.country, applyCountry, queryClient])

  return null
}
