import { useState } from "react"
import toast from "react-hot-toast"
import { useCountries } from "@/api/frappe-rest-api"
import { uploadPhoto, useAuctioneerProfile, useLoginHistory, useUpdateProfile, type ProfileChanges } from "@/api/auctioneerProfile"
import { Modal } from "@/pages/auction/BidDialogs"
import { Card, CardTitle, Donut, INPUT, InfoRows, PlainRow, ProfileAvatar, SummaryPanel, SummaryRow, type EditControls } from "@/components/profile/ProfileParts"
import { DASH, textOr } from "@/lib/auctionFormat"
import {
  E164_MAX_DIGITS,
  EMAIL_REGEX,
  FULL_NAME_REGEX,
  MAX_CODE_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_FULL_NAME_LENGTH,
  canonical,
  inList,
  isValidPhone,
  phoneMessage,
  sanitizePhoneInput,
} from "@/lib/profileValidation"

// Built the same way as the Auction User's profile page: each card turns into a form in place when its edit icon
// is pressed (Cancel / Save appear in the card title), and the picture is changed with the camera button.
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string
const TOAST = { duration: 2500 }
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// "2025-01-15" -> "Jan 2025"
const monthYear = (iso: string) => {
  const [y, m] = iso.slice(0, 10).split("-").map(Number)
  return y && m ? `${MONTHS[m - 1]} ${y}` : DASH
}

// "2026-11-12 10:30:00" -> "Nov 12, 2026, 10:30"
const when = (s: string) => {
  const [d, t = ""] = s.split(/[ T]/)
  const [y, m, day] = d.split("-").map(Number)
  return y && m ? `${MONTHS[m - 1]} ${day}, ${y}${t ? `, ${t.slice(0, 5)}` : ""}` : DASH
}

// "(Last changed 30 days ago)"
const changedAgo = (iso: string) => {
  if (!iso) return DASH
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number)
  const days = Math.floor((Date.now() - new Date(y, m - 1, d).getTime()) / 86400000)
  if (days <= 0) return "(Last changed today)"
  return `(Last changed ${days} ${days === 1 ? "day" : "days"} ago)`
}

