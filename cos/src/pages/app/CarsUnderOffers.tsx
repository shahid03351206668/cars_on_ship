import { useQuery } from "@tanstack/react-query"
import { useMyCountry } from "@/hooks/useMyCountry"
import ListPagination from "@/components/ui/ListPagination"
import { usePagedItems } from "@/hooks/usePagedItems"
import {
  BASE_URL,
  fetchAPIAuth,
  getAdsByIds,
  getCsrfToken,
  type Ad,
} from "@/api/vehicles"
import UnderOfferCard from "@/components/ui/UnderOfferCard"

// ─────────────────────────────────────────────────────────────
// Data
// ─────────────────────────────────────────────────────────────

// "Cars Under Offer Page" is a Single doctype (heading, sub_heading,
// hero_section_image) — same document endpoint pattern as the other CMS pages.
const DOCTYPE = "Cars Under Offer Page"
const FIELDNAMES = ["heading", "sub_heading", "hero_section_image"] as const
type PageContent = Partial<Record<(typeof FIELDNAMES)[number], string>>

async function fetchContent(): Promise<PageContent> {
  const url = new URL(
    `/api/resource/${encodeURIComponent(DOCTYPE)}/${encodeURIComponent(DOCTYPE)}`,
    BASE_URL
  )
  url.searchParams.append("fields", JSON.stringify(FIELDNAMES))

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })
  if (!res.ok) throw new Error("Failed to load page content")
  return (await res.json())?.data ?? {}
}

interface UnderOffer {
  ad: string
  offers: number
}

// Cars that have live offers (most offers first), then the cars themselves.
async function fetchCarsUnderOffers(toCountry: string | null): Promise<{ ads: Ad[]; counts: Record<string, number> }> {
  const rows = await fetchAPIAuth<UnderOffer[]>("cars_on_ship.api.get_cars_under_offers", toCountry ? { to_country: toCountry } : undefined)
  const counts = Object.fromEntries(rows.map((r) => [r.ad, r.offers]))
  const ads = await getAdsByIds(rows.map((r) => r.ad))
  ads.sort((a, b) => (counts[b.name] ?? 0) - (counts[a.name] ?? 0))
  return { ads, counts }
}

function toAbsoluteUrl(path?: string): string | null {
  if (!path) return null
  return path.startsWith("http") ? path : `${BASE_URL}${path}`
}

// ─────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────

export default function CarsUnderOffers() {
  const { data: content } = useQuery({
    queryKey: ["cars-under-offer-page"],
    queryFn: fetchContent,
    staleTime: 1000 * 60 * 5,
  })
  // only the cars coming to the visitor's own country (see useMyCountry)
  const { country: myCountry, ready: countryReady } = useMyCountry()
  const { data, isLoading: loadingCars, isError } = useQuery({
    queryKey: ["cars-under-offers", myCountry],
    queryFn: () => fetchCarsUnderOffers(myCountry),
    enabled: countryReady,
    staleTime: 1000 * 60,
  })
  const isLoading = loadingCars || !countryReady

  const heroImage = toAbsoluteUrl(content?.hero_section_image)
  const ads = data?.ads ?? []
  const { pageItems, page, totalPages, setPage } = usePagedItems(ads, "all", 12)
  const counts = data?.counts ?? {}

  return (
    <div className="bg-white">
      <section className="relative h-[280px] w-full overflow-hidden bg-[#212123] sm:h-[340px] md:h-[400px] lg:h-[430px] xl:h-[460px] 2xl:h-[575px]">
        {heroImage && (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${heroImage})` }}
          />
        )}
        <div className="absolute inset-0 bg-black/25" />

        <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 text-center">
          <div
            role="heading"
            aria-level={1}
            className="text-3xl leading-tight text-white sm:text-4xl md:text-5xl lg:text-6xl [&_p]:m-0"
            dangerouslySetInnerHTML={{ __html: content?.heading || "" }}
          />
          <div
            className="mt-3 max-w-xl text-sm text-gray-200 sm:text-base md:text-lg [&_p]:m-0"
            dangerouslySetInnerHTML={{ __html: content?.sub_heading || "" }}
          />
        </div>
      </section>

      <section className="mx-auto max-w-none lg:w-[76%] px-4 pb-16 pt-10 sm:px-6">
        <h2 className="text-[28px] font-medium text-[#212123] sm:text-[34px]">Cars under offers</h2>
        {!isLoading && !isError && (
          <p className="mt-3 text-[14px] text-[#212123]">
            {ads.length} {ads.length === 1 ? "car" : "cars"} received offers
          </p>
        )}

        {isLoading && (
          <p className="py-24 text-center text-sm text-gray-400">Loading cars…</p>
        )}
        {isError && (
          <p className="py-24 text-center text-sm text-red-500">
            Couldn't load cars under offers. Please try again.
          </p>
        )}
        {!isLoading && !isError && ads.length === 0 && (
          <p className="py-24 text-center text-[16px] text-[#9898A2]">
            No cars have received offers yet.
          </p>
        )}

        {ads.length > 0 && (
          <div className="mt-10 grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pageItems.map((car) => (
              <UnderOfferCard key={car.name} car={car} offers={counts[car.name] ?? 0} />
            ))}
          </div>
        )}

        <ListPagination currentPage={page} totalPages={totalPages} onChange={setPage} />
      </section>
    </div>
  )
}
