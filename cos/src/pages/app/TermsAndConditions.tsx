import { useQuery } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import { ArrowRight } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { SUPPORT_PHONE } from "@/constants/contact"

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

// Hero background image — reusing the same image as the Contact Us page.
const HERO_BG_URL = `${BASE_URL}/files/${encodeURIComponent("ContactUs.png")}`

// Faded car background image used in the closing CTA section.
const CTA_BG_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent(
  "Ready To Find Your Next Japanese Vehicle.png"
)}`

const DOCTYPE = "Terms And Conditions Page"
const FIELDNAMES = ["heading", "sub_heading"] as const

// ─────────────────────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────────────────────

// `Terms And Conditions Page` is a Single doctype, so the REST document
// endpoint is /api/resource/{Doctype}/{Doctype} — the document name equals
// the doctype name for Singles. This endpoint is whitelisted by default,
// unlike frappe.client.get_value.
async function fetchTermsContent(): Promise<Record<string, string>> {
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
    throw new Error("Failed to load content")
  }

  const json = await res.json()
  return json?.data ?? {}
}

function useTermsContent() {
  return useQuery({
    queryKey: ["terms-and-conditions"],
    queryFn: fetchTermsContent,
    staleTime: 1000 * 60 * 5,
  })
}

// One record of the `Terms` doctype: its heading is a link on the left, its
// content is what shows on the right when that link is picked. The links come
// in the order of their Sort Order (then the order they were created).
interface TermsSection {
  name: string
  heading: string
  content: string
}

async function fetchTermsSections(): Promise<TermsSection[]> {
  const url = new URL("/api/resource/Terms", BASE_URL)
  url.searchParams.append("fields", JSON.stringify(["name", "heading", "content"]))
  url.searchParams.append("order_by", "sort_order asc, creation asc")
  url.searchParams.append("limit", "0")

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) {
    throw new Error("Failed to load terms")
  }

  const json = await res.json()
  return json?.data ?? []
}

function useTermsSections() {
  return useQuery({
    queryKey: ["terms-sections"],
    queryFn: fetchTermsSections,
    staleTime: 1000 * 60 * 5,
  })
}

// ─────────────────────────────────────────────────────────────
// Hero
// ─────────────────────────────────────────────────────────────

function TermsHero({
  heading,
  subHeading,
}: {
  heading: string
  subHeading: string
}) {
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
          className="mt-3 max-w-2xl text-sm leading-relaxed text-gray-200 sm:text-base md:text-lg [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: subHeading }}
        />
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Terms body — the links and the content both come from the `Terms` doctype
// ─────────────────────────────────────────────────────────────

function TermsBody({ sections }: { sections: TermsSection[] }) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState("")

  // The first section is open until another link is picked.
  const current = sections.find((x) => x.name === picked) ?? sections[0]

  const pick = (name: string) => {
    setPicked(name)
    // On a phone the content sits below the whole list of links, so bring it into view.
    if (window.innerWidth < 768) contentRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <section className="bg-white px-4 py-14 sm:py-16 md:py-20">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <div className="flex flex-col gap-8 md:flex-row md:gap-16">
          <nav className="w-full flex-shrink-0 md:w-72">
            <div className="space-y-1.5 sm:space-y-2">
              {sections.map((section) => {
                const active = current?.name === section.name
                return (
                  <button
                    key={section.name}
                    type="button"
                    onClick={() => pick(section.name)}
                    className={`block w-full cursor-pointer text-left text-base leading-snug transition-colors sm:text-lg md:text-[22px] ${
                      active ? "text-[#FC7844]" : "text-[#3D53A0] hover:text-[#FC7844]"
                    }`}
                  >
                    {section.heading}
                  </button>
                )
              })}
            </div>
          </nav>

          <div
            ref={contentRef}
            className="min-w-0 flex-1 text-[#212123]
              [&_h1]:mb-4 [&_h1]:text-3xl [&_h1]:font-bold sm:[&_h1]:text-4xl
              [&_h2]:mb-4 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:first:mt-0 sm:[&_h2]:text-2xl
              [&_h3]:mb-3 [&_h3]:mt-8 [&_h3]:text-lg [&_h3]:font-semibold sm:[&_h3]:text-xl
              [&_p]:mb-4 [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-gray-700 md:[&_p]:text-[15px]
              [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-6
              [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6
              [&_li]:mb-2 [&_li]:text-sm [&_li]:leading-relaxed [&_li]:text-gray-700 md:[&_li]:text-[15px]
              [&_a]:text-[#FC7844] [&_a]:underline"
            dangerouslySetInnerHTML={{ __html: current?.content ?? "" }}
          />
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Still need help?" section (copied from ContactUs)
// ─────────────────────────────────────────────────────────────

function StillNeedHelpSection() {
  return (
    <section className="bg-[#212123] px-4 py-16 sm:py-20 md:py-24">
      <div className="mx-auto max-w-3xl text-center">
        <h2 className="text-3xl font-medium text-white sm:text-4xl md:text-5xl">
          Still need help?
        </h2>
        <p className="mt-4 text-3xl text-[#FC7844] sm:text-4xl md:text-5xl">
          {SUPPORT_PHONE}
        </p>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Closing CTA section (copied from ContactUs / AboutUs / HowToBuy / Updates)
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

export default function TermsAndConditions() {
  const { data } = useTermsContent()
  const { data: sections = [] } = useTermsSections()

  const heading = data?.heading || ""
  const subHeading = data?.sub_heading || ""

  return (
    <main className="min-h-screen bg-white">
      <TermsHero heading={heading} subHeading={subHeading} />
      <TermsBody sections={sections} />
      <StillNeedHelpSection />
      <CTASection />
    </main>
  )
}