function LoginHistoryDialog({ onClose }: { onClose: () => void }) {
  const history = useLoginHistory(true)
  return (
    <Modal label="Login history" title="Login history" onClose={onClose} className="max-w-[440px]">
      {history.isLoading ? (
        <p className="py-6 text-center text-[14px] text-[#9898a2]">Loading…</p>
      ) : history.isError ? (
        <p className="py-6 text-center text-[14px] text-[#ff383c]">{(history.error as Error).message}</p>
      ) : (history.data ?? []).length === 0 ? (
        <p className="py-6 text-center text-[14px] text-[#9898a2]">No sign-ins have been recorded yet.</p>
      ) : (
        <ul className="divide-y divide-[#ececec]">
          {history.data!.map((l, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-[10px] text-[14px]">
              <span className="text-[#212123]">{when(l.at)}</span>
              <span className="text-[#767676]">{l.ip || DASH}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

const PHONE_KEYS = ["mobile_number", "office_tel", "office_fax"]

type Section = "name" | "personal" | "shipping"
type Drafts = Partial<Record<Section, Record<string, string>>>

export default function AuctioneerProfile() {
  const [drafts, setDrafts] = useState<Drafts>({})
  const [saving, setSaving] = useState<Section | null>(null)
  const [uploading, setUploading] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  const query = useAuctioneerProfile()
  const save = useUpdateProfile("Your profile was saved")
  const photo = useUpdateProfile("Your picture was updated")
  const countries = useCountries()
  const countryNames = (countries.data ?? []).map((x) => x.name)
  const p = query.data

  // ── Editing in place ───────────────────────────────────────────────────
  const current: Record<Section, Record<string, string>> = {
    name: { full_name: p?.full_name ?? "", joining_date: p?.joining_date ?? "" },
    personal: { employee_code: p?.employee_code ?? "", country: p?.country ?? "", mobile_number: p?.mobile_number ?? "", office_tel: p?.office_tel ?? "" },
    shipping: { port: p?.port ?? "", email: p?.email ?? "", office_fax: p?.office_fax ?? "", designation: p?.designation ?? "" },
  }
  const value = (s: Section, k: string) => drafts[s]?.[k] ?? current[s][k] ?? ""
  const change = (s: Section) => (k: string, v: string) => setDrafts((d) => ({ ...d, [s]: { ...(d[s] ?? current[s]), [k]: v } }))
  const controls = (s: Section, job: () => ProfileChanges | string): EditControls => ({
    editing: !!drafts[s],
    saving: saving === s,
    // a number saved with dashes or brackets is tidied when editing starts, so the phone rules accept it
    onEdit: p ? () => setDrafts((d) => ({ ...d, [s]: Object.fromEntries(Object.entries(current[s]).map(([k, v]) => [k, PHONE_KEYS.includes(k) ? sanitizePhoneInput(v) : v])) })) : undefined,
    onCancel: () => setDrafts((d) => ({ ...d, [s]: undefined })),
    onSave: () => {
      const result = job()
      if (typeof result === "string") return void toast.error(result, TOAST)
      setSaving(s)
      save.mutate(result, {
        onSuccess: () => setDrafts((d) => ({ ...d, [s]: undefined })),
        onSettled: () => setSaving(null),
      })
    },
  })

  const nameControls = controls("name", () => {
    const name = value("name", "full_name").trim()
    if (!name) return "Please enter your name."
    if (!FULL_NAME_REGEX.test(name)) return "Full name must be 2–100 characters and contain only letters, spaces, hyphens, or apostrophes."
    const joined = value("name", "joining_date")
    if (joined && !/^\d{4}-\d{2}-\d{2}$/.test(joined)) return "Please choose a valid joining date."
    return { full_name: name, joining_date: joined }
  })

  const personalControls = controls("personal", () => {
    const code = value("personal", "employee_code").trim()
    const country = value("personal", "country")
    const mobile = value("personal", "mobile_number")
    const tel = value("personal", "office_tel")
    if (code.length > MAX_CODE_LENGTH) return `Employee code must be ${MAX_CODE_LENGTH} characters or fewer.`
    if (countryNames.length > 0 && !inList(country, countryNames)) return "Please choose a country from the list."
    if (!isValidPhone(mobile)) return phoneMessage("Mobile number")
    if (!isValidPhone(tel)) return phoneMessage("Office tel")
    return { employee_code: code, country: canonical(country, countryNames) || country.trim(), mobile_number: mobile.trim(), office_tel: tel.trim() }
  })

  const shippingControls = controls("shipping", () => {
    const port = value("shipping", "port").trim()
    const email = value("shipping", "email").trim()
    const fax = value("shipping", "office_fax")
    const designation = value("shipping", "designation").trim()
    if (port.length > 60) return "Port must be 60 characters or fewer."
    if (!email) return "Please enter your email."
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(email)) return "Enter a valid email address."
    if (!isValidPhone(fax)) return phoneMessage("Office fax")
    if (designation.length > 100) return "Designation must be 100 characters or fewer."
    return { port, email, office_fax: fax.trim(), designation }
  })

  const pickPhoto = async (file: File) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return void toast.error(`"${file.name}" can't be used. Please upload a JPG, PNG or WebP picture.`, TOAST)
    if (file.size === 0) return void toast.error(`"${file.name}" looks empty. Please choose a different file.`, TOAST)
    if (file.size > 5 * 1024 * 1024) return void toast.error(`"${file.name}" is over 5 MB. Please choose a smaller picture.`, TOAST)
    setUploading(true)
    try {
      photo.mutate({ image: await uploadPhoto(file) })
    } catch (e) {
      toast.error((e as Error).message, TOAST)
    } finally {
      setUploading(false)
    }
  }

  const imageUrl = p?.image ? (p.image.startsWith("http") ? p.image : `${BASE_URL}${p.image}`) : ""
  const last = p?.security.last_login
  const nameEditing = !!drafts.name

  return (
    <div className="mx-auto w-full max-w-none space-y-4 pb-4">
      <div>
        <h1 className="text-[24px] font-medium leading-tight text-[#212529] sm:text-[24px]">My Profile</h1>
        <p className="mt-[6px] text-[16px] text-[#9898a2] sm:text-[18px]">Manage vehicle auction outcomes</p>
      </div>

      {query.isError && <p className="rounded-2xl border border-red-200 bg-red-50 p-3 text-[13px] text-red-600">{(query.error as Error).message}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          {/* My Profile */}
          <Card>
            <CardTitle title="My Profile" {...nameControls} />
            <div className="flex flex-col items-center">
              <ProfileAvatar src={imageUrl} name={p?.full_name ?? ""} busy={uploading || photo.isPending} disabled={!p} onPick={pickPhoto} />
              <SummaryPanel>
                <SummaryRow label="Agent Name">
                  {nameEditing ? (
                    <input
                      value={value("name", "full_name")}
                      aria-label="Agent Name"
                      maxLength={MAX_FULL_NAME_LENGTH}
                      onChange={(e) => change("name")("full_name", e.target.value)}
                      className={`${INPUT} w-full sm:w-[260px]`}
                    />
                  ) : (
                    textOr(p?.full_name)
                  )}
                </SummaryRow>
                <SummaryRow label="Joining Date:">
                  {nameEditing ? (
                    <input
                      type="date"
                      value={value("name", "joining_date")}
                      aria-label="Joining Date"
                      onChange={(e) => change("name")("joining_date", e.target.value)}
                      className={`${INPUT} w-full sm:w-[260px]`}
                    />
                  ) : p?.joining_date ? (
                    monthYear(p.joining_date)
                  ) : (
                    DASH
                  )}
                </SummaryRow>
              </SummaryPanel>
            </div>

            <div className="mt-7">
              <h3 className="mb-4 text-base font-semibold text-black sm:text-[18px]">Security &amp; Login</h3>
              <div className="space-y-4">
                <PlainRow label="Password">{p ? changedAgo(p.security.password_changed_on) : DASH}</PlainRow>
                <PlainRow label="Recent Logins">{last ? `${when(last.at)}${last.ip ? `, ${last.ip}` : ""}` : DASH}</PlainRow>
                <button type="button" onClick={() => setHistoryOpen(true)} className="-mx-2 flex w-[calc(100%+16px)] items-center justify-between gap-4 rounded-lg px-2 py-1 text-left transition-colors hover:bg-gray-50">
                  <span className="text-base text-black sm:text-[18px]">Login History</span>
                  <span className="text-sm text-orange-500 sm:text-[16px]">View</span>
                </button>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardTitle title="Personal Information" {...personalControls} />
            <InfoRows
              editing={personalControls.editing}
              onChange={change("personal")}
              rows={[
                { key: "employee_code", label: "Employee Code", value: value("personal", "employee_code"), kind: "text", max: MAX_CODE_LENGTH },
                { key: "country", label: "Country", value: value("personal", "country"), kind: "list", options: countryNames },
                { key: "mobile_number", label: "Mobile Number", value: value("personal", "mobile_number"), kind: "phone", max: E164_MAX_DIGITS + 1 },
                { key: "office_tel", label: "Office Tel", value: value("personal", "office_tel"), kind: "phone", max: E164_MAX_DIGITS + 1 },
              ]}
            />
          </Card>

          <Card>
            <CardTitle title="Shipping & Address Information" {...shippingControls} />
            <InfoRows
              editing={shippingControls.editing}
              onChange={change("shipping")}
              rows={[
                { key: "port", label: "Port", value: value("shipping", "port"), kind: "text", max: 60 },
                { key: "email", label: "Your Email", value: value("shipping", "email"), kind: "email", max: MAX_EMAIL_LENGTH },
                { key: "office_fax", label: "Office Fax", value: value("shipping", "office_fax"), kind: "phone", max: E164_MAX_DIGITS + 1 },
                { key: "designation", label: "Designation", value: value("shipping", "designation"), kind: "text", max: 100 },
              ]}
            />
          </Card>

          <Card>
            <h3 className="mb-4 text-base font-semibold text-black sm:text-[18px]">Complete Your Profile</h3>
            <div className="flex justify-center py-6">
              <Donut value={p?.completion ?? 0} />
            </div>
          </Card>
        </div>
      </div>

      {historyOpen && <LoginHistoryDialog onClose={() => setHistoryOpen(false)} />}
    </div>
  )
}
