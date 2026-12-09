import { useQuery } from "@tanstack/react-query"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import { CheckCircle2, ArrowRight } from "lucide-react"
import { useNavigate } from "react-router-dom"

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

// Hero background image, uploaded to ERPNext's file manager.
const HERO_BG_URL = `${BASE_URL}/files/${encodeURIComponent("HowToBuy.png")}`

// Image shown next to the Step 1 content.
const STEP1_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent("HowToBuy img1.png")}`

// Faded CTar background image used in the closing CTA section.
const CTA_BG_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent(
  "Ready To Find Your Next Japanese Vehicle.png"
)}`

const DOCTYPE = "How To Buy Page"
const HERO_FIELDNAMES = ["heading", "sub_heading"] as const

// ─────────────────────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────────────────────
//
// "How To Buy Page" is a Single doctype, so the REST document endpoint is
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
    queryKey: ["how-to-buy-hero"],
    queryFn: fetchHeroContent,
    staleTime: 1000 * 60 * 5,
  })
}

// ─────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────

function HowToBuyHero() {
  const { data: hero } = useHeroContent()

  const heading = hero?.heading || ""
  const subHeading =
    hero?.sub_heading ||
    ""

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
// Intro + Step 1
// ─────────────────────────────────────────────────────────────

function IntroAndStep1Section() {
  return (
    <section className="bg-white px-4 pt-14 sm:pt-16 md:pt-20">
      <div className="mx-auto grid max-w-none lg:w-[76%] grid-cols-1 items-start gap-10 md:grid-cols-2 md:gap-12 lg:gap-16">
        {/* ── Left: intro + Step 1 text ── */}
        <div className="order-1">
          <p className="text-[15px] leading-relaxed text-[#212123]">
            Buying your next Japanese vehicle through Cars on Ship is simple,
            transparent, and hassle-free. Whether the vehicle is already
            landed or still on its journey from Japan, our platform gives you
            all the information you need to make a confident purchase.
          </p>

          <div className="mt-10">
            {/* Aligned to the same scale as the Step 2-5 headings below
                (StepBlock) so Step 1 doesn't read visibly smaller. */}
            <h2 className="text-3xl sm:text-4xl text-[#212123]">
              Step 1:
            </h2>
            <h3 className="mt-1 text-xl sm:text-2xl text-black">
              Browse Available Vehicles
            </h3>
            <p className="mt-4 text-[15px] leading-relaxed text-[#212123]">
              Explore our growing collection of imported Japanese vehicles.
              Filter listings by make, model, year, price, mileage,
              transmission, fuel type, and availability to find the perfect
              car for your needs.
            </p>
          </div>
        </div>

        {/* ── Right: image ──
            Was 280 → 340 → 300 → 320px — it actually got shorter right at
            the md (768px) breakpoint before growing again. Now a smooth,
            steadily increasing curve at every breakpoint. */}
        <div className="order-2">
          <div className="overflow-hidden rounded-2xl shadow-xl">
            <img
              src={STEP1_IMAGE_URL}
              alt="Imported vehicle showcased on display"
              className="h-[240px] w-full object-cover sm:h-[300px] md:h-[320px] lg:h-[360px] xl:h-[400px]"
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  "https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=900&q=80"
              }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Steps 2 – 5
// ─────────────────────────────────────────────────────────────

type StepBlockData = {
  step: string
  title: string
  intro?: string
  itemsHeader?: string
  items?: string[]
  outro?: string
}

const STEP_BLOCKS: StepBlockData[] = [
  {
    step: "Step 2:",
    title: "Review Vehicle Details",
    intro:
      "Each listing includes comprehensive information to help you make an informed decision, including:",
    items: [
      "High-quality photos",
      "Vehicle specifications",
      "Current status (On Ship or Landed)",
      "Original Japanese Auction Report",
      "Auction Grade",
      "Mileage",
      "Importer information",
    ],
    outro:
      "Complete transparency means you know exactly what you're buying before contacting the seller.",
  },
  {
    step: "Step 3:",
    title: "Check the Auction Report",
    intro:
      "Every eligible listing includes the original Japanese auction report, providing valuable insights into the vehicle's history and condition.",
    itemsHeader: "You'll be able to review:",
    items: [
      "Overall auction grade",
      "Interior and exterior condition",
      "Verified mileage",
      "Inspector's remarks",
      "Previous repairs or damage (if any)",
    ],
    outro:
      "This gives you confidence and peace of mind before making your purchase.",
  },
  {
    step: "Step 4:",
    title: "Contact the Importer",
    intro:
      "Found a vehicle you like? Connect directly with the importer through:",
    items: ["Built-in live chat", "Contact information on the listing"],
    outro:
      "Ask questions, request additional photos, negotiate the price, or arrange a viewing —without any middlemen.",
  },
  {
    step: "Step 5:",
    title: "Finalize Your Purchase",
    intro:
      "Once you're satisfied, complete the purchase directly with the importer. Cars on Ship makes it easy to connect buyers and sellers while keeping the entire process transparent and efficient",
  },
]

function StepBlock({
  step,
  title,
  intro,
  itemsHeader,
  items,
  outro,
}: StepBlockData) {
  return (
    <div>
      <h2 className="text-3xl sm:text-4xl  text-[#212123]">{step}</h2>
      <h3 className="mt-1 text-xl sm:text-2xl text-[#212123]">
        {title}
      </h3>

      {intro && (
        <p className="mt-4 text-[15px] leading-relaxed text-[#212123]">
          {intro}
        </p>
      )}

      {itemsHeader && (
        <h4 className="mt-6 text-lg text-black">
          {itemsHeader}
        </h4>
      )}

      {items && items.length > 0 && (
        <ul className="mt-6 space-y-3">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#FC7844]"
                strokeWidth={2}
              />
              <span className="text-[15px] text-[#212123]">{item}</span>
            </li>
          ))}
        </ul>
      )}

      {outro && (
        <p className="mt-6 text-[15px] leading-relaxed text-[#212123]">
          {outro}
        </p>
      )}
    </div>
  )
}

function StepsGridSection() {
  return (
    <section className="bg-white px-4 py-14 sm:py-16 md:py-20">
      <div className="mx-auto grid max-w-none lg:w-[76%] grid-cols-1 gap-x-12 gap-y-12 md:grid-cols-2 lg:gap-x-16">
        {STEP_BLOCKS.map((block, index) => (
          <div
            key={block.step}
            className={
              index >= 2
                ? "border-t border-gray-200 pt-12 sm:pt-14"
                : undefined
            }
          >
            <StepBlock {...block} />
          </div>
        ))}
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Statistics" section (copied from AboutUs)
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
// Closing CTA section (copied from AboutUs)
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

export default function HowToBuy() {
  return (
    <main className="min-h-screen bg-white">
      <HowToBuyHero />
      <IntroAndStep1Section />
      <StepsGridSection />
      <StatisticsSection />
      <CTASection />
    </main>
  )
}