import { useQuery, useMutation } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import { useCountries } from "@/hooks/useVehicles" // adjust path if your hooks live elsewhere
import { ArrowRight, Plus, Minus } from "lucide-react"
import { SUPPORT_PHONE } from "@/constants/contact"

// ─────────────────────────────────────────────────────────────
// Cloudflare Turnstile (spam protection)
// ─────────────────────────────────────────────────────────────
//
// Free, uncapped bot-protection widget from Cloudflare. Both keys are
// stored in the "Cloudflare Turnstile Settings" Single doctype:
//   - site_key   (Data)     — public, safe to send to the browser
//   - secret_key (Password) — private, NEVER sent to the frontend
//
// The site key is fetched here via a dedicated whitelisted method
// (get_turnstile_site_key) rather than the generic /api/resource/...
// endpoint, so there's no risk of the secret_key field ever leaking
// through a REST GET even if doctype permissions are misconfigured
// later. See the accompanying Frappe guide for the backend side.

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: string | HTMLElement,
        options: {
          sitekey: string
          callback: (token: string) => void
          "expired-callback"?: () => void
          "error-callback"?: () => void
          theme?: "light" | "dark" | "auto"
        }
      ) => string
      reset: (widgetId?: string) => void
      remove: (widgetId?: string) => void
    }
  }
}

let turnstileScriptPromise: Promise<void> | null = null

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve()
  if (window.turnstile) return Promise.resolve()
  if (turnstileScriptPromise) return turnstileScriptPromise

  turnstileScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js"
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error("Failed to load Turnstile script"))
    document.head.appendChild(script)
  })

  return turnstileScriptPromise
}

async function fetchTurnstileSiteKey(): Promise<string> {
  const url = new URL(
    `/api/method/cars_on_ship.api.get_turnstile_site_key`,
    BASE_URL
  )

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) {
    throw new Error("Failed to load captcha configuration")
  }

  const json = await res.json()
  return json?.message?.site_key ?? ""
}

function useTurnstileSiteKey() {
  return useQuery({
    queryKey: ["turnstile-site-key"],
    queryFn: fetchTurnstileSiteKey,
    staleTime: 1000 * 60 * 60, // this basically never changes
  })
}

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────

// Hero background image, uploaded to ERPNext's file manager.
const HERO_BG_URL = `${BASE_URL}/files/${encodeURIComponent("ContactUs.png")}`

// Faded car background image used behind the "Get in touch" form.
const GET_IN_TOUCH_BG_URL = `${BASE_URL}/files/${encodeURIComponent(
  "ContactUs img1.png"
)}`

const DOCTYPE = "Contact Us Page"
const HERO_FIELDNAMES = ["heading", "sub_heading"] as const
const FAQ_FIELDNAMES = [
  "question_1",
  "answer_1",
  "question_2",
  "answer_2",
  "question_3",
  "answer_3",
  "question_4",
  "answer_4",
  "question_5",
  "answer_5",
] as const

// ─────────────────────────────────────────────────────────────
// Data fetching — page content (Hero / FAQ)
// ─────────────────────────────────────────────────────────────
//
// "Contact Us Page" is a Single doctype, so the REST document endpoint is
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


function useHeroContent() {
  return useQuery({
    queryKey: ["contact-us-hero"],
    queryFn: () => fetchDocFields(HERO_FIELDNAMES),
    staleTime: 1000 * 60 * 5,
  })
}

function useFaqContent() {
  return useQuery({
    queryKey: ["contact-us-faq"],
    queryFn: () => fetchDocFields(FAQ_FIELDNAMES),
    staleTime: 1000 * 60 * 5,
  })
}

// ─────────────────────────────────────────────────────────────
// Data fetching — "Get in touch" form submissions
// ─────────────────────────────────────────────────────────────
//
// This is a SEPARATE doctype from "Contact Us Page" above — it's the
// submissions doctype that stores each visitor's message, with fields:
// full_name, country, message, phone, email.

export interface ContactUsSubmission {
  full_name: string
  country: string
  message: string
  phone: string
  email: string
  turnstile_token: string
}

