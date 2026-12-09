import { useRef, useState, useEffect } from "react"
import { modeLogo, usePaymentOptions } from "@/api/payments"
import { createPortal } from "react-dom"
import { Check, ChevronDown, Plus } from "lucide-react"
import toast from "react-hot-toast"
import { BASE_URL } from "@/api/vehicles"
import { getStoredSid, getCsrfToken } from "@/api/auth"
import { useAuthStore } from "@/store/auth"
import AuthDialog from "@/components/ui/AuthDialog"
import { StatisticsSection, CTASection } from "./AuctionSheet"

// ─────────────────────────────────────────────────────────────
// Config — everything the form shows or sends lives here
// ─────────────────────────────────────────────────────────────

const BANNER_URL = `${BASE_URL}/files/${encodeURIComponent("AuctionSheetVerification.png")}`
const LOGIN_IMAGE_URL = `${BASE_URL}/files/LoginAuctionSheet.png`

const CURRENCY = "PKR"

// Where a submitted request is saved. Field names are the `fieldname`s on
// this doctype — change them here if the doctype is built differently.
const REQUEST_DOCTYPE = "Auction Sheet Verification Request"

interface VerificationType {
  value: string
  label: string
  // Price breakdown shown under "Payment Details".
  lines: { label: string; amount: number }[]
}

const VERIFICATION_TYPES: VerificationType[] = [
  {
    value: "Auction Sheet",
    label: "Auction Sheet",
    lines: [{ label: "Auction Sheet", amount: 1050 }],
  },
  {
    value: "Auction Sheet + Translation",
    label: "Auction Sheet + Translation",
    lines: [
      { label: "Auction Sheet", amount: 1050 },
      { label: "Translation", amount: 600 },
    ],
  },
]

const sumOf = (t: VerificationType) => t.lines.reduce((s, l) => s + l.amount, 0)

// Payment methods are the Modes of Payment ticked "custom_website": title,
// account number and IBAN come from custom_title, custom_account, custom_iban.
interface PaymentMethod {
  /** The Mode of Payment's own name — what is saved on the request. */
  value: string
  name: string
  logo?: string | null
  account?: { holder: string; number: string; iban: string }
}

const PAYMENT_NOTE =
  "Please transfer the required amount to one of the accounts mentioned below and attach a screenshot or copy of the payment receipt before submitting your request."

// ─────────────────────────────────────────────────────────────
// Submit
// ─────────────────────────────────────────────────────────────

function authHeaders(): Record<string, string> {
  const sid = getStoredSid()
  return {
    "X-Frappe-CSRF-Token": getCsrfToken(),
    ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
  }
}

async function uploadReceipt(file: File): Promise<string> {
  const body = new FormData()
  body.append("file", file)
  body.append("is_private", "1")

  let res: Response
  try {
    res = await fetch(`${BASE_URL}/api/method/upload_file`, {
      method: "POST",
      credentials: "include",
      headers: authHeaders(),
      body,
    })
  } catch {
    throw new Error("Could not reach the server. Please check your connection and try again.")
  }
  if (res.status === 413) throw new Error("That file is too large. Please attach a smaller one.")
  if (res.status === 401 || res.status === 403) {
    throw new Error("Your session has expired. Please log in again and retry.")
  }
  if (!res.ok) throw new Error("The receipt could not be uploaded. Please try again.")

  const json = await res.json()
  const url = json?.message?.file_url as string | undefined
  if (!url) throw new Error("The receipt could not be uploaded. Please try again.")
  return url
}

async function submitRequest(payload: {
  user: string
  chassis: string
  type: string
  note: string
  method: string
  total: number
  receiptUrl: string
}) {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/api/resource/${encodeURIComponent(REQUEST_DOCTYPE)}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({
        user: payload.user,
        chassis_number: payload.chassis,
        verification_type: payload.type,
        verification_note: payload.note,
        payment_method: payload.method,
        total_amount: payload.total,
        payment_receipt: payload.receiptUrl,
      }),
    })
  } catch {
    throw new Error("Could not reach the server. Please check your connection and try again.")
  }
  if (!res.ok) throw new Error("Your request could not be submitted. Please try again.")
}

// ─────────────────────────────────────────────────────────────
// Small form pieces
// ─────────────────────────────────────────────────────────────

const fieldBase =
  "w-full rounded-[8px] border border-[#E4E4E4] bg-white text-[14px] text-[#212123] placeholder:text-[#656565] outline-none focus:border-[#F0652E]"

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-2 block text-[14px] font-medium text-[#212123]">
      {children}
      {required && <span className="ml-0.5 text-[#F0652E]">*</span>}
    </label>
  )
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1.5 text-[12px] text-red-600">{message}</p> : null
}

function VerificationTypeSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = VERIFICATION_TYPES.find((t) => t.value === value)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`${fieldBase} flex h-[38px] items-center justify-between gap-3 px-4 text-left`}
      >
        <span className="truncate">{selected?.label ?? "Select verification type"}</span>
        <span className="flex shrink-0 items-center gap-3">
          {selected && (
            <span className="text-[12px] text-[#F0652E]">
              {CURRENCY} {sumOf(selected).toLocaleString()}
            </span>
          )}
          <ChevronDown className="h-4 w-4 text-[#212123]" />
        </span>
      </button>

      {open && (
        <ul className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-[8px] border border-[#E4E4E4] bg-white shadow-lg">
          {VERIFICATION_TYPES.map((t) => (
            <li key={t.value}>
              <button
                type="button"
                onClick={() => { onChange(t.value); setOpen(false) }}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[14px] hover:bg-gray-50 ${
                  t.value === value ? "bg-[#F0652E]/5" : ""
                }`}
              >
                <span>{t.label}</span>
                <span className="text-[12px] text-[#F0652E]">
                  {CURRENCY} {sumOf(t).toLocaleString()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PaymentMethodCard({
  method,
  selected,
  onSelect,
}: {
  method: PaymentMethod
  selected: boolean
  onSelect: () => void
}) {
  const [logoFailed, setLogoFailed] = useState(false)

  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect() } }}
      className="cursor-pointer rounded-[10px] bg-white px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-[#F0652E]/40"
    >
      <div className="flex min-h-[32px] items-center justify-between gap-3">
        {!method.logo || logoFailed ? (
          <span className="text-[18px] font-semibold text-[#212123]">{method.name}</span>
        ) : (
          <img
            src={method.logo}
            alt={method.name}
            className="h-8 max-w-[140px] object-contain object-left"
            onError={() => setLogoFailed(true)}
          />
        )}
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
            selected ? "border-[#212123]" : "border-[#C9C9CF]"
          }`}
        >
          {selected && <span className="h-2.5 w-2.5 rounded-full bg-[#212123]" />}
        </span>
      </div>

      {selected && method.account && (
        <div className="mt-3 rounded-[8px] bg-[#F5F5F5] px-4 py-3">
          <p className="text-[10px] text-[#656565]">Account holder name</p>
          <p className="text-[14px] font-semibold text-[#212123]">{method.account.holder}</p>
          <p className="mt-2 text-[10px] text-[#656565]">Account number</p>
          <p className="break-all text-[14px] text-[#212123]">{method.account.number}</p>
          {method.account.iban && (
            <>
              <p className="mt-2 text-[10px] text-[#656565]">IBAN</p>
              <p className="break-all text-[14px] text-[#212123]">{method.account.iban}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// Form
// ─────────────────────────────────────────────────────────────

type Errors = Partial<Record<"chassis" | "method" | "receipt", string>>

// ── Field rules ───────────────────────────────────────────────
const CHASSIS_MIN = 6
const CHASSIS_MAX = 25
const NOTE_MAX = 500
const RECEIPT_MAX_BYTES = 5 * 1024 * 1024
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"]

// Chassis / frame numbers (e.g. GGH30-0033809, or a 17-character VIN): capital
// letters, digits and hyphens only.
const sanitizeChassis = (v: string) =>
  v.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, CHASSIS_MAX)

function chassisError(value: string): string | undefined {
  const v = value.trim()
  if (!v) return "Please enter the chassis number."
  if (v.length < CHASSIS_MIN) return `Chassis number is too short — at least ${CHASSIS_MIN} characters.`
  if (!/^[A-Z0-9][A-Z0-9-]*$/.test(v)) return "Use only letters, numbers and hyphens."
  return undefined
}

function receiptFileError(file: File): string | undefined {
  if (!RECEIPT_TYPES.includes(file.type)) return "Please attach a JPG, PNG, WEBP or PDF file."
  if (file.size > RECEIPT_MAX_BYTES) return "That file is too large — the receipt must be under 5 MB."
  return undefined
}

function VerificationForm() {
  const { user, isAuthenticated } = useAuthStore()
  const [chassis, setChassis] = useState("")
  const [typeValue, setTypeValue] = useState(VERIFICATION_TYPES[1].value)
  const [note, setNote] = useState("")
  const [methodValue, setMethodValue] = useState("")
  const [receipt, setReceipt] = useState<File | null>(null)
  // Errors show once a field was touched or Submit was pressed, and clear as
  // soon as the value is fixed.
  const [attempted, setAttempted] = useState(false)
  const [chassisTouched, setChassisTouched] = useState(false)
  const [receiptError, setReceiptError] = useState<string | undefined>()
  const [submitting, setSubmitting] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  // Shown after a request goes through, so the visitor knows it worked.
  const [submitted, setSubmitted] = useState<{ chassis: string; total: number } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const { data: options, isLoading: methodsLoading, isError: methodsError } = usePaymentOptions()
  const paymentMethods: PaymentMethod[] = (options?.modes ?? []).map((m) => ({
    value: m.name,
    name: m.name,
    logo: modeLogo(m.name) ?? null,
    account: m.title || m.account || m.iban ? { holder: m.title || "-", number: m.account || "-", iban: m.iban } : undefined,
  }))

  const type = VERIFICATION_TYPES.find((t) => t.value === typeValue) ?? VERIFICATION_TYPES[0]
  const total = sumOf(type)
  const errors: Errors = {
    chassis: attempted || chassisTouched ? chassisError(chassis) : undefined,
    method: attempted && !methodValue ? "Please choose a payment method." : undefined,
    receipt: receiptError ?? (attempted && !receipt ? "Please attach your payment receipt." : undefined),
  }
  // Everything required is filled in: the Submit button lights up.
  const isComplete = !chassisError(chassis) && !!methodValue && !!receipt && !receiptError

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return

    setAttempted(true)
    if (chassisError(chassis) || !methodValue || !receipt || receiptError) return

    if (!isAuthenticated) {
      setShowLogin(true)
      return
    }

    setSubmitting(true)
    try {
      const receiptUrl = await uploadReceipt(receipt as File)
      await submitRequest({
        user: user?.email ?? "",
        chassis: chassis.trim().toUpperCase(),
        type: type.value,
        note: note.trim(),
        method: methodValue,
        total,
        receiptUrl,
      })
      toast.success("Payment submitted — your verification request has been received.")
      // Empty the form, go back to the top, and confirm with a message.
      setSubmitted({ chassis: chassis.trim().toUpperCase(), total })
      setChassis("")
      setTypeValue(VERIFICATION_TYPES[1].value)
      setNote("")
      setMethodValue("")
      setReceipt(null)
      setAttempted(false)
      setChassisTouched(false)
      setReceiptError(undefined)
      if (fileRef.current) fileRef.current.value = ""
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="bg-white px-4 pb-14 sm:pb-16 md:pb-20">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="mx-auto max-w-none rounded-[20px] lg:w-[76%] bg-[#EDEEF0] px-5 py-8 sm:px-8 sm:py-10 md:px-[49px] md:py-[48px]"
      >
        <h2 className="text-center text-[22px] font-medium text-[#212123] sm:text-[24px]">
          Auction Sheet Verification Form
        </h2>

        <div className="mx-auto mt-8 max-w-[520px] space-y-5">
          <div>
            <FieldLabel required>Chassis Number</FieldLabel>
            <input
              value={chassis}
              onChange={(e) => setChassis(sanitizeChassis(e.target.value))}
              onBlur={() => setChassisTouched(true)}
              maxLength={CHASSIS_MAX}
              autoComplete="off"
              spellCheck={false}
              placeholder="e.g. GGH30-0033809"
              aria-invalid={!!errors.chassis}
              className={`${fieldBase} h-[38px] px-4 uppercase ${errors.chassis ? "!border-red-500" : ""}`}
            />
            <div className="mt-1 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <FieldError message={errors.chassis} />
              </div>
              <span className="mt-1 shrink-0 text-[11px] text-[#9898A2]">{chassis.length}/{CHASSIS_MAX}</span>
            </div>
          </div>

          <div>
            <FieldLabel required>Verification Type</FieldLabel>
            <VerificationTypeSelect value={typeValue} onChange={setTypeValue} />
          </div>

          <div>
            <FieldLabel>Verification Note / Special Request</FieldLabel>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
              maxLength={NOTE_MAX}
              placeholder="Your message"
              rows={4}
              className={`${fieldBase} resize-none px-4 py-2.5`}
            />
            <p className="mt-1 text-right text-[11px] text-[#9898A2]">{note.length}/{NOTE_MAX}</p>
          </div>
        </div>

        <h2 className="mt-12 text-center text-[22px] font-medium text-[#212123] sm:text-[24px]">
          Payment Details
        </h2>

        <div className="mx-auto mt-6 max-w-[520px]">
          <div className="rounded-[4px] bg-[#F4F4F5] p-4">
            <div className="space-y-2 px-1">
              {type.lines.map((l) => (
                <div key={l.label} className="flex items-center gap-3 text-[13px] text-[#656565]">
                  <span className="shrink-0">{l.label}</span>
                  <span className="h-px flex-1 bg-[#D8D8D8]" />
                  <span className="shrink-0">{l.amount.toLocaleString()}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-end justify-between gap-3 rounded-[6px] bg-white p-3">
              <div className="max-w-[200px]">
                <p className="text-[9px] font-medium text-[#212123]">(Note)</p>
                <p className="text-[9px] leading-snug text-[#656565]">{PAYMENT_NOTE}</p>
              </div>
              <p className="shrink-0 text-[12px] font-semibold text-[#656565]">
                Total ={" "}
                <span className="text-[13px] text-[#F0652E]">{total.toLocaleString()}</span>
              </p>
            </div>
          </div>

          <div className="mt-8">
            <FieldLabel required>Payment Method</FieldLabel>
            {methodsLoading && (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-[56px] animate-pulse rounded-[10px] bg-white" />
                ))}
              </div>
            )}
            {methodsError && (
              <p className="rounded-[10px] bg-white px-4 py-3 text-[13px] text-red-600">
                Couldn't load the payment methods. Please refresh the page.
              </p>
            )}
            {!methodsLoading && !methodsError && paymentMethods.length === 0 && (
              <p className="rounded-[10px] bg-white px-4 py-3 text-[13px] text-[#656565]">
                No payment methods are available right now.
              </p>
            )}
            <div role="radiogroup" className="space-y-3">
              {paymentMethods.map((m) => (
                <PaymentMethodCard
                  key={m.value}
                  method={m}
                  selected={methodValue === m.value}
                  onSelect={() => setMethodValue(m.value)}
                />
              ))}
            </div>
            <FieldError message={errors.method} />
          </div>

          <div className="mt-8">
            <FieldLabel required>Attach Payment receipt</FieldLabel>
            <div className={`${fieldBase} flex h-[38px] items-center justify-between gap-3 py-0 pl-4 pr-1`}>
              <span className={`truncate text-[14px] ${receipt ? "text-[#212123]" : "text-[#656565]"}`}>
                {receipt ? receipt.name : "Attach your payment receipt"}
              </span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={`flex h-[28px] shrink-0 items-center gap-1.5 rounded-[6px] px-4 text-[14px] text-white transition-colors ${
                  receipt ? "bg-[#FC7844] hover:bg-[#e86a35]" : "bg-[#9B9CA3] hover:bg-[#868790]"
                }`}
              >
                {receipt ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {receipt ? "Attached" : "Attach"}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  if (!file) return
                  const problem = receiptFileError(file)
                  setReceiptError(problem)
                  if (problem) {
                    setReceipt(null)
                    e.target.value = ""
                  } else {
                    setReceipt(file)
                  }
                }}
              />
            </div>
            <FieldError message={errors.receipt} />
          </div>

          <div className="mt-8 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className={`h-[32px] rounded-[6px] px-5 text-[14px] text-white transition-colors disabled:opacity-60 ${
                isComplete ? "bg-[#FC7844] hover:bg-[#e86a35]" : "bg-[#656565] hover:bg-[#212123]"
              }`}
            >
              {submitting ? "Submitting…" : "Submit Request"}
            </button>
          </div>
        </div>
      </form>

      {showLogin && (
        <AuthDialog
          onClose={() => setShowLogin(false)}
          loginImage={LOGIN_IMAGE_URL}
          redirectTo="/auction-sheet/verify"
        />
      )}

      {submitted && (
        <SubmittedDialog
          chassis={submitted.chassis}
          total={submitted.total}
          onClose={() => setSubmitted(null)}
        />
      )}
    </section>
  )
}

// "It worked" popup shown after the form is submitted.
function SubmittedDialog({
  chassis,
  total,
  onClose,
}: {
  chassis: string
  total: number
  onClose: () => void
}) {
  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[440px] rounded-2xl bg-white p-7 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#E8F8EE]">
          <Check className="h-8 w-8 text-[#22C55E]" strokeWidth={3} />
        </span>
        <h3 className="mt-5 text-[22px] font-semibold text-[#212123]">Payment Submitted Successfully</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-[#656565]">
          We have received your payment receipt of{" "}
          <span className="font-semibold text-[#212123]">
            {CURRENCY} {total.toLocaleString()}
          </span>{" "}
          for chassis number <span className="font-semibold text-[#212123]">{chassis}</span>. Our team will verify your
          auction sheet and get back to you soon.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 h-[42px] w-full rounded-[8px] bg-[#FC7844] text-[16px] font-medium text-white hover:bg-[#e86a35]"
        >
          Done
        </button>
      </div>
    </div>,
    document.body
  )
}

// ─────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────

export default function AuctionSheetVerification() {
  return (
    <main className="min-h-screen bg-white">
      <section className="bg-white px-4 pb-12 pt-24 sm:pb-14 sm:pt-28 md:pb-16">
        <div className="mx-auto max-w-none lg:w-[76%]">
          <img
            src={BANNER_URL}
            alt="Authentic Auction Sheet Verification"
            className="block w-full rounded-2xl object-cover"
          />
        </div>
      </section>

      <VerificationForm />
      <StatisticsSection />
      <CTASection />
    </main>
  )
}
