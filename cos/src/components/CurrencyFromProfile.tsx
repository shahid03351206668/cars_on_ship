import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { authGet } from "@/api/auth"
import { useAuthStore } from "@/store/auth"
import { useCurrencyStore } from "@/store/currency"

// Renders nothing. Once a Buyer, Seller or Auction User is signed in, their profile's country sets the currency
// prices are shown in, unless they already picked one with the header switcher.
export default function CurrencyFromProfile() {
  const user = useAuthStore((s) => s.user)
  const applyCountry = useCurrencyStore((s) => s.applyCountry)

  const roles = user?.roles ?? []
  const eligible = !!user && roles.some((r) => r === "Buyer" || r === "Sales User" || r === "Auction User")
  const role = roles.includes("Sales User") || roles.includes("Auction User") ? "seller" : "buyer"

  const { data } = useQuery({
    queryKey: ["profile-country", user?.name, role],
    queryFn: () => authGet<{ country?: string | null }>("/api/method/cars_on_ship.api.get_my_profile", { role }),
    enabled: eligible,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    applyCountry(data?.country)
  }, [data?.country, applyCountry])

  return null
}
