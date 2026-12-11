import { useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import toast from "react-hot-toast"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { authGet, authPost, getCsrfToken, getStoredSid } from "@/api/auth"
import { getPorts, useCountries } from "@/api/frappe-rest-api"
import { DASH, textOr } from "@/lib/auctionFormat"
import { Card, CardTitle, Donut, INPUT, InfoRows, PlainRow, ProfileAvatar, SummaryPanel, SummaryRow, Switch, type EditControls } from "@/components/profile/ProfileParts"
import {
  E164_MAX_DIGITS,
  EMAIL_REGEX,
  FULL_NAME_REGEX,
  MAX_CODE_LENGTH,
  MAX_COMPANY_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_FULL_NAME_LENGTH,
  canonical,
  inList,
  isValidPhone,
  phoneMessage,
} from "@/lib/profileValidation"
import AuctionGeneralPurchase from "./AuctionGeneralPurchase"
import AuctionAccountSummary from "./AuctionAccountSummary"
import AccountHeader from "@/components/profile/AccountHeader"

// An importer (Auction User) keeps the same profile record as a seller: the Saler Profile (name, picture, port,
// company, e-mail). The importer-only details (country, customer code, contacts, …) live in the Importer Profile.
// Each card turns into a form in place when its edit icon is pressed.
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string
const TOAST = { duration: 2500 }
const PROFILE_KEY = ["saler-profile"]
const IMPORTER_DOCTYPE = "Importer Profile"

interface Profile {
  name: string
  user: string
  doctype?: string
  creation?: string
  image: string | null
  full_name: string
  company: string
  email: string
  phone: string
  whatsapp: string
  date_of_birth: string
  nationality: string
  default_port: string
  shipping_address: string
  billing_address: string
  preffered_shipping_route: string
  verification: string | number | null
  time_zone: string
  hide_identity?: number | boolean
  country?: string | null
}

interface ImporterDoc {
  name: string
  country?: string | null
  customer_code?: string | null
  sales_direct_contact?: string | null
  current_ttb?: string | number | null
  office_tel?: string | null
  office_fax?: string | null
  sales_representative?: string | null
}

// ── Calls ────────────────────────────────────────────────────────────────
const headers = () => {
  const sid = getStoredSid()
  return { "Content-Type": "application/json", "X-Frappe-CSRF-Token": getCsrfToken(), ...(sid ? { "X-Frappe-Session-Id": sid } : {}) }
}

// The most readable message in a failed Frappe response.
async function failure(res: Response, fallback: string): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { message?: string; _server_messages?: string }
  if (typeof body._server_messages === "string") {
    try {
      const first = JSON.parse((JSON.parse(body._server_messages) as string[])[0]) as { message?: string }
      const text = first.message?.replace(/<[^>]*>/g, "").trim()
      if (text) return new Error(text)
    } catch {
      /* use the fallback below */
    }
  }
  return new Error(typeof body.message === "string" && body.message ? body.message : fallback)
}

