import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import { ArrowRight } from "lucide-react"
import { useNavigate } from "react-router-dom"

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
const FIELDNAMES = ["heading", "sub_heading", "terms"] as const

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
// Terms body — hardcoded sidebar nav + dynamic rich-text content
// ─────────────────────────────────────────────────────────────
//
// The sidebar labels/order are fixed (design requirement). The content
// itself comes entirely from the `terms` field. If a heading inside that
// dynamic content has text matching a sidebar label, we tag it with an id
// so the sidebar can scroll to it and highlight it as active on scroll;
// if no match is found for a given label, it just won't be clickable.

const TOC_ITEMS = [
  "Terms of Use",
  "Eligibility & User Accounts",
  "Buyer Responsibilities",
  "Importer (Seller) Responsibilities",
  "Vehicle Listings",
  "Auction Reports & Vehicle Information",
  "Pricing & Payments",
  "Communication Between Buyers & Sellers",
  "Vehicle Reservations & Purchases",
  "Shipping & Delivery",
  "Inspection & Vehicle Condition",
  "Ownership Transfer & Documentation",
  "Fees & Charges",
  "Prohibited Activities",
  "User Content & Reviews",
  "Privacy & Data Protection",
  "Third-Party Links & Services",
  "Platform Availability",
  "Suspension & Account Termination",
  "Governing Law & Jurisdiction",
  "Contact Information",
] as const

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
}

// Frappe's rich-text editor doesn't reliably emit semantic <h1>-<h6> tags —
// it often outputs a paragraph whose entire content is bold/strong text
// instead (e.g. <p><strong>Buyer Responsibilities</strong></p>). We treat
// those as heading candidates too.
function findHeadingCandidates(container: HTMLElement): HTMLElement[] {
  const explicit = Array.from(
    container.querySelectorAll("h1, h2, h3, h4, h5, h6")
  ) as HTMLElement[]

  const boldParagraphs = Array.from(
    container.querySelectorAll("p, div")
  ).filter((el) => {
    const text = (el.textContent || "").trim()
    if (!text) return false
    const boldChild = el.querySelector(
      ":scope > strong, :scope > b, :scope > span > strong, :scope > span > b"
    )
    if (!boldChild) return false
    // Only treat it as a heading if the bold text makes up (almost) the
    // whole line — not a paragraph that merely bolds one word.
    const boldText = (boldChild.textContent || "").trim()
    return boldText.length > 0 && boldText.length >= text.length * 0.8
  }) as HTMLElement[]

  return [...explicit, ...boldParagraphs]
}

function slugsMatch(labelSlug: string, headingSlug: string): boolean {
  if (!labelSlug || !headingSlug) return false
  if (labelSlug === headingSlug) return true
  return headingSlug.includes(labelSlug) || labelSlug.includes(headingSlug)
}

function TermsBody({ termsHtml }: { termsHtml: string }) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [matchedIds, setMatchedIds] = useState<Record<string, string>>({})
  const [activeId, setActiveId] = useState<string>("")

  // Match each hardcoded sidebar label to a heading-like element in the
  // dynamic content (fuzzy match) and tag that element with an id.
  useEffect(() => {
    const container = contentRef.current
    if (!container) return

    const candidates = findHeadingCandidates(container)

    const candidateSlugs = candidates.map((el) => ({
      el,
      slug: slugify(el.textContent || ""),
    }))

    const usedElements = new Set<HTMLElement>()
    const matches: Record<string, string> = {}

    TOC_ITEMS.forEach((label) => {
      const labelSlug = slugify(label)
      const found = candidateSlugs.find(
        ({ el, slug }) => !usedElements.has(el) && slugsMatch(labelSlug, slug)
      )
      if (found) {
        usedElements.add(found.el)
        found.el.id = labelSlug
        matches[label] = labelSlug
      }
    })

    setMatchedIds(matches)
    setActiveId(matches[TOC_ITEMS[0]] ?? "")
  }, [termsHtml])

  // Highlight whichever matched section is currently in view.
  useEffect(() => {
    const ids = Object.values(matchedIds)
    if (ids.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting)
        if (visible.length > 0) {
          setActiveId(visible[0].target.id)
        }
      },
      { rootMargin: "-100px 0px -70% 0px", threshold: 0 }
    )

    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })

    return () => observer.disconnect()
  }, [matchedIds])

  const handleTocClick = (label: string, id: string | undefined) => (e: React.MouseEvent) => {
    e.preventDefault()

    // If we matched this label to a real heading in the content, scroll to it.
    if (id) {
      const el = document.getElementById(id)
      if (el) {
        const y = el.getBoundingClientRect().top + window.scrollY - 100
        window.scrollTo({ top: y, behavior: "smooth" })
        setActiveId(id)
        return
      }
    }

    // Fallback: no matching heading was found for this label (content
    // wording differs from the sidebar). Scroll to the Nth heading-like
    // element instead, based on this label's position in the list, so the
    // sidebar still does *something* useful rather than being a dead link.
    const container = contentRef.current
    if (!container) return
    const candidates = findHeadingCandidates(container)
    const index = TOC_ITEMS.indexOf(label as (typeof TOC_ITEMS)[number])
    const fallbackEl = candidates[index]
    if (fallbackEl) {
      const y = fallbackEl.getBoundingClientRect().top + window.scrollY - 100
      window.scrollTo({ top: y, behavior: "smooth" })
    }
  }

  return (
    <section className="bg-white px-4 py-14 sm:py-16 md:py-20">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <div className="flex flex-col gap-8 md:flex-row md:gap-16">
          <nav className="w-full flex-shrink-0 md:w-72">
            {/*
              Was a hardcoded inline `fontSize: "22px"` — identical on a
              375px phone and a 1440px desktop. With 21 stacked links sitting
              above the actual content on mobile (flex-col layout), 22px per
              line made for a very tall block before reaching any terms
              text. Now scales up from a smaller mobile size instead of
              being fixed everywhere.
            */}
            <div className="space-y-1.5 sm:space-y-2">
              {TOC_ITEMS.map((label) => {
                const id = matchedIds[label]
                return (
                  <a
                    key={label}
                    href={id ? `#${id}` : "#"}
                    onClick={handleTocClick(label, id)}
                    className={`block cursor-pointer text-base leading-snug transition-colors sm:text-lg md:text-[22px] ${
                      activeId && activeId === id
                        ? "text-[#FC7844]"
                        : "text-[#3D53A0] hover:text-[#FC7844]"
                    }`}
                  >
                    {label}
                  </a>
                )
              })}
            </div>
          </nav>

          {/* Dynamic terms content now scales headings up on larger
              screens instead of holding one fixed size everywhere. */}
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
            dangerouslySetInnerHTML={{ __html: termsHtml }}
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
          03275877890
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

  const heading = data?.heading || ""
  const subHeading = data?.sub_heading || ""
  const terms = data?.terms || ""

  return (
    <main className="min-h-screen bg-white">
      <TermsHero heading={heading} subHeading={subHeading} />
      <TermsBody termsHtml={terms} />
      <StillNeedHelpSection />
      <CTASection />
    </main>
  )
}