// NOTE: this now posts to a custom whitelisted Frappe method instead of
// the raw /api/resource/{Doctype} endpoint. The direct resource-create
// endpoint has no way to verify a Turnstile token server-side before
// inserting the doc, so a bot could just skip the widget and POST
// straight to it. The custom method (see the Python guide) verifies the
// token against Cloudflare's siteverify endpoint first, then creates the
// "Contact Us" doc only if that check passes.
async function createContactUsEntry(
  data: ContactUsSubmission
): Promise<{ name: string }> {
  const url = new URL(
    `/api/method/cars_on_ship.api.submit_contact_us`,
    BASE_URL
  )

  const res = await fetch(url.toString(), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Frappe-CSRF-Token": getCsrfToken(),
    },
    body: JSON.stringify(data),
  })

  if (!res.ok) {
    let message = "Failed to submit contact form"
    try {
      const err = await res.json()
      message = err?.message || err?.exc_type || message
    } catch {
      // ignore parse failure, use default message
    }
    throw new Error(message)
  }

  const json = await res.json()

  // The backend method returns { message: { success, name?, error? } }
  if (json?.message?.success === false) {
    throw new Error(json.message.error || "Failed to submit contact form")
  }

  return json?.message
}

function useCreateContactUsMutation() {
  return useMutation({
    mutationFn: (data: ContactUsSubmission) => createContactUsEntry(data),
  })
}

// ─────────────────────────────────────────────────────────────
// Hero
// ─────────────────────────────────────────────────────────────

