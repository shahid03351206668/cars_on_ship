import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import {
  BadgeCheck,
  Ship,
  Users,
  CircleDollarSign,
  Receipt,
  MessageCircle,
  ArrowRight,
} from "lucide-react"

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

// Hero background image, uploaded to ERPNext's file manager.
// Encoded because the filename contains a space.
const HERO_BG_URL = `${BASE_URL}/files/${encodeURIComponent("About Us.png")}`

// Static image shown next to the dynamic content on the right.
// Swap this for a doctype-driven image field whenever one is added.
const CONTENT_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent("AboutUs img1.png")}`

// "Why Choose Cars on Ship" image.
const WHY_CHOOSE_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent("AboutUs img2.png")}`

// Faded car background image used in the closing CTA section.
const CTA_BG_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent(
  "Ready To Find Your Next Japanese Vehicle.png"
)}`

const DOCTYPE = "About Us Page"
const FIELDNAME = "content_1"
const CARD_FIELDNAMES = ["card_1", "card_2", "card_3", "card_4"] as const
const HERO_FIELDNAMES = ["heading", "sub_heading"] as const

// ─────────────────────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────────────────────
//
// "About Us Page" is a Single doctype, so the REST document endpoint is
// /api/resource/{Doctype}/{Doctype} — the document name equals the doctype
// name for Singles. This endpoint is whitelisted by default, unlike
// frappe.client.get_value which requires extra whitelisting.

async function fetchDocFields(
  fieldnames: readonly string[]
): Promise<Record<string, string>> {
  const url = new URL(
    `/api/resource/${encodeURIComponent(DOCTYPE)}/${encodeURIComponent(DOCTYPE)}`,
    BASE_URL
  )
  url.searchParams.append("fields", JSON.stringify(fieldnames))

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) {
    throw new Error("Failed to load content")
  }

  const json = await res.json()
  return json?.data ?? {}
}

async function fetchAboutUsContent(): Promise<string> {
  const data = await fetchDocFields([FIELDNAME])
  return data?.[FIELDNAME] ?? ""
}

function useAboutUsContent() {
  return useQuery({
    queryKey: ["about-us-content"],
    queryFn: fetchAboutUsContent,
    staleTime: 1000 * 60 * 5,
  })
}

function useHowItWorksCards() {
  return useQuery({
    queryKey: ["how-it-works-cards"],
    queryFn: () => fetchDocFields(CARD_FIELDNAMES),
    staleTime: 1000 * 60 * 5,
  })
}

function useHeroContent() {
  return useQuery({
    queryKey: ["about-us-hero"],
    queryFn: () => fetchDocFields(HERO_FIELDNAMES),
    staleTime: 1000 * 60 * 5,
  })
}

// ─────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────

function AboutHero() {
  const { data: hero } = useHeroContent()

  const heading = hero?.heading || ""
  const subHeading =
    hero?.sub_heading ||
    ""

  return (
    // Height now scales with the breakpoint instead of a single fixed
    // 430px — shorter on phones (less wasted space above the fold),
    // taller on desktop.
    <section className="relative w-full overflow-hidden bg-[#212123] h-[280px] sm:h-[340px] md:h-[400px] lg:h-[430px] xl:h-[460px] 2xl:h-[575px]">
      <div
        className="absolute inset-0 bg-center bg-cover"
        style={{ backgroundImage: `url(${HERO_BG_URL})` }}
      />
      <div className="absolute inset-0 bg-black/25" />

      <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 text-center">
        {/* Font size now scales up consistently with viewport width
            instead of shrinking then growing again. */}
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

function ContentSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-3 w-full rounded bg-gray-200" />
          <div className="h-3 w-11/12 rounded bg-gray-200" />
          <div className="h-3 w-3/4 rounded bg-gray-200" />
        </div>
      ))}
    </div>
  )
}

function ContentError() {
  return (
    <p className="text-sm text-red-500">
      We couldn't load this content right now. Please refresh the page to try again.
    </p>
  )
}

function AboutContentSection() {
  const { data: content, isLoading, isError } = useAboutUsContent()

  return (
    <section className="bg-white px-4 pt-14 sm:pt-16 md:pt-20">
      <div className="mx-auto grid max-w-none lg:w-[76%] grid-cols-1 items-start gap-10 md:grid-cols-2 md:gap-12 lg:gap-16">
        {/* ── Left: dynamic content ── */}
        <div className="order-1">
          {isLoading && <ContentSkeleton />}
          {isError && <ContentError />}
          {!isLoading && !isError && (
            <div
              className="text-[15px] leading-relaxed text-gray-700 sm:text-[16px] [&>p]:mb-5 [&>p:last-child]:mb-0"
              dangerouslySetInnerHTML={{ __html: content || "" }}
            />
          )}
        </div>

        {/* ── Right: image ──
            Smoother height progression across breakpoints — the old
            340px → 540px jump right at md (768px) is gone. */}
        <div className="order-2 md:order-2">
          <div className="overflow-hidden rounded-2xl shadow-xl">
            <img
              src={CONTENT_IMAGE_URL}
              alt="Imported vehicles parked and ready for their new owners"
              className="h-[220px] w-full object-cover sm:h-[300px] md:h-[380px] lg:h-[480px] xl:h-[570px]"
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  "https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=900&q=80"
              }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "How Cars on Ship Works" section
// ─────────────────────────────────────────────────────────────

type Step = {
  number: string
  text: string
}

const STEP_NUMBERS = ["1", "2", "3", "4"] as const

function StepCard({ number, text }: Step) {
  return (
    <div className="rounded-2xl border border-gray-200 p-6 sm:p-7 lg:p-8">
      <div className="text-5xl sm:text-6xl md:text-7xl lg:text-[96px] leading-none  text-gray-900">
        {number}
      </div>
      <br></br>
      <div
        className="mt-6 text-lg sm:text-xl md:text-2xl lg:text-[28px] leading-snug text-gray-700 [&>p]:m-0"
        dangerouslySetInnerHTML={{ __html: text }}
      />
    </div>
  )
}

function StepCardSkeleton({ number }: { number: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 p-6 sm:p-7 lg:p-8">
      <div className="text-5xl sm:text-6xl md:text-7xl lg:text-[96px] leading-none text-gray-900">
        {number}
      </div>
      <div className="mt-8 animate-pulse space-y-3">
        <div className="h-4 w-full rounded bg-gray-200" />
        <div className="h-4 w-3/4 rounded bg-gray-200" />
      </div>
    </div>
  )
}

function HowItWorksSection() {
  const { data: cards, isLoading, isError } = useHowItWorksCards()

  return (
    <section className="bg-white px-4 pt-14 sm:pt-16 md:pt-20">
      <div className="mx-auto max-w-none lg:w-[76%] border-t border-gray-200 pt-14 sm:pt-16 md:pt-20">
        <h2 className="text-3xl sm:text-4xl md:text-[42px] lg:text-[50px] font-bold text-gray-900">
          How Cars on Ship Works
        </h2>

        {isError && (
          <p className="mt-6 text-sm text-red-500">
            We couldn't load this content right now. Please refresh the page
            to try again.
          </p>
        )}

        {/* Spacing above the grid now grows with the viewport instead of
            shrinking from 80px (mobile) down to 40px (sm) and staying
            there through tablet and desktop. */}
        <div className="mt-8 grid grid-cols-1 gap-5 sm:mt-10 sm:grid-cols-2 sm:gap-6 md:mt-12 lg:mt-14 lg:grid-cols-4">
          {isLoading &&
            STEP_NUMBERS.map((number) => (
              <StepCardSkeleton key={number} number={number} />
            ))}

          {!isLoading &&
            !isError &&
            STEP_NUMBERS.map((number) => (
              <StepCard
                key={number}
                number={number}
                text={cards?.[`card_${number}`] ?? ""}
              />
            ))}
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Why Choose Cars on Ship" section
// ─────────────────────────────────────────────────────────────

type Feature = {
  icon: React.ElementType
  text: string
}

const FEATURES: Feature[] = [
  { icon: BadgeCheck, text: "Verified Japanese Auction Reports" },
  { icon: Ship, text: "Cars on Sea & Landed Stock" },
  { icon: Users, text: "Direct Buyer & Seller Communication" },
  { icon: CircleDollarSign, text: "No Hidden Information" },
  { icon: Receipt, text: "Trusted Importers" },
  { icon: MessageCircle, text: "Secure Messaging Platform" },
]

function WhyChooseUsSection() {
  return (
    <section className="bg-white px-4 pt-14 sm:pt-16 md:pt-20">
      <div className="mx-auto max-w-none lg:w-[76%] border-t border-gray-200 pt-14 sm:pt-16 md:pt-20">
        <h2 className="text-3xl sm:text-4xl md:text-[42px] lg:text-[50px] font-bold text-gray-900">
          Why Choose Cars on Ship
        </h2>

        {/* Spacing fixed the same way as HowItWorksSection above. */}
        <div className="mt-8 grid grid-cols-1 items-center gap-10 sm:mt-10 md:mt-12 md:grid-cols-2 md:gap-12 lg:mt-14 lg:gap-16">
          {/* ── Left: image ──
              Was a hardcoded md:w-[545px] / lg:w-[545px] — wider than its
              own grid column at md (768px), causing horizontal overflow.
              Now it's fully fluid (w-full) and capped with max-w so it
              never exceeds the column, at any breakpoint. */}
          <div className="order-1">
            <img
              src={WHY_CHOOSE_IMAGE_URL}
              alt="Imported vehicle parked in an open landscape"
              className="h-[220px] w-full max-w-full rounded-2xl object-cover sm:h-[300px] md:h-[360px] lg:h-[440px] xl:h-[524px] xl:max-w-[545px]"
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  "https://images.unsplash.com/photo-1493238792000-8113da705763?w=900&q=80"
              }}
            />
          </div>

          {/* ── Right: feature list ── */}
          <div className="order-2">
            <ul className="space-y-5 sm:space-y-6 md:space-y-7">
              {FEATURES.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 sm:gap-4">
                  <Icon
                    className="h-7 w-7 flex-shrink-0 text-gray-800 sm:h-8 sm:w-8 md:h-9 md:w-9"
                    strokeWidth={1.75}
                  />
                  <span className="text-base text-gray-700 sm:text-lg md:text-xl lg:text-2xl xl:text-[32px]">
                    {text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Statistics" section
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
    <section className="bg-[#212123] px-4 py-14 sm:py-16 md:py-20 mt-14 sm:mt-16 md:mt-20">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <h2 className="text-2xl sm:text-3xl md:text-4xl text-white">
          Statistics
        </h2>

        {/* Two-column layout on small tablets (between sm and md) reads
            better than forcing a 4-across row too early; switches to a
            full row from md (768px) up. */}
        <div className="mt-10 grid grid-cols-2 gap-y-8 divide-x divide-white/30 sm:mt-14 md:flex md:divide-y-0">
          {STATS.map((stat) => (
            <div
              key={stat.label}
              className="flex flex-1 flex-col items-center gap-2 px-2 text-center sm:gap-3 md:border-l md:border-white/30 md:py-0 first:md:border-l-0"
            >
              <span className="text-4xl font-medium text-white sm:text-5xl md:text-6xl">
                {stat.value}
              </span>
              <span className="text-sm text-white sm:text-base md:text-lg">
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
// Closing CTA section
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
            onClick={() => navigate("/cars")}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FC7844] p-1.5 pr-4 sm:gap-3 sm:pr-5"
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

export default function AboutUs() {
  return (
    <main className="min-h-screen bg-white">
      <AboutHero />
      <AboutContentSection />
      <HowItWorksSection />
      <WhyChooseUsSection />
      <StatisticsSection />
      <CTASection />
    </main>
  )
}