import { useQuery } from "@tanstack/react-query"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import { ArrowRight } from "lucide-react"
import { useNavigate } from "react-router-dom"

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

// Hero background image, uploaded to ERPNext's file manager.
const HERO_BG_URL = `${BASE_URL}/files/${encodeURIComponent("Updates.png")}`

// Latest News images, left to right.
const NEWS_IMAGE_URLS = [
  `${BASE_URL}/files/${encodeURIComponent("Updates img1.png")}`,
  `${BASE_URL}/files/${encodeURIComponent("Updates img2.png")}`,
  `${BASE_URL}/files/${encodeURIComponent("Updates img3.png")}`,
]

// Latest Events images, reading order (top-left, top-right, bottom-left, bottom-right).
const EVENT_IMAGE_URLS = [
  `${BASE_URL}/files/${encodeURIComponent("Updates img4.png")}`,
  `${BASE_URL}/files/${encodeURIComponent("Updates img5.png")}`,
  `${BASE_URL}/files/${encodeURIComponent("Updates img6.png")}`,
  `${BASE_URL}/files/${encodeURIComponent("Updates img7.png")}`,
]

// Faded car background image used in the closing CTA section.
const CTA_BG_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent(
  "Ready To Find Your Next Japanese Vehicle.png"
)}`

const DOCTYPE = "Updates Page"
const HERO_FIELDNAMES = ["heading", "sub_heading"] as const

// ─────────────────────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────────────────────
//
// "Updates Page" is a Single doctype, so the REST document endpoint is
// /api/resource/{Doctype}/{Doctype} — the document name equals the doctype
// name for Singles. This endpoint is whitelisted by default, unlike
// frappe.client.get_value which requires extra whitelisting.

async function fetchHeroContent(): Promise<Record<string, string>> {
  const url = new URL(
    `/api/resource/${encodeURIComponent(DOCTYPE)}/${encodeURIComponent(DOCTYPE)}`,
    BASE_URL
  )
  url.searchParams.append("fields", JSON.stringify(HERO_FIELDNAMES))

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) {
    throw new Error("Failed to load hero content")
  }

  const json = await res.json()
  return json?.data ?? {}
}

function useHeroContent() {
  return useQuery({
    queryKey: ["updates-hero"],
    queryFn: fetchHeroContent,
    staleTime: 1000 * 60 * 5,
  })
}

// ─────────────────────────────────────────────────────────────
// Hero
// ─────────────────────────────────────────────────────────────

function UpdatesHero() {
  const { data: hero } = useHeroContent()

  const heading = hero?.heading || ""
  const subHeading = hero?.sub_heading || ""

  return (
    // Height now scales with the viewport instead of a single fixed 430px.
    <section className="relative w-full overflow-hidden bg-[#212123] h-[280px] sm:h-[340px] md:h-[400px] lg:h-[430px] xl:h-[460px] 2xl:h-[575px]">
      <div
        className="absolute inset-0 bg-center bg-cover"
        style={{ backgroundImage: `url(${HERO_BG_URL})` }}
      />
      <div className="absolute inset-0 bg-black/25" />

      <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 text-center">
        {/* Font size now grows consistently with viewport width instead
            of shrinking (48px → 36px) then growing again. */}
        <div
          role="heading"
          aria-level={1}
          className="text-white leading-tight text-3xl sm:text-4xl md:text-5xl lg:text-6xl [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: heading }}
        />
        <div
          className="mt-3 max-w-xl text-sm text-gray-200 sm:text-base md:text-lg [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: subHeading }}
        />
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Latest News
// ─────────────────────────────────────────────────────────────

type NewsItem = {
  image: string
  title: string
  date: string
  description: string
}

const NEWS_ITEMS: NewsItem[] = [
  {
    image: NEWS_IMAGE_URLS[0],
    title: "New Shipment of Japanese Vehicles Now Available",
    date: "02 July 2026 • 10:30 AM",
    description:
      "A fresh shipment of quality Japanese vehicles has been added to our marketplace. Browse newly arrived listings with verified auction reports and connect directly with trusted importers.",
  },
  {
    image: NEWS_IMAGE_URLS[1],
    title: "Enhanced Auction Report Viewer Launched",
    date: "24 June 2026 • 03:15 PM",
    description:
      "We've introduced an improved auction report viewer, making it easier for buyers to understand vehicle grades, inspection notes, mileage, and condition before making a purchase.",
  },
  {
    image: NEWS_IMAGE_URLS[2],
    title: "More Importers Join Cars on Ship Marketplace",
    date: "15 June 2026 • 11:00 AM",
    description:
      "Our network continues to grow as new verified importers join Cars on Ship, bringing buyers an even wider selection of vehicles arriving directly from Japan.",
  },
]

function NewsCard({ image, title, date, description }: NewsItem) {
  return (
    <div>
      <div className="overflow-hidden rounded-2xl">
        <img
          src={image}
          alt={title}
          className="h-[220px] w-full object-cover sm:h-[240px] lg:h-[260px]"
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              "https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=900&q=80"
          }}
        />
      </div>

      <h3 className="mt-5 text-lg font-bold leading-snug text-[#212123] sm:text-xl">
        {title}
      </h3>
      <p className="mt-2 text-sm font-medium text-[#FC7844]">{date}</p>
      <p className="mt-3 text-sm leading-relaxed text-gray-600">
        {description}
      </p>
    </div>
  )
}

function LatestNewsSection() {
  return (
    <section className="bg-white px-4 pt-14 sm:pt-16 md:pt-20">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <h2 className="text-3xl sm:text-4xl font-bold text-[#212123]">
          Latest News
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 sm:mt-12 lg:grid-cols-3">
          {NEWS_ITEMS.map((item) => (
            <NewsCard key={item.title} {...item} />
          ))}
        </div>

        <div className="mt-12 flex justify-center">
          <button
            type="button"
            className="inline-flex items-center gap-3 rounded-xl bg-[#FC7844] p-1.5 pr-5"
          >
            <span className="rounded-lg bg-[#212123] px-5 py-2.5 text-sm font-medium text-white sm:text-base">
              View All
            </span>
            <ArrowRight className="h-5 w-5 text-[#212123]" strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Latest Events
// ─────────────────────────────────────────────────────────────

type EventItem = {
  image: string
  title: string
  date: string
  description: string
}

const EVENT_ITEMS: EventItem[] = [
  {
    image: EVENT_IMAGE_URLS[0],
    title: "Japanese Vehicle Showcase 2026",
    date: "20 August 2026 • 10:00 AM – 5:00 PM",
    description:
      "Meet trusted importers, explore the latest Japanese arrivals, inspect vehicles in person, and learn more about the Japanese vehicle import process.",
  },
  {
    image: EVENT_IMAGE_URLS[1],
    title: "Live Auction Report Workshop",
    date: "05 September 2026 • 2:00 PM – 3:30 PM",
    description:
      "Join our online workshop to learn how to interpret Japanese auction sheets, understand grading systems, and avoid common buying mistakes.",
  },
  {
    image: EVENT_IMAGE_URLS[2],
    title: "Cars on Ship Buyer & Importer Networking Event",
    date: "18 September 2026 • 6:00 PM – 9:00 PM",
    description:
      "Connect with experienced importers, ask questions about importing vehicles from Japan, discover new inventory, and build valuable industry connections.",
  },
  {
    image: EVENT_IMAGE_URLS[3],
    title: "Japanese Vehicle Showcase 2026",
    date: "20 August 2026 • 10:00 AM – 5:00 PM",
    description:
      "Meet trusted importers, explore the latest Japanese arrivals, inspect vehicles in person, and learn more about the Japanese vehicle import process.",
  },
]

function EventCard({ image, title, date, description }: EventItem) {
  return (
    // Was a fixed flex-row with a hardcoded 220x220 image at every
    // breakpoint. On a 375px phone, subtracting the 220px image and the
    // gap left only ~100px for the title/date/description — long titles
    // wrapped into a dozen cramped lines. It didn't recover until well
    // past the md (768px) breakpoint either.
    //
    // Fix: stack image-above-text on mobile (full-width image), and only
    // switch to the side-by-side layout once there's room for a
    // fixed-width image next to readable text — starting smaller (180px)
    // at sm, growing to the original 220px at md and up.
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
      <div className="w-full flex-shrink-0 overflow-hidden rounded-2xl sm:w-[180px] md:w-[220px]">
        <img
          src={image}
          alt={title}
          className="h-48 w-full object-cover sm:h-[180px] sm:w-[180px] md:h-[220px] md:w-[220px]"
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              "https://images.unsplash.com/photo-1493238792000-8113da705763?w=900&q=80"
          }}
        />
      </div>

      <div>
        <h3 className="text-lg font-bold leading-snug text-[#212123]">
          {title}
        </h3>
        <p className="mt-1 text-sm font-medium text-[#FC7844]">{date}</p>
        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          {description}
        </p>
      </div>
    </div>
  )
}

function LatestEventsSection() {
  return (
    <section className="bg-white px-4 py-14 sm:py-16 md:py-20">
      <div className="mx-auto max-w-none lg:w-[76%] border-t border-gray-200 pt-14 sm:pt-16 md:pt-20">
        <h2 className="text-3xl sm:text-4xl font-bold text-[#212123]">
          Latest Events
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-x-12 gap-y-10 sm:mt-12 md:grid-cols-2 lg:gap-x-16">
          {EVENT_ITEMS.map((item, index) => (
            <EventCard key={`${item.title}-${index}`} {...item} />
          ))}
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Statistics" section (copied from AboutUs / HowToBuy)
// ─────────────────────────────────────────────────────────────

type Stat = {
  value: string
  label: string
}

const STATS: Stat[] = [
  { value: "10,049", label: "Vehicles Listed" },
  { value: "799", label: "Trusted Importers" },
  { value: "350", label: "Happy Buyers" },
  { value: "2", label: "Countries Served" },
]

function StatisticsSection() {
  return (
    <section className="bg-[#212123] px-4 py-14 sm:py-16 md:py-20">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <h2 className="text-3xl sm:text-4xl font-bold text-white">
          Statistics
        </h2>

        <div className="mt-10 flex flex-col divide-y divide-white/15 sm:mt-14 sm:flex-row sm:divide-x sm:divide-y-0">
          {STATS.map((stat) => (
            <div
              key={stat.label}
              className="flex flex-1 flex-col items-center gap-3 py-8 text-center sm:py-0"
            >
              <span className="text-5xl sm:text-6xl font-medium text-white">
                {stat.value}
              </span>
              <span className="text-base sm:text-lg text-gray-300">
                {stat.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Closing CTA section (copied from AboutUs / HowToBuy)
// ─────────────────────────────────────────────────────────────

function CTASection() {
  const navigate = useNavigate()
  return (
    <section className="relative overflow-hidden bg-white px-4 py-16 sm:py-20 md:py-24 lg:py-28">
      <img
        src={CTA_BG_IMAGE_URL}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 block h-full w-auto max-w-[55%] object-contain object-right opacity-40 sm:max-w-[65%] sm:opacity-60 md:max-w-[75%] md:opacity-100 lg:max-w-[65%] xl:max-w-[60%]"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = "none"
        }}
      />

      <div className="relative z-10 mx-auto max-w-3xl text-center">
        <h2 className="text-xl font-bold leading-snug text-gray-900 sm:text-2xl md:text-3xl lg:text-4xl">
          Ready to find your next{" "}
          <span className="text-[#FC7844]">Japanese vehicle?</span>
        </h2>

        <p className="mx-auto mt-4 max-w-md text-sm text-[#212123] sm:mt-5 sm:max-w-xl sm:text-base">
          Browse hundreds of verified listings, compare auction reports, and
          connect directly with trusted importers today.
        </p>

        <div className="mt-6 flex justify-center sm:mt-8">
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-xl bg-[#FC7844] p-1.5 pr-4 sm:gap-3 sm:pr-5"
            onClick={() => navigate("/cars")}
          >
            <span className="rounded-lg bg-[#212123] px-4 py-2 text-xs font-medium text-white sm:px-5 sm:py-2.5 sm:text-base">
              Search Car
            </span>
            <ArrowRight className="h-4 w-4 text-[#212123] sm:h-5 sm:w-5" strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────

export default function Updates() {
  return (
    <main className="min-h-screen bg-white">
      <UpdatesHero />
      <LatestNewsSection />
      <LatestEventsSection />
      <StatisticsSection />
      <CTASection />
    </main>
  )
}