function ContactUsHero() {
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
          className="mt-3 max-w-2xl text-sm leading-relaxed text-gray-200 sm:text-base md:text-lg [&_p]:m-0"
          dangerouslySetInnerHTML={{ __html: subHeading }}
        />
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Get in touch" form
// ─────────────────────────────────────────────────────────────

type ContactFormState = {
  fullName: string
  email: string
  phone: string
  country: string
  message: string
}

type ContactFormErrors = Partial<
  Record<keyof ContactFormState, string>
>

const EMPTY_FORM: ContactFormState = {
  fullName: "",
  email: "",
  phone: "",
  country: "",
  message: "",
}

// Standard, permissive-but-sane email pattern.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Accepts digits with optional leading "+", spaces, dashes, and
// parentheses — roughly 7 to 15 digits total (E.164-ish).
const PHONE_REGEX = /^\+?[0-9](?:[0-9\s\-()]{5,17})[0-9]$/

// Message length bounds. Keeps submissions reasonable (avoids abuse /
// oversized payloads hitting the Frappe "Contact Us" doctype) while still
// giving people plenty of room to explain what they need.
const MESSAGE_MIN_LENGTH = 10
const MESSAGE_MAX_LENGTH = 2000

function validateForm(form: ContactFormState): ContactFormErrors {
  const errors: ContactFormErrors = {}

  if (!form.fullName.trim()) {
    errors.fullName = "Full name is required"
  }

  if (!form.email.trim()) {
    errors.email = "Email is required"
  } else if (!EMAIL_REGEX.test(form.email.trim())) {
    errors.email = "Enter a valid email address"
  }

  if (!form.phone.trim()) {
    errors.phone = "Phone number is required"
  } else if (!PHONE_REGEX.test(form.phone.trim())) {
    errors.phone = "Enter a valid phone number"
  }

  if (!form.country.trim()) {
    errors.country = "Please select a country"
  }

  const trimmedMessage = form.message.trim()
  if (!trimmedMessage) {
    errors.message = "Message is required"
  } else if (trimmedMessage.length < MESSAGE_MIN_LENGTH) {
    errors.message = `Message must be at least ${MESSAGE_MIN_LENGTH} characters`
  } else if (trimmedMessage.length > MESSAGE_MAX_LENGTH) {
    errors.message = `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer`
  }

  return errors
}

function FormField({
  label,
  error,
  ...inputProps
}: {
  label: string
  error?: string
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-[#212123]">
        {label}
      </span>
      <input
        {...inputProps}
        aria-invalid={!!error}
        className={`w-full rounded-lg bg-white px-4 py-3 text-sm text-[#212123] placeholder:text-gray-400 focus:outline-none focus:ring-2 disabled:opacity-60 ${
          error ? "ring-2 ring-red-500 focus:ring-red-500" : "focus:ring-[#FC7844]"
        }`}
      />
      {error && (
        <span className="mt-1 block text-xs font-medium text-red-600">
          {error}
        </span>
      )}
    </label>
  )
}

function GetInTouchSection() {
  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<ContactFormErrors>({})
  const [showSuccess, setShowSuccess] = useState(false)

  const { data: countries, isLoading: countriesLoading } = useCountries()

  const { mutate, isPending, isError, error, reset } =
    useCreateContactUsMutation()

  // ─── Turnstile captcha ──────────────────────────────────────
  const { data: turnstileSiteKey } = useTurnstileSiteKey()
  const turnstileContainerRef = useRef<HTMLDivElement>(null)
  const turnstileWidgetIdRef = useRef<string | undefined>(undefined)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaError, setCaptchaError] = useState<string | null>(null)

  useEffect(() => {
    if (!turnstileSiteKey) return
    let cancelled = false

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !turnstileContainerRef.current || !window.turnstile) return
        turnstileWidgetIdRef.current = window.turnstile.render(
          turnstileContainerRef.current,
          {
            sitekey: turnstileSiteKey,
            callback: (token) => {
              setCaptchaToken(token)
              setCaptchaError(null)
            },
            "expired-callback": () => setCaptchaToken(null),
            "error-callback": () =>
              setCaptchaError("Verification failed to load. Please refresh and try again."),
          }
        )
      })
      .catch(() =>
        setCaptchaError("Verification failed to load. Please refresh and try again.")
      )

    return () => {
      cancelled = true
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current)
      }
    }
  }, [turnstileSiteKey])

  // Auto-dismiss the success message after 3.5s.
  useEffect(() => {
    if (!showSuccess) return
    const timer = setTimeout(() => setShowSuccess(false), 3500)
    return () => clearTimeout(timer)
  }, [showSuccess])

  const handleChange =
    (field: keyof ContactFormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      if (isError) reset()
      setForm((prev) => ({ ...prev, [field]: e.target.value }))
      // Clear the field's error as soon as the user edits it.
      setErrors((prev) => {
        if (!prev[field]) return prev
        const next = { ...prev }
        delete next[field]
        return next
      })
    }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    const validationErrors = validateForm(form)
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }

    if (!captchaToken) {
      setCaptchaError("Please complete the verification below.")
      return
    }

    mutate(
      {
        full_name: form.fullName,
        country: form.country,
        message: form.message,
        phone: form.phone,
        email: form.email,
        turnstile_token: captchaToken,
      },
      {
        onSuccess: () => {
          setForm(EMPTY_FORM)
          setErrors({})
          setShowSuccess(true)
          // Turnstile tokens are single-use — reset so the next
          // submission (or a retry) gets a fresh one.
          setCaptchaToken(null)
          if (turnstileWidgetIdRef.current) {
            window.turnstile?.reset(turnstileWidgetIdRef.current)
          }
        },
        onError: () => {
          setCaptchaToken(null)
          if (turnstileWidgetIdRef.current) {
            window.turnstile?.reset(turnstileWidgetIdRef.current)
          }
        },
      }
    )
  }

  const messageLength = form.message.length
  const isMessageOverLimit = messageLength > MESSAGE_MAX_LENGTH

  return (
    <section className="relative overflow-hidden bg-[#F1F2F4] px-4 py-14 sm:py-16 md:py-20">
      <img
        src={GET_IN_TOUCH_BG_URL}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 hidden h-full w-auto max-w-[45%] object-contain object-right-bottom opacity-70 sm:block md:max-w-[38%] lg:max-w-[32%]"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = "none"
        }}
      />

      <div className="relative z-10 mx-auto max-w-none lg:w-[76%]">
        <h2 className="text-3xl font-medium text-[#212123] sm:text-4xl md:text-[42px] lg:text-5xl">
          Get in touch
        </h2>

        {/*
          The old `md:ml-[330px]` pushed the form 330px from the left at
          the 768px breakpoint, but combined with `max-w-2xl` (672px) that
          totals ~1000px — wider than the ~736px of usable space inside
          the container at 768px, so the form overflowed the page right
          at this exact breakpoint.

          Fix: keep the form full-width (no offset) through md, and only
          start pushing it right once there's genuinely enough room for
          both the offset and the form's own width — at lg (1024px) and
          up. The offset also now scales in two steps instead of jumping
          straight to 330px.
        */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-8 max-w-2xl space-y-6 sm:mt-10 lg:mx-auto lg:w-[58%] lg:max-w-none"
        >
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <FormField
              label="Full Name"
              type="text"
              placeholder="Your full name"
              value={form.fullName}
              onChange={handleChange("fullName")}
              disabled={isPending}
              error={errors.fullName}
            />
            <FormField
              label="Email"
              type="email"
              placeholder="Your email"
              value={form.email}
              onChange={handleChange("email")}
              disabled={isPending}
              error={errors.email}
            />
            <FormField
              label="Phone"
              type="tel"
              placeholder="Your phone number"
              value={form.phone}
              onChange={handleChange("phone")}
              disabled={isPending}
              error={errors.phone}
            />

            {/* Country — now a <select> populated from the Country API. */}
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#212123]">
                Country
              </span>
              <select
                value={form.country}
                onChange={handleChange("country")}
                disabled={isPending || countriesLoading}
                aria-invalid={!!errors.country}
                className={`w-full rounded-lg bg-white px-4 py-3 text-sm text-[#212123] focus:outline-none focus:ring-2 disabled:opacity-60 ${
                  errors.country
                    ? "ring-2 ring-red-500 focus:ring-red-500"
                    : "focus:ring-[#FC7844]"
                } ${!form.country ? "text-gray-400" : ""}`}
              >
                <option value="" disabled>
                  {countriesLoading ? "Loading countries..." : "Select your country"}
                </option>
                {countries?.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errors.country && (
                <span className="mt-1 block text-xs font-medium text-red-600">
                  {errors.country}
                </span>
              )}
            </label>
          </div>

          <label className="block">
            <span className="mb-2 flex items-baseline justify-between">
              <span className="text-sm font-semibold text-[#212123]">
                Message
              </span>
              <span
                className={`text-xs font-medium ${
                  isMessageOverLimit ? "text-red-600" : "text-gray-400"
                }`}
              >
                {messageLength}/{MESSAGE_MAX_LENGTH}
              </span>
            </span>
            <textarea
              placeholder="Your message"
              rows={6}
              value={form.message}
              onChange={handleChange("message")}
              disabled={isPending}
              aria-invalid={!!errors.message}
              maxLength={MESSAGE_MAX_LENGTH}
              className={`w-full resize-none rounded-lg bg-white px-4 py-3 text-sm text-[#212123] placeholder:text-gray-400 focus:outline-none focus:ring-2 disabled:opacity-60 ${
                errors.message ? "ring-2 ring-red-500 focus:ring-red-500" : "focus:ring-[#FC7844]"
              }`}
            />
            {errors.message && (
              <span className="mt-1 block text-xs font-medium text-red-600">
                {errors.message}
              </span>
            )}
          </label>

          <div>
            <div ref={turnstileContainerRef} />
            {captchaError && (
              <span className="mt-1 block text-xs font-medium text-red-600">
                {captchaError}
              </span>
            )}
          </div>

          {showSuccess && (
            <p className="text-sm font-medium text-green-600">
              Thanks — your message has been sent. We'll get back to you soon.
            </p>
          )}
          {isError && (
            <p className="text-sm font-medium text-red-600">
              {(error as Error)?.message ?? "Something went wrong. Please try again."}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending || !captchaToken}
              className="inline-flex items-center gap-2 rounded-lg bg-[#FC7844] p-1 pr-4 disabled:opacity-60"
            >
              <span className="rounded-md bg-[#212123] px-10 py-2 text-sm text-white">
                {isPending ? "Sending..." : "Send"}
              </span>
              <ArrowRight
                className="h-4 w-4 text-[#212123]"
                strokeWidth={2.5}
              />
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Your questions answered" — FAQ accordion
// ─────────────────────────────────────────────────────────────

type FaqItem = {
  question: string
  answer: string
}

function useFaqItems(): FaqItem[] {
  const { data } = useFaqContent()

  const items: FaqItem[] = []
  for (let i = 1; i <= 5; i++) {
    const question = data?.[`question_${i}`]
    const answer = data?.[`answer_${i}`]
    if (question) {
      items.push({ question, answer: answer ?? "" })
    }
  }
  return items
}

function FaqToggleIcon({ isOpen }: { isOpen: boolean }) {
  return (
    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#212123] sm:h-10 sm:w-10">
      {isOpen ? (
        <Minus className="h-4 w-4 text-[#212123] sm:h-5 sm:w-5" strokeWidth={2} />
      ) : (
        <Plus className="h-4 w-4 text-[#212123] sm:h-5 sm:w-5" strokeWidth={2} />
      )}
    </span>
  )
}

function FaqAccordionItem({
  item,
  isOpen,
  onToggle,
}: {
  item: FaqItem
  isOpen: boolean
  onToggle: () => void
}) {
  if (isOpen) {
    return (
      <div className="rounded-[28px] bg-white p-5 shadow-[0_8px_30px_rgba(0,0,0,0.08)] sm:p-8 md:p-10">
        <button
          type="button"
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-4 text-left"
        >
          <div
            className="text-lg font-normal text-[#212123] sm:text-xl md:text-2xl [&_p]:m-0"
            dangerouslySetInnerHTML={{ __html: item.question }}
          />
          <FaqToggleIcon isOpen />
        </button>

        <div className="mt-6 border-t border-gray-200 pt-6">
          <div
            className="text-sm leading-relaxed text-[#212123] sm:text-base [&_p]:m-0 [&_p+p]:mt-3"
            dangerouslySetInnerHTML={{ __html: item.answer }}
          />
        </div>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-4 border-b border-gray-200 px-5 py-6 sm:px-8 sm:py-7 md:px-10"
    >
      <div
        className="text-lg font-normal text-[#212123] sm:text-xl md:text-2xl [&_p]:m-0"
        dangerouslySetInnerHTML={{ __html: item.question }}
      />
      <FaqToggleIcon isOpen={false} />
    </button>
  )
}

function FaqSection() {
  const items = useFaqItems()
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  const handleToggle = (index: number) => {
    setOpenIndex((prev) => (prev === index ? null : index))
  }

  return (
    <section className="bg-white px-4 py-14 sm:py-16 md:py-20">
      <div className="mx-auto max-w-4xl">
        <h2 className="text-3xl font-medium text-[#212123] sm:text-4xl md:text-[42px] lg:text-5xl">
          Your questions answered
        </h2>

        <div className="mt-8 sm:mt-10 md:mt-12">
          {items.map((item, index) => (
            <FaqAccordionItem
              key={item.question}
              item={item}
              isOpen={openIndex === index}
              onToggle={() => handleToggle(index)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// "Still need help?" section (replaces Statistics on this page)
// ─────────────────────────────────────────────────────────────

function StillNeedHelpSection() {
  return (
    <section className="bg-[#212123] px-4 py-16 sm:py-20 md:py-24">
      <div className="mx-auto max-w-3xl text-center">
        <h2 className="text-3xl font-medium text-white sm:text-4xl md:text-5xl">
          Still need help?
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm text-gray-300 sm:text-base">
          Our team is here to help with your questions about auctions, shipping
          and buying a vehicle. Call or message us and we will get back to you
          as soon as possible.
        </p>
        <p className="mt-6 text-3xl text-[#FC7844] sm:text-4xl md:text-5xl">
          {SUPPORT_PHONE}
        </p>
      </div>
    </section>
  )
}

// ─────────────────────────────────────────────────────────────
// Closing CTA section (copied from AboutUs / HowToBuy / Updates)
// ─────────────────────────────────────────────────────────────

const CTA_BG_IMAGE_URL = `${BASE_URL}/files/${encodeURIComponent(
  "Ready To Find Your Next Japanese Vehicle.png"
)}`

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

export default function ContactUs() {
  return (
    <main className="min-h-screen bg-white">
      <ContactUsHero />
      <GetInTouchSection />
      <FaqSection />
      <StillNeedHelpSection />
      <CTASection />
    </main>
  )
}