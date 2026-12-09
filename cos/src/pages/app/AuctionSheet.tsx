import { useQuery } from "@tanstack/react-query"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import { useState } from "react"
import { ArrowRight, Lock } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { useAuthStore } from "@/store/auth"
import AuthDialog from "@/components/ui/AuthDialog"

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

// Faded car background image used in the closing CTA section.
const CTA_BG_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent(
  "Ready To Find Your Next Japanese Vehicle.png"
)}`

// Left-side image of the login popup opened from the banner.
const LOGIN_IMAGE_URL = `${BASE_URL}/files/LoginAuctionSheet.png`

const DOCTYPE = "Auction Sheet Page"
const FIELDNAMES = [
  "hero_section_image",
  "heading",
  "sub_heading",
  "auction_sheet_verification",
  "card_1",
  "card_2",
  "card_3",
  "card_4",
] as const

type AuctionSheetContent = Partial<Record<(typeof FIELDNAMES)[number], string>>

// Shown when a card field is still empty on the server.
const CARD_FALLBACKS = [
  "Provide your Car **Chassis number**",
  "Choose **Verification type**",
  "Choose **payment method**",
  "Make payment and **attached receipt**",
]

// ─────────────────────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────────────────────
//
// "Auction Sheet Page" is a Single doctype, so the document endpoint is
// /api/resource/{Doctype}/{Doctype} (same pattern as the other CMS pages).

async function fetchContent(): Promise<AuctionSheetContent> {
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

  if (!res.ok) {
    throw new Error("Failed to load auction sheet page content")
  }

  const json = await res.json()
  return json?.data ?? {}
}

function useAuctionSheetContent() {
  return useQuery({
    queryKey: ["auction-sheet-page"],
    queryFn: fetchContent,
    staleTime: 1000 * 60 * 5,
  })
}

function toAbsoluteUrl(path?: string): string | null {
  if (!path) return null
  return path.startsWith("http") ? path : `${BASE_URL}${path}`
}

// Card text can be a rich-text field (HTML with <strong>) or plain text with
// **bold** markers — both end up as the same bold-on-grey look.
function cardHtml(value: string | undefined, fallback: string): string {
  const raw = (value ?? "").trim() || fallback
  if (raw.includes("<")) return raw
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
}

// ─────────────────────────────────────────────────────────────
// Sections
// ─────────────────────────────────────────────────────────────

function HowItWorkSection({ content }: { content?: AuctionSheetContent }) {
  const cards = [content?.card_1, content?.card_2, content?.card_3, content?.card_4]

  return (
    <section className="bg-white px-4 pt-12 pb-10 sm:pt-14 sm:pb-12 md:pt-16 md:pb-14">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <h2 className="text-[28px] font-medium text-[#212123] sm:text-[32px]">
          How it work
        </h2>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-12 sm:grid-cols-2 lg:mt-[70px] lg:grid-cols-4 lg:gap-[22px]">
          {cards.map((value, i) => (
            <div
              key={i}
              className="flex min-h-[200px] flex-col justify-between gap-8 rounded-2xl border border-[#E4E4E4] bg-white p-5 sm:min-h-[226px] sm:p-6"
            >
              <span className="text-[56px] font-light leading-none text-[#212123] sm:text-[64px]">
                {i + 1}
              </span>
              <div
                className="text-[20px] font-light leading-snug text-[#9898A2] sm:text-[22px] [&_p]:m-0 [&_b]:font-bold [&_b]:text-[#212123] [&_strong]:font-bold [&_strong]:text-[#212123]"
                dangerouslySetInnerHTML={{ __html: cardHtml(value, CARD_FALLBACKS[i]) }}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// Same hero as the other CMS pages: background image + heading/sub-heading
// from the "Auction Sheet Page" doctype.
function AuctionSheetHero({ content }: { content?: AuctionSheetContent }) {
  const heroImage = toAbsoluteUrl(content?.hero_section_image)

  return (
    <section className="relative w-full overflow-hidden bg-[#212123] h-[280px] sm:h-[340px] md:h-[400px] lg:h-[430px] xl:h-[460px] 2xl:h-[575px]">
      {heroImage && (
        <div
          className="absolute inset-0 bg-center bg-cover"
          style={{ backgroundImage: `url(${heroImage})` }}
        />
      )}
      <div className="absolute inset-0 bg-black/25" />

      <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 text-center">
        <div
          role="heading"
          aria-level={1}
          className="text-white leading-tight text-3xl sm:text-4xl md:text-5xl lg:text-6xl [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: content?.heading || "" }}
        />
        <div
          className="mt-3 max-w-xl text-sm text-gray-200 sm:text-base md:text-lg [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: content?.sub_heading || "" }}
        />
      </div>
    </section>
  )
}

// Verification banner under the cards — clicking it opens the login popup
// (with the Auction Sheet image on the left) for guests.
function VerificationBannerSection({
  imageUrl,
  loading,
}: {
  imageUrl: string | null
  loading: boolean
}) {
  const { isAuthenticated } = useAuthStore()
  const navigate = useNavigate()
  const [showLogin, setShowLogin] = useState(false)
  const openVerify = () => (isAuthenticated ? navigate("/auction-sheet/verify") : setShowLogin(true))

  if (!imageUrl && !loading) return null

  return (
    <section className="bg-white px-4 pb-14 sm:pb-16 md:pb-20">
      <div className="mx-auto max-w-none lg:w-[76%]">
        {imageUrl ? (
          // The whole banner is clickable; the "Verify Auction Sheet" button and
          // the login note sit on top of it where the design puts them.
          <div
            role="button"
            tabIndex={0}
            onClick={openVerify}
            onKeyDown={(e) => e.key === "Enter" && openVerify()}
            aria-label="Verify Auction Sheet"
            className="relative block w-full cursor-pointer overflow-hidden rounded-2xl"
          >
            <img
              src={imageUrl}
              alt="Authentic Auction Sheet Verification"
              className="block w-full object-cover"
            />

            <span
              className="absolute left-[7.6%] top-[73.5%] flex h-[10.6%] w-[23.4%] min-w-[110px] items-center justify-center gap-[3%] rounded-[10px] bg-[#F4433A] font-semibold text-white shadow-[0_6px_16px_rgba(244,67,58,0.4)] transition-colors hover:bg-[#dd352d]"
              style={{ fontSize: "clamp(10px, 1.75vw, 18px)" }}
            >
              Verify Auction Sheet
              <ArrowRight className="h-[1.2em] w-[1.2em]" strokeWidth={2.25} />
            </span>

            {!isAuthenticated && (
              <span
                className="absolute left-[7.6%] top-[88%] flex items-center gap-[0.5em] text-white"
                style={{ fontSize: "clamp(8px, 1.35vw, 14px)" }}
              >
                <Lock className="h-[1.1em] w-[1.1em]" />
                Login required to submit a verification request.
              </span>
            )}
          </div>
        ) : (
          <div className="aspect-[2.55] w-full animate-pulse rounded-2xl bg-gray-100" />
        )}
      </div>

      {showLogin && (
        <AuthDialog
          onClose={() => setShowLogin(false)}
          loginImage={LOGIN_IMAGE_URL}
          redirectTo="/auction-sheet/verify"
        />
      )}
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Statistics" section (copied from HowToBuy / AboutUs)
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

export function StatisticsSection() {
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
// Closing CTA section (copied from HowToBuy / AboutUs)
// ─────────────────────────────────────────────────────────────

export function CTASection() {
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

export default function AuctionSheet() {
  const { data: content, isLoading } = useAuctionSheetContent()

  return (
    <main className="min-h-screen bg-white">
      <AuctionSheetHero content={content} />
      <HowItWorkSection content={content} />
      <VerificationBannerSection
        imageUrl={toAbsoluteUrl(content?.auction_sheet_verification)}
        loading={isLoading}
      />
      <StatisticsSection />
      <CTASection />
    </main>
  )
}
