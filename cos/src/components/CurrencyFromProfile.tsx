import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useProfileCountry } from "@/hooks/useMyCountry"
import { useCurrencyStore } from "@/store/currency"

// Renders nothing. Once a Buyer, Seller or Auction User is signed in, the country on their profile sets the currency
// prices are shown in. With no country on the profile, or when nobody is signed in, the browser's guess is used.
export default function CurrencyFromProfile() {
  const applyCountry = useCurrencyStore((s) => s.applyCountry)
  const queryClient = useQueryClient()
  const { eligible, isFetched, data } = useProfileCountry()

  useEffect(() => {
    if (!eligible) applyCountry(null)
    else if (isFetched) applyCountry(data?.country)
    // a new country means a new currency: fetch the latest rates, and every price on screen redraws at once
    queryClient.invalidateQueries({ queryKey: ["currency-rates"] })
  }, [eligible, isFetched, data?.country, applyCountry, queryClient])

  return null
}