async function updateProfile(doctype: string, name: string, payload: Record<string, unknown>) {
  const res = await fetch(`${BASE_URL}/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, {
    method: "PUT",
    credentials: "include",
    headers: headers(),
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw await failure(res, "We couldn't save that. Please try again.")
}

async function uploadImage(file: File, doctype: string, name: string): Promise<string> {
  const sid = getStoredSid()
  const body = new FormData()
  body.append("file", file)
  body.append("is_private", "0")
  body.append("doctype", doctype)
  body.append("docname", name)
  body.append("fieldname", "image")
  const res = await fetch(`${BASE_URL}/api/method/upload_file`, {
    method: "POST",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken(), ...(sid ? { "X-Frappe-Session-Id": sid } : {}) },
    body,
  })
  if (!res.ok) throw new Error("The picture couldn't be uploaded. Please try a smaller file.")
  const url = ((await res.json()) as { message?: { file_url?: string } }).message?.file_url
  if (!url) throw new Error("The picture couldn't be uploaded. Please try again.")
  return url
}

async function fetchLastLoginIp(user: string): Promise<string | null> {
  const url =
    `${BASE_URL}/api/resource/Activity Log?fields=${encodeURIComponent(JSON.stringify(["ip_address"]))}` +
    `&filters=${encodeURIComponent(JSON.stringify([["status", "=", "Success"], ["operation", "=", "Login"], ["user", "=", user]]))}` +
    `&order_by=${encodeURIComponent("creation desc")}&limit_page_length=1`
  const res = await fetch(url, { credentials: "include", headers: headers() })
  if (!res.ok) return null
  return (((await res.json()) as { data?: { ip_address: string | null }[] }).data ?? [])[0]?.ip_address ?? null
}

// The importer's own record, if they have one yet.
async function fetchImporter(user: string): Promise<ImporterDoc | null> {
  const url =
    `${BASE_URL}/api/resource/${encodeURIComponent(IMPORTER_DOCTYPE)}?fields=${encodeURIComponent(JSON.stringify(["*"]))}` +
    `&filters=${encodeURIComponent(JSON.stringify([["user", "=", user]]))}&limit_page_length=1`
  const res = await fetch(url, { credentials: "include", headers: headers() })
  if (!res.ok) throw await failure(res, "We couldn't load your importer details.")
  return (((await res.json()) as { data?: ImporterDoc[] }).data ?? [])[0] ?? null
}

async function saveImporter(existing: ImporterDoc | null, user: string, payload: Record<string, unknown>) {
  if (existing) return updateProfile(IMPORTER_DOCTYPE, existing.name, payload)
  const res = await fetch(`${BASE_URL}/api/resource/${encodeURIComponent(IMPORTER_DOCTYPE)}`, {
    method: "POST",
    credentials: "include",
    headers: headers(),
    body: JSON.stringify({ user, ...payload }),
  })
  if (!res.ok) throw await failure(res, "We couldn't save that. Please try again.")
}

const completion = (p: Profile) => {
  const fields: (keyof Profile)[] = ["full_name", "email", "phone", "date_of_birth", "nationality", "default_port", "shipping_address", "billing_address", "image", "time_zone", "company"]
  return Math.round((fields.filter((f) => String(p[f] ?? "").trim() !== "").length / fields.length) * 100)
}

// a stored 0 or empty value means "not filled in"
const plain = (v: string | number | null | undefined) => (v === null || v === undefined || v === 0 || v === "0" ? "" : String(v))

type Section = "name" | "personal" | "shipping"
type Drafts = Partial<Record<Section, Record<string, string>>>

interface SaveJob {
  section: Section
  profile?: Record<string, unknown> // goes to the Saler Profile
  importer?: Record<string, unknown> // goes to the Importer Profile
  newEmail?: string // checked for duplicates before saving
}

export default function AuctionProfileSettings() {
  const qc = useQueryClient()
  const personalRef = useRef<HTMLDivElement>(null)
  const [drafts, setDrafts] = useState<Drafts>({})
  const [params, setParams] = useSearchParams()
  const first = params.get("view")
  // the address is the single source of truth, so every link and tab on this page always shows what the URL says
  const view: "profile" | "summary" | "purchase" = first === "summary" || first === "purchase" ? first : "profile"

  const profile = useQuery({
    queryKey: PROFILE_KEY,
    queryFn: () => authGet<Profile>("/api/method/cars_on_ship.api.get_my_profile"),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const p = profile.data
  const doctype = p?.doctype || "Saler Profile"
  const importer = useQuery({ queryKey: ["importer-profile", p?.user], queryFn: () => fetchImporter(p!.user), enabled: !!p?.user, retry: false })
  const imp = importer.data ?? null
  const lastLogin = useQuery({ queryKey: ["last-login-ip", p?.user], queryFn: () => fetchLastLoginIp(p!.user), enabled: !!p?.user, staleTime: 5 * 60 * 1000 })
  const ports = useQuery({ queryKey: ["options", "ports", "all"], queryFn: () => getPorts(), staleTime: Infinity })
  const countries = useCountries()
  const portNames = (ports.data ?? []).map((x) => x.name)
  const countryNames = (countries.data ?? []).map((x) => x.name)

  const save = useMutation({
    mutationFn: async (job: SaveJob) => {
      if (job.newEmail) await authPost("/api/method/cars_on_ship.authentication.check_email_available", { email: job.newEmail })
      if (job.profile) await updateProfile(doctype, p!.name, job.profile)
      if (job.importer) await saveImporter(imp, p!.user, job.importer)
    },
    onSuccess: (_d, job) => {
      setDrafts((d) => ({ ...d, [job.section]: undefined }))
      if (job.profile) {
        qc.invalidateQueries({ queryKey: PROFILE_KEY })
        qc.invalidateQueries({ queryKey: ["profile-snippet"] })
        qc.invalidateQueries({ queryKey: ["profile-country"] }) // a new country changes the currency prices are shown in
      }
      if (job.importer) qc.invalidateQueries({ queryKey: ["importer-profile", p?.user] })
      toast.success("Your profile was saved", TOAST)
    },
    onError: (e: Error) => toast.error(e.message, TOAST),
  })

  const identity = useMutation({
    mutationFn: (hidden: boolean) => updateProfile(doctype, p!.name, { hide_identity: hidden ? 1 : 0 }),
    onMutate: async (hidden) => {
      await qc.cancelQueries({ queryKey: PROFILE_KEY })
      const before = qc.getQueryData<Profile>(PROFILE_KEY)
      if (before) qc.setQueryData<Profile>(PROFILE_KEY, { ...before, hide_identity: hidden ? 1 : 0 })
      return { before }
    },
    onError: (e: Error, _h, ctx) => {
      if (ctx?.before) qc.setQueryData(PROFILE_KEY, ctx.before)
      toast.error(e.message, TOAST)
    },
    onSuccess: (_d, hidden) => toast.success(hidden ? "Your identity is now hidden" : "Your identity is now visible", TOAST),
  })

  const photo = useMutation({
    mutationFn: async (file: File) => {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error(`"${file.name}" can't be used. Please upload a JPG, PNG or WebP picture.`)
      if (file.size === 0) throw new Error(`"${file.name}" looks empty. Please choose a different file.`)
      if (file.size > 5 * 1024 * 1024) throw new Error(`"${file.name}" is over 5 MB. Please choose a smaller picture.`)
      await updateProfile(doctype, p!.name, { image: await uploadImage(file, doctype, p!.name) })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: PROFILE_KEY })
      qc.invalidateQueries({ queryKey: ["profile-snippet"] })
      toast.success("Your picture was updated", TOAST)
    },
    onError: (e: Error) => toast.error(e.message, TOAST),
  })

  // ── Editing in place ───────────────────────────────────────────────────
  const imported = (k: keyof ImporterDoc) => plain(imp?.[k])
  const current: Record<Section, Record<string, string>> = {
    name: { full_name: p?.full_name ?? "" },
    personal: { customer_code: imported("customer_code"), country: plain(p?.country) || imported("country"), sales_direct_contact: imported("sales_direct_contact"), office_tel: imported("office_tel") },
    shipping: { default_port: p?.default_port ?? "", email: p?.email ?? "", office_fax: imported("office_fax"), current_ttb: imported("current_ttb"), sales_representative: imported("sales_representative"), company: p?.company ?? "" },
  }
  const value = (s: Section, k: string) => drafts[s]?.[k] ?? current[s][k] ?? ""
  const change = (s: Section) => (k: string, v: string) => setDrafts((d) => ({ ...d, [s]: { ...(d[s] ?? current[s]), [k]: v } }))
  const controls = (s: Section, job: () => SaveJob | string): EditControls => ({
    editing: !!drafts[s],
    saving: save.isPending && save.variables?.section === s,
    onEdit: p && !importer.isLoading ? () => setDrafts((d) => ({ ...d, [s]: { ...current[s] } })) : undefined,
    onCancel: () => setDrafts((d) => ({ ...d, [s]: undefined })),
    onSave: () => {
      const result = job()
      if (typeof result === "string") return void toast.error(result, TOAST)
      save.mutate(result)
    },
  })
  const blank = (v: string) => v.trim() || null
  // the importer record can't be written until we know whether one exists
  const importerReady = () => (importer.isError ? "We couldn't load your importer details. Please refresh the page." : null)

  const nameControls = controls("name", () => {
    const name = value("name", "full_name").trim()
    if (!name) return "Please enter your name."
    if (!FULL_NAME_REGEX.test(name)) return "Full name must be 2–100 characters and contain only letters, spaces, hyphens, or apostrophes."
    return { section: "name", profile: { full_name: name } }
  })

  const personalControls = controls("personal", () => {
    const code = value("personal", "customer_code").trim()
    const country = value("personal", "country")
    const direct = value("personal", "sales_direct_contact")
    const tel = value("personal", "office_tel")
    if (code.length > MAX_CODE_LENGTH) return `Customer code must be ${MAX_CODE_LENGTH} characters or fewer.`
    if (!inList(country, countryNames)) return "Please choose a country from the list."
    if (!isValidPhone(direct)) return phoneMessage("Sales direct contact")
    if (!isValidPhone(tel)) return phoneMessage("Office tel")
    const notReady = importerReady()
    if (notReady) return notReady
    return {
      section: "personal",
      // the profile keeps the country (it decides the currency prices are shown in); the importer record keeps its copy
      profile: { country: blank(canonical(country, countryNames)) },
      importer: { customer_code: blank(code), country: blank(canonical(country, countryNames)), sales_direct_contact: blank(direct), office_tel: blank(tel) },
    }
  })

  const shippingControls = controls("shipping", () => {
    const port = value("shipping", "default_port")
    const email = value("shipping", "email").trim()
    const fax = value("shipping", "office_fax")
    const company = value("shipping", "company").trim()
    const ttb = value("shipping", "current_ttb").trim()
    const rep = value("shipping", "sales_representative").trim()
    if (!inList(port, portNames)) return "Please choose a port from the suggestions list."
    if (!email) return "Please enter your sales email."
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(email)) return "Enter a valid email address."
    if (!isValidPhone(fax)) return phoneMessage("Office fax")
    if (ttb && (!/^\d+(\.\d{1,4})?$/.test(ttb) || Number(ttb) <= 0)) return "Current TTB must be a number greater than 0, e.g. 150.25."
    if (rep.length > MAX_FULL_NAME_LENGTH) return `Sales representative must be ${MAX_FULL_NAME_LENGTH} characters or fewer.`
    if (company.length > MAX_COMPANY_LENGTH) return `Company name must be ${MAX_COMPANY_LENGTH} characters or fewer.`
    const notReady = importerReady()
    if (notReady) return notReady
    return {
      section: "shipping",
      newEmail: email.toLowerCase() !== (p?.email ?? "").toLowerCase() ? email : undefined,
      profile: { default_port: blank(canonical(port, portNames)), email, company: blank(company) },
      importer: { office_fax: blank(fax), current_ttb: ttb ? Number(ttb) : null, sales_representative: blank(rep) },
    }
  })

  const imageUrl = p?.image ? (p.image.startsWith("http") ? p.image : `${BASE_URL}${p.image}`) : ""
  const since = p?.creation ? new Date(p.creation).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : DASH
  const verified = p?.verification === 1 || String(p?.verification ?? "").toLowerCase() === "verified" ? "Verified" : textOr(p?.verification && String(p.verification) !== "0" ? String(p.verification) : "")
  const nameEditing = !!drafts.name

  return (
    <div className="mx-auto w-full max-w-none space-y-[12px]">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">{view === "profile" ? "Profile and Settings" : "Account Summary"}</h1>

      <AccountHeader
        active={view}
        onSelect={(tab) => {
          if (tab === "profile") setParams({}, { replace: false })
          else setParams({ view: tab })
          if (tab === "profile") setTimeout(() => personalRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 0)
        }}
      />

      {profile.isError && <p className="rounded-[14px] bg-white px-6 py-8 text-[14px] text-[#ff2d55]">{(profile.error as Error).message}</p>}
      {importer.isError && <p className="rounded-[14px] bg-white px-6 py-4 text-[14px] text-[#ff2d55]">{(importer.error as Error).message}</p>}

      {view === "summary" && <AuctionAccountSummary />}
      {view === "purchase" && <AuctionGeneralPurchase />}

      <div className={`grid grid-cols-1 gap-4 lg:grid-cols-2 ${view !== "profile" ? "hidden" : ""}`}>
        <div className="flex flex-col gap-4">
          {/* My Profile */}
          <Card>
            <CardTitle title="My Profile" {...nameControls} />
            <div className="flex flex-col items-center">
              <ProfileAvatar src={imageUrl} name={p?.full_name ?? ""} busy={photo.isPending} disabled={!p} onPick={(file) => photo.mutate(file)} />
              <SummaryPanel>
                <SummaryRow label="Customer Name">
                  {nameEditing ? (
                    <input
                      value={value("name", "full_name")}
                      aria-label="Customer Name"
                      maxLength={MAX_FULL_NAME_LENGTH}
                      onChange={(e) => change("name")("full_name", e.target.value)}
                      className={`${INPUT} w-full sm:w-[260px]`}
                    />
                  ) : (
                    textOr(p?.full_name)
                  )}
                </SummaryRow>
                <SummaryRow label="Member Since:">{since}</SummaryRow>
                <SummaryRow label="Verification Badge">{verified}</SummaryRow>
              </SummaryPanel>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-[#EDEEF0] px-4 py-3.5 sm:px-6">
              <span className="text-base font-semibold text-black sm:text-[18px]">Keep my Identity Hidden</span>
              <Switch on={!!p?.hide_identity} onChange={(v) => identity.mutate(v)} label="Keep my identity hidden" disabled={!p || identity.isPending} />
            </div>

            <div className="mt-7">
              <h3 className="mb-4 text-base font-semibold text-black sm:text-[18px]">Security &amp; Login</h3>
              <div className="space-y-4">
                <PlainRow label="Password">{DASH}</PlainRow>
                <PlainRow label="Recent Logins">{lastLogin.data ? lastLogin.data : DASH}</PlainRow>
                <PlainRow label="Login History">{DASH}</PlainRow>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <div ref={personalRef}>
            <Card>
              <CardTitle title="Personal Information" {...personalControls} />
              <InfoRows
                editing={personalControls.editing}
                onChange={change("personal")}
                rows={[
                  { key: "customer_code", label: "Customer Code", value: value("personal", "customer_code"), kind: "text", max: MAX_CODE_LENGTH },
                  { key: "country", label: "Country", value: value("personal", "country"), kind: "list", options: countryNames },
                  { key: "sales_direct_contact", label: "Sales Direct Contact", value: value("personal", "sales_direct_contact"), kind: "phone", max: E164_MAX_DIGITS + 1 },
                  { key: "office_tel", label: "Office Tel", value: value("personal", "office_tel"), kind: "phone", max: E164_MAX_DIGITS + 1 },
                ]}
              />
            </Card>
          </div>

          <Card>
            <CardTitle title="Shipping & Address Information" {...shippingControls} />
            <InfoRows
              editing={shippingControls.editing}
              onChange={change("shipping")}
              rows={[
                { key: "default_port", label: "Port", value: value("shipping", "default_port"), kind: "list", options: portNames },
                { key: "email", label: "Sales Email", value: value("shipping", "email"), kind: "email", max: MAX_EMAIL_LENGTH },
                { key: "office_fax", label: "Office Fax", value: value("shipping", "office_fax"), kind: "phone", max: E164_MAX_DIGITS + 1 },
                { key: "current_ttb", label: "Current TTB", value: value("shipping", "current_ttb"), kind: "text", max: 12 },
                { key: "sales_representative", label: "Sales Representative", value: value("shipping", "sales_representative"), kind: "text", max: MAX_FULL_NAME_LENGTH },
                { key: "company", label: "Company Name", value: value("shipping", "company"), kind: "text", max: MAX_COMPANY_LENGTH },
              ]}
            />
          </Card>

          <Card>
            <h3 className="mb-4 text-base font-semibold text-black sm:text-[18px]">Complete Your Profile</h3>
            <div className="flex justify-center py-6">
              <Donut value={p ? completion(p) : 0} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
