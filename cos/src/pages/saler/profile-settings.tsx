// pages/ProfileSettings.tsx
// Saler Profile & Settings
import { useState, useCallback, useEffect, useRef } from 'react'
import { Camera, Car, Save, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/auth'
import { useUserwiseAds, useMakes } from '@/hooks/useVehicles'
import { BASE_URL as API_BASE } from '@/api/vehicles'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getStoredSid, getCsrfToken } from '@/api/auth'
import { getPorts, useCountries } from "../../api/frappe-rest-api.ts"

// ─── Types ────────────────────────────────────────────────────────────────────
interface SalerProfileDoc {
  name: string
  user: string
  // The actual doctype this record lives in, as returned by
  // get_my_profile. Always "Saler Profile" for anyone who can reach this
  // page (it requires the Sales User role) — kept for parity with
  // pages/buyer/profile-setting.tsx, where a dual-role account's "Buyer
  // Profile" page is actually reading/writing this same doctype, and every
  // write call there must use the API's own answer instead of a hardcoded
  // constant to avoid targeting the wrong document.
  doctype?: string
  creation?: string
  image: string | null
  profile_image: string | null
  full_name: string
  company: string
  email: string
  phone: string
  whatsapp: string
  website_url: string
  date_of_birth: string
  nationality: string
  country?: string | null
  default_port: string
  shipping_address: string
  billing_address: string
  preffered_shipping_route: string
  two_factor_authentication: boolean
  // Sales Users only: hides the seller's identity from buyers.
  hide_identity?: number | boolean
  verification: 'Verified' | 'Pending' | 'Unverified'
  // The user's own timezone preference — read by BuyerMessages.tsx /
  // SellerMessages.tsx to display chat timestamps correctly instead of
  // always showing the site's system timezone. Stores a value from the
  // "Time Zone" doctype (e.g. "Asia/Karachi").
  time_zone: string
}

interface PersonalFields {
  fullName: string
  company: string
  email: string
  phone: string          // plain number, no separate country code
  whatsapp: string       // same plain-number format as phone
  websiteUrl: string
  dateOfBirth: string    // YYYY-MM-DD (ERPNext wire format)
  nationality: string
  country: string
  timeZone: string
}

interface ShippingFields {
  defaultPort: string
  shippingAddress: string
  billingAddress: string
  preferredShippingRoute: string
}

interface Port {
  name: string
}

// A single row from the "Time Zone" doctype — same minimal { name } shape
// as Port above (this app's Port doctype only has a `name` field too, see
// getPorts()/fetchTimeZones() below).
interface TimeZoneOption {
  name: string
}

// "Activity Log" doctype record — used to surface the most recent
// successful login and its IP address in the "Recent Logins" row.
interface ActivityLogEntry {
  ip_address: string | null
  creation: string
}

// ─── Phone ────────────────────────────────────────────────────────────────────
// Single plain number field — no separate country-code selector. Digits
// and an optional leading "+" only.
// ITU-T E.164: a phone number may contain at most 15 digits total.
const E164_MAX_DIGITS = 15
const MIN_PHONE_DIGITS = 7

// function countDigits(value: string): number {
//   return (value.match(/\d/g) ?? []).length
// }

// Strips anything that isn't a digit, a leading "+", or whitespace as the
// user types, and caps the live digit count at the E.164 limit — dropping
// any digit typed past the limit instead of letting it in and only
// complaining on save.
function sanitizePhoneInput(value: string): string {
  let cleaned = value.replace(/[^\d+\s]/g, '')
  // Only allow a leading "+", strip any others.
  cleaned = cleaned[0] === '+' ? '+' + cleaned.slice(1).replace(/\+/g, '') : cleaned.replace(/\+/g, '')

  let digitCount = 0
  let result = ''
  for (const ch of cleaned) {
    if (/\d/.test(ch)) {
      if (digitCount >= E164_MAX_DIGITS) continue
      digitCount += 1
    }
    result += ch
  }
  return result
}

// Backstop check used right before saving — covers paste/autofill cases
// that could bypass the keystroke-level sanitization above.
function isValidPhone(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return true // optional field
  const digitsOnly = trimmed.replace(/^\+/, '').replace(/\s/g, '')
  if (!/^\d+$/.test(digitsOnly)) return false
  return digitsOnly.length >= MIN_PHONE_DIGITS && digitsOnly.length <= E164_MAX_DIGITS
}

// ─── WhatsApp ─────────────────────────────────────────────────────────────────
// Same character/length rules as the plain Phone field above, but this one
// feeds a `wa.me/<digits>` redirect link (see BuyerCarDetails.tsx /
// AdDetailPage.tsx), which only works with the FULL international format —
// country code first, no local trunk prefix. A number like "03323170982"
// (correct for dialing *within* Pakistan) is missing the "92" country
// code, so the resulting link is dead; "923323170982" is what's actually
// needed. No real ITU-T country calling code starts with "0" — every
// country's own domestic dialing convention is what a leading 0 actually
// means — so a leading 0 is a reliable, country-agnostic signal that the
// country code was left off, without needing a full per-country phone
// number library.
function isValidWhatsapp(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return true // optional field
  const digitsOnly = trimmed.replace(/^\+/, '').replace(/\s/g, '')
  if (!/^\d+$/.test(digitsOnly)) return false
  if (digitsOnly.startsWith('0')) return false
  return digitsOnly.length >= MIN_PHONE_DIGITS && digitsOnly.length <= E164_MAX_DIGITS
}

// ─── Website URL ──────────────────────────────────────────────────────────────
// Optional field — but if something is entered, it must be a real http(s)
// URL with a host, not just any string. Keeps obviously-broken values
// (bare text, "www.foo.com" with no scheme, javascript: links, etc.) from
// ever being saved as the seller's public website link.
const MAX_WEBSITE_URL_LENGTH = 255
const WEBSITE_URL_REGEX = /^https?:\/\/[^\s/$.?#][^\s]*\.[^\s]*$/i

function isValidWebsiteUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true // optional field
  if (trimmed.length > MAX_WEBSITE_URL_LENGTH) return false
  return WEBSITE_URL_REGEX.test(trimmed)
}

// ─── Nationality ──────────────────────────────────────────────────────────────
// Hardcoded demonym list (not country names) — shown only in the Personal
// Information section. The "Shipping & Address" section no longer has its
// own nationality field; there's only ever one nationality per profile.
const NATIONALITIES: string[] = [
  'Afghan', 'Albanian', 'Algerian', 'American', 'Argentine', 'Armenian',
  'Australian', 'Austrian', 'Azerbaijani', 'Bahraini', 'Bangladeshi',
  'Belarusian', 'Belgian', 'Bolivian', 'Bosnian', 'Brazilian', 'British',
  'Bulgarian', 'Burmese', 'Cambodian', 'Cameroonian', 'Canadian', 'Chilean',
  'Chinese', 'Colombian', 'Croatian', 'Cuban', 'Cypriot', 'Czech', 'Danish',
  'Dominican', 'Dutch', 'Ecuadorian', 'Egyptian', 'Emirati', 'Ethiopian',
  'Filipino', 'Finnish', 'French', 'Georgian', 'German', 'Ghanaian', 'Greek',
  'Guatemalan', 'Honduran', 'Hong Konger', 'Hungarian', 'Indian',
  'Indonesian', 'Iranian', 'Iraqi', 'Irish', 'Israeli', 'Italian',
  'Jamaican', 'Japanese', 'Jordanian', 'Kazakhstani', 'Kenyan', 'Kuwaiti',
  'Kyrgyzstani', 'Lebanese', 'Libyan', 'Malaysian', 'Maldivian', 'Mexican',
  'Moroccan', 'Nepali', 'New Zealander', 'Nigerian', 'Norwegian', 'Omani',
  'Pakistani', 'Palestinian', 'Panamanian', 'Peruvian', 'Polish',
  'Portuguese', 'Qatari', 'Romanian', 'Russian', 'Saudi Arabian',
  'Senegalese', 'Serbian', 'Singaporean', 'Somali', 'South African',
  'South Korean', 'Spanish', 'Sri Lankan', 'Sudanese', 'Swedish', 'Swiss',
  'Syrian', 'Taiwanese', 'Tajikistani', 'Tanzanian', 'Thai', 'Tunisian',
  'Turkish', 'Turkmen', 'Ugandan', 'Ukrainian', 'Uruguayan', 'Uzbekistani',
  'Venezuelan', 'Vietnamese', 'Yemeni', 'Zimbabwean',
]

function isValidNationality(value: string): boolean {
  // Empty is allowed (nationality isn't mandatory to have a profile),
  // but if something IS provided it must be one of the known values —
  // otherwise it silently doesn't match anything downstream that filters
  // or reports by nationality.
  if (!value.trim()) return true
  return NATIONALITIES.includes(value)
}

// ─── Time zone ────────────────────────────────────────────────────────────────
// Options come from the real "Time Zone" doctype (fetchTimeZones() below),
// not a hardcoded list like NATIONALITIES — so this just checks against
// whatever was actually fetched, same rule as isValidPort further down.
function isValidTimeZone(value: string, timeZones: TimeZoneOption[]): boolean {
  if (!value.trim()) return true // optional — don't block save on empty
  return timeZones.some((tz) => tz.name === value)
}

// ─── Full name ────────────────────────────────────────────────────────────────
// Letters (incl. common accented characters), spaces, apostrophes, and
// hyphens only — blocks digits/symbols while still allowing names like
// "Mary-Jane O'Neil" or "José". 2–100 characters.
const FULL_NAME_REGEX = /^[A-Za-z\u00C0-\u017F][A-Za-z\u00C0-\u017F'’.\-\s]{1,99}$/
const MAX_FULL_NAME_LENGTH = 100

function isValidFullName(value: string): boolean {
  if (!value.trim()) return true // optional — don't block save on empty
  return FULL_NAME_REGEX.test(value.trim())
}

// ─── Company ──────────────────────────────────────────────────────────────────
// Free text — company names vary too much for a fixed pattern (numbers,
// "&", "Ltd.", etc. are all legitimate), so this only caps the length.
const MAX_COMPANY_LENGTH = 150

function isValidCompany(value: string): boolean {
  return value.trim().length <= MAX_COMPANY_LENGTH
}

// ─── Email ────────────────────────────────────────────────────────────────────
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_EMAIL_LENGTH = 254 // RFC 5321 limit

function isValidEmail(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true // optional — don't block save on empty
  return trimmed.length <= MAX_EMAIL_LENGTH && EMAIL_REGEX.test(trimmed)
}

// ─── Date of birth ────────────────────────────────────────────────────────────
// The <input type="date"> already caps future dates via its `max`
// attribute, but that only stops manual picking through the calendar UI —
// a pasted or programmatically-set value can still slip through, so this
// re-checks on save. Also enforces a sane age range: a seller profile
// realistically shouldn't belong to someone under 18 or claim an age
// over 120.
const MIN_AGE_YEARS = 18
const MAX_AGE_YEARS = 120

function calculateAge(dob: Date, today: Date): number {
  let age = today.getFullYear() - dob.getFullYear()
  const hasHadBirthdayThisYear =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate())
  if (!hasHadBirthdayThisYear) age -= 1
  return age
}

function validateDateOfBirth(iso: string): string | null {
  if (!iso) return null // optional field
  const dob = new Date(iso + 'T00:00:00')
  if (isNaN(dob.getTime())) return 'Enter a valid date of birth.'
  const today = new Date()
  if (dob > today) return 'Date of birth cannot be in the future.'
  const age = calculateAge(dob, today)
  if (age < MIN_AGE_YEARS) return `You must be at least ${MIN_AGE_YEARS} years old.`
  if (age > MAX_AGE_YEARS) return 'Please enter a valid date of birth.'
  return null
}

// ─── Addresses / free-text fields ─────────────────────────────────────────────
// These stay free text (addresses vary too much for a fixed pattern), but
// still need a sane upper bound so a form field can't be used to shove an
// arbitrarily large blob of text into the database.
const MAX_ADDRESS_LENGTH = 500
const MAX_ROUTE_LENGTH = 200

function validateAddress(value: string, label: string): string | null {
  if (value.trim().length > MAX_ADDRESS_LENGTH) {
    return `${label} must be ${MAX_ADDRESS_LENGTH} characters or fewer.`
  }
  return null
}

function validateRoute(value: string): string | null {
  if (value.trim().length > MAX_ROUTE_LENGTH) {
    return `Preferred Shipping Route must be ${MAX_ROUTE_LENGTH} characters or fewer.`
  }
  return null
}

// ─── Default port ─────────────────────────────────────────────────────────────
// The field has an autosuggest dropdown backed by the real Port list, but
// nothing previously stopped someone from typing a value that doesn't
// match any suggestion and saving it anyway. This requires an exact match
// (case-insensitive) against the fetched ports, or an empty value.
function isValidPort(value: string, ports: Port[]): boolean {
  if (!value.trim()) return true
  return ports.some((p) => p.name.toLowerCase() === value.trim().toLowerCase())
}

// ─── Date helpers ─────────────────────────────────────────────────────────────
function formatDateDisplay(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

// Formats an Activity Log `creation` timestamp (e.g. "2026-07-20 09:14:32.123456")
// into something readable next to the IP address, e.g. "20 Jul 2026, 09:14".
// function formatLoginTime(dt: string): string {
//   if (!dt) return ''
//   const d = new Date(dt.replace(' ', 'T'))
//   if (isNaN(d.getTime())) return dt
//   return d.toLocaleString('en-GB', {
//     day: '2-digit',
//     month: 'short',
//     year: 'numeric',
//     hour: '2-digit',
//     minute: '2-digit',
//   })
// }

// ─── Frappe field maps ────────────────────────────────────────────────────────
const PERSONAL_FIELD_MAP: Record<string, string> = {
  fullName:    'full_name',
  company:     'company',
  email:       'email',
  phone:       'phone',
  whatsapp:    'whatsapp',
  websiteUrl:  'website_url',
  dateOfBirth: 'date_of_birth',
  nationality: 'nationality',
  country:     'country',
  timeZone:    'time_zone',
}

const SHIPPING_FIELD_MAP: Record<keyof ShippingFields, string> = {
  defaultPort:            'default_port',
  shippingAddress:        'shipping_address',
  billingAddress:        'billing_address',
  preferredShippingRoute: 'preffered_shipping_route',
}

// ─── Base URL ─────────────────────────────────────────────────────────────────
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string
const DOCTYPE = 'Saler Profile'
const ACTIVITY_LOG_DOCTYPE = 'Activity Log'
const TIME_ZONE_DOCTYPE = 'TimeZone'

// ─── Profile image upload constraints ────────────────────────────────────────
const MAX_IMAGE_SIZE = 5 * 1024 * 1024 // 5 MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
const ALLOWED_IMAGE_LABEL = 'JPG, PNG, or WebP'

// Custom error type so the UI can show the *specific* reason an image
// upload didn't go through, rather than a single generic message
// regardless of whether the problem was the file itself, the network,
// or the server rejecting it.
class ImageValidationError extends Error {}

// Client-side checks that run before we ever touch the network — catches
// the wrong file type or an oversized file immediately, with a message
// that names the actual problem (and, for size, the actual file size vs.
// the limit) instead of only failing later with a vague upload error.
function validateProfileImageFile(file: File): void {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new ImageValidationError(
      `"${file.name}" is a ${file.type || 'unrecognized'} file. Please upload a ${ALLOWED_IMAGE_LABEL} image.`
    )
  }
  if (file.size > MAX_IMAGE_SIZE) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
    throw new ImageValidationError(
      `"${file.name}" is ${sizeMb} MB, which is over the 5 MB limit. Please choose a smaller image.`
    )
  }
  if (file.size === 0) {
    throw new ImageValidationError(`"${file.name}" appears to be empty or corrupted. Please choose a different file.`)
  }
}

// ─── API functions ────────────────────────────────────────────────────────────

async function fetchSalerProfile(): Promise<SalerProfileDoc> {
  const sid = getStoredSid()
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.api.get_my_profile`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrfToken(),
      ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const profile = data.message as SalerProfileDoc
  if (!profile) throw new Error('Profile not found')
  return profile
}

// Fetches every row of the "Time Zone" doctype — same minimal shape and
// fetch pattern as getPorts() (api/frappe-rest-api.ts), just inlined here
// since this is the only place on this page that needs it.
async function fetchTimeZones(): Promise<TimeZoneOption[]> {
  const sid = getStoredSid()
  const url =
    `${BASE_URL}/api/resource/${encodeURIComponent(TIME_ZONE_DOCTYPE)}` +
    `?fields=${encodeURIComponent(JSON.stringify(['name']))}` +
    `&limit_page_length=0` +
    `&order_by=${encodeURIComponent('name asc')}`

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrfToken(),
      ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  return (data.data as TimeZoneOption[]) ?? []
}

async function updateFrappeDoc(docName: string, payload: Record<string, unknown>, doctype: string): Promise<void> {
  const sid = getStoredSid()
  const url = `${BASE_URL}/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(docName)}`
  const res = await fetch(url, {
    method: 'PUT',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrfToken(),
      ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
    },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { message?: string }).message ?? `HTTP ${res.status}`)
  }
}

// Pulls the most specific message it can out of a failed upload response.
// Frappe error bodies vary in shape (`message`, `exc`, `_server_messages`
// as a JSON-encoded string array, or nothing at all if it's a proxy/network
// error), so this tries each in turn before falling back to the status code.
async function extractUploadErrorMessage(res: Response): Promise<string> {
  try {
    const data = await res.json()
    if (typeof data?.message === 'string' && data.message.trim()) return data.message
    if (typeof data?._server_messages === 'string') {
      try {
        const parsed = JSON.parse(data._server_messages) as string[]
        const first = parsed[0]
        if (first) {
          const inner = JSON.parse(first) as { message?: string }
          if (inner?.message) return inner.message
        }
      } catch {
        // fall through to generic status-based message below
      }
    }
    if (typeof data?.exc === 'string' && data.exc.trim()) {
      return 'The server rejected this file. It may be an unsupported format or too large for the server to accept.'
    }
  } catch {
    // response body wasn't JSON — fall through
  }

  if (res.status === 413) return 'This image is too large for the server to accept. Please choose a smaller file.'
  if (res.status === 401 || res.status === 403) return 'Your session has expired. Please log in again and retry.'
  if (res.status >= 500) return 'The server had a problem processing this image. Please try again in a moment.'
  return `Upload failed (HTTP ${res.status}). Please try a different file.`
}

async function uploadProfileImage(file: File, docName: string, doctype: string): Promise<string> {
  const sid = getStoredSid()
  const formData = new FormData()
  formData.append("file", file)
  formData.append("is_private", "0")
  formData.append("doctype", doctype)
  formData.append("docname", docName)
  formData.append("fieldname", "image")

  let res: Response
  try {
    res = await fetch(`${BASE_URL}/api/method/upload_file`, {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: formData,
    })
  } catch {
    throw new Error('Could not reach the server. Please check your internet connection and try again.')
  }

  if (!res.ok) {
    throw new Error(await extractUploadErrorMessage(res))
  }

  const data = await res.json()
  const fileUrl = data?.message?.file_url as string | undefined
  if (!fileUrl) {
    throw new Error('The server accepted the upload but did not return a file — please try again.')
  }
  return fileUrl
}

// Fetches the most recent successful login for the given user from the
// "Activity Log" doctype:
//   status = "Success", operation = "Login", user = <current user>
// ordered by creation desc, limit 1 — and returns its ip_address.
async function fetchLastLogin(user: string): Promise<ActivityLogEntry | null> {
  const sid = getStoredSid()

  const fields = JSON.stringify(['ip_address', 'creation'])
  const filters = JSON.stringify([
    ['status', '=', 'Success'],
    ['operation', '=', 'Login'],
    ['user', '=', user],
  ])

  const url =
    `${BASE_URL}/api/resource/${encodeURIComponent(ACTIVITY_LOG_DOCTYPE)}` +
    `?fields=${encodeURIComponent(fields)}` +
    `&filters=${encodeURIComponent(filters)}` +
    `&order_by=${encodeURIComponent('creation desc')}` +
    `&limit_page_length=1`

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrfToken(),
      ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
    },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const rows = (data.data ?? []) as ActivityLogEntry[]
  return rows[0] ?? null
}

// Checks whether `email` is free to use for the currently logged-in
// user's profile — same duplicate rule as registration (User, Buyer
// Profile, Saler Profile), but excludes the caller's own existing
// records so re-saving an unchanged email never falsely conflicts.
async function checkEmailAvailable(email: string): Promise<{ available: boolean; message: string }> {
  const sid = getStoredSid()
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.authentication.check_email_available`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Frappe-CSRF-Token': getCsrfToken(),
      ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
    },
    body: JSON.stringify({ email }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = await res.json()
  const body = json.message ?? {}
  return { available: !!body.success, message: body.message ?? '' }
}

// Updates the phone number on both the User doctype (mobile_no/phone)
// and this profile doctype's own `phone` field, atomically on the server
// so the two can never drift out of sync.
async function updatePhoneNumber(phone: string, profileName: string, doctype: string): Promise<void> {
  const sid = getStoredSid()
  const res = await fetch(`${BASE_URL}/api/method/cars_on_ship.authentication.update_phone_number`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Frappe-CSRF-Token': getCsrfToken(),
      ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
    },
    body: JSON.stringify({ phone, profile_doctype: doctype, profile_name: profileName }),
  })
  const json = await res.json().catch(() => ({}))
  const body = json.message ?? {}
  if (!res.ok || !body.success) {
    throw new Error(body.message || `HTTP ${res.status}`)
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatMemberSince(creation?: string): string {
  if (!creation) return '—'
  const d = new Date(creation)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

function computeCompletion(doc: SalerProfileDoc): number {
  const fields: (keyof SalerProfileDoc)[] = [
    'full_name', 'email', 'phone', 'date_of_birth', 'nationality',
    'default_port', 'shipping_address', 'billing_address',
    'preffered_shipping_route', 'image', 'verification', 'time_zone',
  ]
  const filled = fields.filter((f) => {
    const v = doc[f]
    return v !== null && v !== undefined && String(v).trim() !== ''
  }).length
  return Math.round((filled / fields.length) * 100)
}

// ─── Icons ────────────────────────────────────────────────────────────────────
function UserPenIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="20" height="20" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round"
    >
      <path d="M11.5 15H7a4 4 0 0 0-4 4v2" />
      <path d="M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" />
      <circle cx="10" cy="7" r="4" />
    </svg>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

// Was `flex items-center justify-between gap-6` with the label as
// `shrink-0` and no wrapping on the value — a long label (e.g.
// "Preferred Shipping Route:") next to a long value (a real address)
// had nowhere to go on a narrow phone and would overflow the row.
// Now stacks label-above-value below `sm` (640px, plenty of room by
// then for this card width), and the value wraps instead of overflowing.
function InputRow({
  label, value, editing, onChange, type = 'text', maxLength, inputMode, placeholder, placeholderClassName = '',
}: {
  label: string
  value: string
  editing: boolean
  onChange: (v: string) => void
  type?: string
  maxLength?: number
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  placeholder?: string
  // Lets a specific field (e.g. WhatsApp's long placeholder) render its
  // placeholder smaller than the typed value — the value keeps the normal
  // text-base/18px size, only the empty-state hint text shrinks.
  placeholderClassName?: string
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-6 py-2">
      <span className="text-base sm:text-[18px] font-semibold text-black sm:shrink-0">{label}</span>
      {editing ? (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          inputMode={inputMode}
          placeholder={placeholder}
          className={`text-base sm:text-[18px] text-black border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 w-full sm:max-w-[60%] transition ${placeholderClassName}`}
        />
      ) : (
        <span className="text-base sm:text-[18px] text-black sm:text-right break-words">{value || '—'}</span>
      )}
    </div>
  )
}

function SelectRow({
  label, value, editing, onChange, options, placeholder = 'Select…',
}: {
  label: string
  value: string
  editing: boolean
  onChange: (v: string) => void
  options: string[]
  placeholder?: string
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-6 py-2">
      <span className="text-base sm:text-[18px] font-semibold text-black sm:shrink-0">{label}</span>
      {editing ? (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="text-base sm:text-[18px] text-black border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 w-full sm:max-w-[60%] transition bg-white"
        >
          <option value="">{placeholder}</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      ) : (
        <span className="text-base sm:text-[18px] text-black sm:text-right break-words">{value || '—'}</span>
      )}
    </div>
  )
}

function SectionCard({
  title, editing, saving, onEdit, onSave, onCancel, children,
}: {
  title: string
  editing: boolean
  saving?: boolean
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
  children: React.ReactNode
}) {
  return (
    <div className="p-4 sm:p-6 bg-white border border-gray-100 shadow-sm rounded-2xl">
      <div className="flex items-center justify-between mb-4 gap-2">
        <h3 className="text-base sm:text-[18px] font-semibold text-black">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          {editing ? (
            <>
              <button
                onClick={onCancel}
                disabled={saving}
                className="flex items-center gap-1 text-[13px] font-medium text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
                <span className="hidden xs:inline">Cancel</span>
              </button>
              <button
                onClick={onSave}
                disabled={saving}
                className="flex items-center gap-1.5 text-[13px] font-semibold text-white bg-orange-500 hover:bg-orange-600 transition-colors px-3 py-1.5 rounded-lg disabled:opacity-60"
              >
                {saving ? (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          ) : (
            <button onClick={onEdit} className="text-gray-700 transition-colors hover:text-orange-500">
              <UserPenIcon className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  )
}

function CircularProgress({ percent }: { percent: number }) {
  const size = 150
  const stroke = 14
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const filled = (percent / 100) * circ
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5e7eb" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#22c55e" strokeWidth={stroke}
          strokeDasharray={`${filled} ${circ}`} strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[20px] font-semibold text-black">{percent}%</span>
      </div>
    </div>
  )
}

// Was `fixed bottom-5 right-5` with no width cap — a longer message
// (e.g. "Failed to save: <error text>") had nothing stopping it from
// stretching past the left edge of a narrow phone. Capped to a safe
// max-width and allowed to wrap.
function Toast({ message, type }: { message: string; type: 'success' | 'error' }) {
  return (
    <div className={`fixed bottom-5 right-3 left-3 sm:left-auto sm:right-5 z-50 flex items-start gap-2 px-4 py-3 rounded-xl shadow-lg text-[13px] font-medium transition-all sm:max-w-sm
      ${type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}
    >
      <span className="shrink-0">{type === 'success' ? '✓' : '✕'}</span>
      <span className="break-words">{message}</span>
    </div>
  )
}

function SkeletonRow() {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="h-4 bg-gray-100 rounded w-32 animate-pulse" />
      <div className="h-4 bg-gray-100 rounded w-40 animate-pulse" />
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProfileSettings() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const isSeller = useAuthStore((s) => !!s.user?.roles?.includes('Sales User'))
  const { data: myAds = [] } = useUserwiseAds()
  const personalAds = myAds.filter((a) => a.personal_car === 1)
  const { data: makes = [] } = useMakes()

  const [showDropdown, setShowDropdown] = useState(false)
  const [ports, setPorts] = useState<Port[]>([])
  const [timeZones, setTimeZones] = useState<TimeZoneOption[]>([])
  const [imageUploading, setImageUploading] = useState(false)
  const [personalFields, setPersonalFields] = useState<PersonalFields | null>(null)
  const [shippingFields, setShippingFields] = useState<ShippingFields | null>(null)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [personalSaving, setPersonalSaving] = useState(false)

  useEffect(() => {
    getPorts().then(setPorts).catch(console.error)
  }, [])

  useEffect(() => {
    fetchTimeZones().then(setTimeZones).catch(console.error)
  }, [])

  const { data: countries = [] } = useCountries()
  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ['saler-profile'],
    queryFn: fetchSalerProfile,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  })

  // Latest successful login for this user, pulled from the Activity Log
  // doctype — used to render the IP address in "Recent Logins" below.
  const { data: lastLogin, isLoading: lastLoginLoading } = useQuery({
    queryKey: ['last-login', profile?.user],
    queryFn: () => fetchLastLogin(profile!.user),
    enabled: !!profile?.user,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
  })

  const personalEditing = personalFields !== null
  const shippingEditing = shippingFields !== null
  const docName = profile?.name ?? ''
  // The doctype get_my_profile actually read from — see the SalerProfileDoc
  // comment above. Falls back to the DOCTYPE constant only before the
  // profile has loaded.
  const docDoctype = profile?.doctype || DOCTYPE
  const profileCompletion = profile ? computeCompletion(profile) : 0

  // ── Derived display values ────────────────────────────────────────────────
  const storedPhone = profile?.phone ?? ''

  const displayPersonal: PersonalFields = personalEditing && personalFields
    ? personalFields
    : {
        fullName:    profile?.full_name ?? '',
        company:     profile?.company ?? '',
        email:       profile?.email ?? '',
        phone:       storedPhone,
        whatsapp:    profile?.whatsapp ?? '',
        websiteUrl:  profile?.website_url ?? '',
        dateOfBirth: profile?.date_of_birth ?? '',
        nationality: profile?.nationality ?? '',
        country:     profile?.country ?? '',
        timeZone:    profile?.time_zone ?? '',
      }

  const displayShipping: ShippingFields = shippingEditing && shippingFields
    ? shippingFields
    : {
        defaultPort:            profile?.default_port ?? '',
        shippingAddress:        profile?.shipping_address ?? '',
        billingAddress:         profile?.billing_address ?? '',
        preferredShippingRoute: profile?.preffered_shipping_route ?? '',
      }

  const filteredPorts = ports.filter((p) =>
    p.name.toLowerCase().includes(displayShipping.defaultPort.toLowerCase() || '')
  )

  const avatarSrc = profile?.image
    ? `${BASE_URL}${profile.image}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.full_name ?? 'User')}&background=f97316&color=fff`

  // ── Toast helper ──────────────────────────────────────────────────────────
  const showToast = useCallback((message: string, type: 'success' | 'error') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3500)
  }, [])

  // ── Image handler ─────────────────────────────────────────────────────────
  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!docName) {
      showToast('Your profile is still loading — please wait a moment and try again.', 'error')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    // Client-side validation first — catches the wrong file type or an
    // oversized file instantly, with a message naming the actual problem,
    // before we ever make a network request.
    try {
      validateProfileImageFile(file)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'This file can\'t be used as a profile picture.', 'error')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    setImageUploading(true)
    try {
      const fileUrl = await uploadProfileImage(file, docName, docDoctype)
      await updateFrappeDoc(docName, { image: fileUrl }, docDoctype)
      queryClient.invalidateQueries({ queryKey: ['saler-profile'] })
      showToast('Profile picture updated.', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to upload image. Please try a different file.',
        'error'
      )
    } finally {
      setImageUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  // ── Personal handlers ─────────────────────────────────────────────────────
  const handlePersonalEdit = () => {
    setPersonalFields({
      fullName:    profile?.full_name ?? '',
      company:     profile?.company ?? '',
      email:       profile?.email ?? '',
      phone:       storedPhone,
      whatsapp:    profile?.whatsapp ?? '',
      websiteUrl:  profile?.website_url ?? '',
      dateOfBirth: profile?.date_of_birth ?? '',
      nationality: profile?.nationality ?? '',
      country:     profile?.country ?? '',
      timeZone:    profile?.time_zone ?? '',
    })
  }
  const handlePersonalCancel = () => setPersonalFields(null)

  // Async now: before writing anything, checks (a) the new email isn't
  // already used elsewhere (User / Buyer Profile / Saler Profile, minus
  // the caller's own records) and (b) if the phone number changed, syncs
  // it via the dedicated backend endpoint before the normal field save runs.
  const handlePersonalSave = async () => {
    if (!personalFields) return

    if (!isValidFullName(personalFields.fullName)) {
      showToast(
        'Full name must be 2–100 characters and contain only letters, spaces, hyphens, or apostrophes.',
        'error'
      )
      return
    }

    if (!isValidCompany(personalFields.company)) {
      showToast(`Company must be ${MAX_COMPANY_LENGTH} characters or fewer.`, 'error')
      return
    }

    if (!isValidEmail(personalFields.email)) {
      showToast('Enter a valid email address.', 'error')
      return
    }

    if (!isValidPhone(personalFields.phone)) {
      showToast(
        `Phone number must be numeric, between ${MIN_PHONE_DIGITS} and ${E164_MAX_DIGITS} digits.`,
        'error'
      )
      return
    }

    if (!isValidWhatsapp(personalFields.whatsapp)) {
      showToast(
        `WhatsApp number must start with your country's calling code (not a local "0") — ` +
        `${MIN_PHONE_DIGITS}-${E164_MAX_DIGITS} digits total, e.g. 923001234567 (Pakistan), 447911123456 (UK), 12025550123 (US).`,
        'error'
      )
      return
    }

    if (!isValidWebsiteUrl(personalFields.websiteUrl)) {
      showToast('Enter a valid website URL, e.g. https://example.com.', 'error')
      return
    }

    const dobError = validateDateOfBirth(personalFields.dateOfBirth)
    if (dobError) {
      showToast(dobError, 'error')
      return
    }

    if (!isValidNationality(personalFields.nationality)) {
      showToast('Please select a nationality from the list.', 'error')
      return
    }

    if (!isValidTimeZone(personalFields.timeZone, timeZones)) {
      showToast('Please select a time zone from the list.', 'error')
      return
    }

    setPersonalSaving(true)
    try {
      // ── Email uniqueness — only check if it actually changed ──
      const newEmail = personalFields.email.trim()
const emailChanged = newEmail.toLowerCase() !== (profile?.email ?? '').toLowerCase()

if (newEmail && emailChanged) {   // ← added: skip the check entirely if email is blank
  try {
    const { available, message } = await checkEmailAvailable(newEmail)
    if (!available) {
      showToast(message || 'This email is already in use on another account.', 'error')
      return
    }
  } catch {
    showToast('Could not verify email availability. Please try again.', 'error')
    return
  }
}

      // ── Phone change ──
      const newPhone = personalFields.phone.trim()
      const phoneChanged = newPhone !== storedPhone

      if (phoneChanged && newPhone && docName) {
        try {
          await updatePhoneNumber(newPhone, docName, docDoctype)
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to update phone number.', 'error')
          return
        }
      }

      personalMutation.mutate(personalFields)
    } finally {
      setPersonalSaving(false)
    }
  }

  const setPersonalField = <K extends keyof PersonalFields>(key: K, value: PersonalFields[K]) =>
    setPersonalFields((prev) => prev ? { ...prev, [key]: value } : null)

  // ── Shipping handlers ─────────────────────────────────────────────────────
  const handleShippingEdit = () => {
    setShippingFields({
      defaultPort:            profile?.default_port ?? '',
      shippingAddress:        profile?.shipping_address ?? '',
      billingAddress:         profile?.billing_address ?? '',
      preferredShippingRoute: profile?.preffered_shipping_route ?? '',
    })
  }
  const handleShippingCancel = () => setShippingFields(null)
  const handleShippingSave = () => {
    if (!shippingFields) return

    if (!isValidPort(shippingFields.defaultPort, ports)) {
      showToast('Please choose a port from the suggestions list.', 'error')
      return
    }

    const shippingAddressError = validateAddress(shippingFields.shippingAddress, 'Shipping Address')
    if (shippingAddressError) {
      showToast(shippingAddressError, 'error')
      return
    }

    const billingAddressError = validateAddress(shippingFields.billingAddress, 'Billing Address')
    if (billingAddressError) {
      showToast(billingAddressError, 'error')
      return
    }

    const routeError = validateRoute(shippingFields.preferredShippingRoute)
    if (routeError) {
      showToast(routeError, 'error')
      return
    }

    shippingMutation.mutate(shippingFields)
  }
  const setShippingField = <K extends keyof ShippingFields>(key: K, value: string) =>
    setShippingFields((prev) => prev ? { ...prev, [key]: value } : null)

  // ── Mutations ─────────────────────────────────────────────────────────────
  const personalMutation = useMutation({
    mutationFn: (fields: PersonalFields) => {
      const payload: Record<string, unknown> = {
        [PERSONAL_FIELD_MAP.fullName]:    fields.fullName,
        [PERSONAL_FIELD_MAP.company]:     fields.company.trim() || null,
        [PERSONAL_FIELD_MAP.email]:       fields.email,
        [PERSONAL_FIELD_MAP.phone]:       fields.phone.trim() || null,
        [PERSONAL_FIELD_MAP.whatsapp]:    fields.whatsapp.trim() || null,
        [PERSONAL_FIELD_MAP.websiteUrl]:  fields.websiteUrl.trim() || null,
        [PERSONAL_FIELD_MAP.dateOfBirth]: fields.dateOfBirth || null,
        [PERSONAL_FIELD_MAP.nationality]: fields.nationality,
        [PERSONAL_FIELD_MAP.country]:     fields.country || null,
        [PERSONAL_FIELD_MAP.timeZone]:    fields.timeZone || null,
      }
      return updateFrappeDoc(docName, payload, docDoctype)
    },
    onSuccess: () => {
      setPersonalFields(null)
      queryClient.invalidateQueries({ queryKey: ['saler-profile'] })
      queryClient.invalidateQueries({ queryKey: ['profile-snippet'] })
      // the country picks the currency prices are shown in
      queryClient.invalidateQueries({ queryKey: ['profile-country'] })
      // Same field the BuyerMessages.tsx/SellerMessages.tsx timestamp
      // conversion reads (via useMyProfile()) — without this, saving a
      // new time zone here wouldn't be reflected in chat timestamps
      // until something else happened to invalidate that cache.
      queryClient.invalidateQueries({ queryKey: ['my-profile'] })
      showToast('Personal information saved.', 'success')
    },
    onError: (err: Error) => showToast(`Failed to save: ${err.message}`, 'error'),
  })

  const shippingMutation = useMutation({
    mutationFn: (fields: ShippingFields) => {
      const payload = Object.fromEntries(
        (Object.keys(fields) as Array<keyof ShippingFields>).map((k) => [
          SHIPPING_FIELD_MAP[k], fields[k],
        ])
      )
      return updateFrappeDoc(docName, payload, docDoctype)
    },
    onSuccess: () => {
      setShippingFields(null)
      queryClient.invalidateQueries({ queryKey: ['saler-profile'] })
      showToast('Shipping information saved.', 'success')
    },
    onError: (err: Error) => showToast(`Failed to save: ${err.message}`, 'error'),
  })

  const personalSaveInFlight = personalSaving || personalMutation.isPending

  // "Hide or unhide my identity" — saved straight to Saler Profile.hide_identity.
  const identityHidden = !!profile?.hide_identity
  const identityMutation = useMutation({
    mutationFn: (hidden: boolean) => updateFrappeDoc(docName, { hide_identity: hidden ? 1 : 0 }, docDoctype),
    onMutate: async (hidden: boolean) => {
      await queryClient.cancelQueries({ queryKey: ['saler-profile'] })
      const previous = queryClient.getQueryData<SalerProfileDoc>(['saler-profile'])
      queryClient.setQueryData<SalerProfileDoc | undefined>(['saler-profile'], (old) =>
        old ? { ...old, hide_identity: hidden ? 1 : 0 } : old
      )
      return { previous }
    },
    onError: (err: Error, _hidden, context) => {
      if (context?.previous) queryClient.setQueryData(['saler-profile'], context.previous)
      showToast(`Failed to save: ${err.message}`, 'error')
    },
    onSuccess: (_data, hidden) => showToast(hidden ? 'Your identity is now hidden.' : 'Your identity is now visible.', 'success'),
  })

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="mx-auto w-full max-w-none py-2">
      {toast && <Toast message={toast.message} type={toast.type} />}

      {isError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-[13px] text-red-600">
          Failed to load profile. Please refresh the page.
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleImageChange}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">

        <div className="flex flex-col gap-4">
        {/* ── Left card ── */}
        <div className="p-4 sm:p-6 bg-white border border-gray-100 shadow-sm rounded-2xl">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-[18px] font-semibold text-black">My Profile</h3>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="text-gray-700 transition-colors hover:text-orange-500"
              title="Change photo"
            >
              <UserPenIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-col items-center">
            <div className="relative mt-2">
              {isLoading ? (
                <div className="rounded-full w-32 h-32 sm:w-44 sm:h-44 bg-gray-100 animate-pulse" />
              ) : (
                <img
                  src={avatarSrc}
                  alt={profile?.full_name ?? 'User'}
                  className="object-cover rounded-full w-32 h-32 sm:w-44 sm:h-44 shadow-[0_24px_30px_-16px_rgba(0,0,0,0.45)]"
                />
              )}

              {isSeller && identityHidden && !isLoading && (
                <div className="pointer-events-none absolute inset-0 flex items-end justify-center overflow-hidden rounded-full pb-[16%]">
                  <div className="w-full bg-[#F0652E] py-1.5 text-center text-sm font-semibold uppercase tracking-wide text-white sm:py-2 sm:text-[17px]">
                    Identity Hidden
                  </div>
                </div>
              )}

              {imageUploading && (
                <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                  <span className="w-7 h-7 border-2 border-white rounded-full border-t-transparent animate-spin" />
                </div>
              )}

              {!imageUploading && !isLoading && (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 transition-colors -translate-y-1/2 rounded-full top-1/2 -right-1 bg-gray-200 hover:bg-orange-100"
                  title="Change photo"
                >
                  <Camera className="w-4 h-4 sm:w-5 sm:h-5 text-gray-600" />
                </button>
              )}
            </div>

            {/* <p className="mt-2 text-xs text-gray-400">{ALLOWED_IMAGE_LABEL} · up to 5 MB</p> */}

            {/* "Member Since" is sourced from profile.creation — the Saler
                Profile document's own creation timestamp — formatted as
                "MMM YYYY" (e.g. "Jan 2025") via formatMemberSince(). */}
            <div className="relative w-full px-4 sm:px-6 pb-5 -mt-2 pt-6 bg-[#f4f4f4]/70 backdrop-blur-md rounded-2xl">
              <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-0.5 xs:gap-4 py-1.5">
                <span className="text-base sm:text-[18px] font-semibold text-black">Member Since:</span>
                <span className="text-base sm:text-[18px] text-black">{formatMemberSince(profile?.creation)}</span>
              </div>
              <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-0.5 xs:gap-4 py-1.5">
                <span className="text-base sm:text-[18px] font-semibold text-black">Verification Badge</span>
                <span className="text-base sm:text-[18px] text-black">{profile?.verification ?? 'Unverified'}</span>
              </div>
            </div>
          </div>

          {isSeller && (
            <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-[#EDEEF0] px-4 py-3.5 sm:px-6">
              <span className="text-base sm:text-[18px] font-semibold text-black">Hide or unhide my Identity</span>
              <button
                type="button"
                role="switch"
                aria-checked={identityHidden}
                disabled={isLoading || identityMutation.isPending}
                onClick={() => identityMutation.mutate(!identityHidden)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${identityHidden ? 'bg-[#212123]' : 'bg-gray-300'}`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${identityHidden ? 'left-6' : 'left-1'}`}
                />
              </button>
            </div>
          )}

          {/* Security & Login — simplified to just "Recent Logins", sourced
              live from the Activity Log doctype (latest Success/Login
              record for this user), showing its ip_address. */}
          <div className="mt-7">
            <h3 className="mb-4 text-base sm:text-[18px] font-semibold text-black">Security &amp; Login</h3>
            <div className="space-y-4">
              <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-0.5 xs:gap-4">
                <span className="text-base sm:text-[18px] text-black">Recent Logins</span>
                {lastLoginLoading ? (
                  <div className="h-4 bg-gray-100 rounded w-40 animate-pulse" />
                ) : (
                  <span className="text-sm sm:text-[16px] text-black sm:text-right break-words">
                    {lastLogin?.ip_address
                      ? `${lastLogin.ip_address}`
                      : '—'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {isSeller && (
          <div className="relative flex flex-1 flex-col overflow-hidden p-4 sm:p-6 bg-white border border-gray-100 shadow-sm rounded-2xl">
            {/* Car picture behind the empty state — shown as-is (the file is already
                faded), from the site's public files: /files/PersonalCarsBg.png. */}
            {personalAds.length === 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-center bg-no-repeat"
                style={{ backgroundImage: `url(${API_BASE}/files/PersonalCarsBg.png)`, backgroundSize: 'min(68%, 520px)' }}
              />
            )}
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base sm:text-[18px] font-semibold text-black">My personal cars collection for sale</h3>
              {personalAds.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/seller/addcar?type=personal')}
                    className="rounded-[7px] bg-[#F0652E] px-5 py-1.5 text-sm font-medium text-white hover:bg-[#d9561f]"
                  >
                    Upload
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/seller/mycars?filter=personal')}
                    className="rounded-[7px] border border-[#D8D8D8] bg-white px-5 py-1.5 text-sm font-medium text-black hover:bg-gray-50"
                  >
                    View All
                  </button>
                </div>
              )}
            </div>

            {personalAds.length === 0 ? (
              <div className="relative flex min-h-[200px] flex-1 items-center justify-center py-6">
                <button
                  type="button"
                  onClick={() => navigate('/seller/addcar?type=personal')}
                  className="relative rounded-[8px] bg-[#F0652E] px-7 py-2.5 text-base font-medium text-white hover:bg-[#d9561f]"
                >
                  Upload now
                </button>
              </div>
            ) : (
              <div className="relative mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {personalAds.slice(0, 2).map((car) => {
                  // Exterior photo first; '||'-separated so odd file names stay whole.
                  const photos = String(car.image_list ?? '').split('||').map((u) => u.trim())
                  const types = String(car.image_types ?? '').split('||')
                  const picks = photos
                    .map((url, i) => ({ url, exterior: types[i]?.toLowerCase() === 'exterior' }))
                    .filter((p) => p.url)
                  picks.sort((a, b) => Number(b.exterior) - Number(a.exterior))
                  const first = picks[0]?.url
                  const image = first ? (first.startsWith('http') ? first : `${API_BASE}${first}`) : null
                  const logo = makes.find((mk) => mk.name === car.make)?.logo
                  const logoUrl = logo ? (logo.startsWith('http') ? logo : `${API_BASE}${logo}`) : null
                  return (
                    <button
                      key={car.name}
                      type="button"
                      onClick={() => navigate(`/seller/car/${car.name}`)}
                      className="flex flex-col rounded-[18px] bg-[#EAEAEA] p-2.5 text-left transition-shadow hover:shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
                    >
                      <div className="relative flex aspect-[1.3] items-center justify-center overflow-hidden rounded-[14px] bg-white">
                        {image ? (
                          <img src={image} alt={`${car.make} ${car.model}`} className="h-full w-full object-cover" />
                        ) : (
                          <Car className="h-12 w-12 text-gray-300" />
                        )}
                        {car.make && (
                          <span className="absolute left-3 top-3 flex h-[28px] items-center">
                            {logoUrl ? (
                              <img src={logoUrl} alt={car.make} className="h-full max-w-[56px] object-contain" />
                            ) : (
                              <span className="text-[11px] font-semibold text-black">{car.make}</span>
                            )}
                          </span>
                        )}
                        {picks.length > 1 && (
                          <span className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
                            {Array.from({ length: Math.min(picks.length, 4) }, (_, i) => (
                              <span key={i} className={`h-[6px] w-[6px] rounded-full ${i === 0 ? 'bg-[#4A4A4C]' : 'bg-[#4A4A4C]/30'}`} />
                            ))}
                          </span>
                        )}
                      </div>
                      <p className="mt-4 truncate px-2 text-[17px] font-medium uppercase text-[#212123]">
                        {car.make} {car.model}
                      </p>
                      <p className="mt-1.5 line-clamp-2 px-2 pb-2 text-[15px] leading-snug text-[#212123]">
                        {car.description || 'No description provided'}
                      </p>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
        </div>

        {/* ── Right column ── */}
        <div className="space-y-4">

          {/* Personal Information */}
          <SectionCard
            title="Personal Information"
            editing={personalEditing}
            saving={personalSaveInFlight}
            onEdit={handlePersonalEdit}
            onSave={handlePersonalSave}
            onCancel={handlePersonalCancel}
          >
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              : (
                <>
                  <InputRow
                    label="Full Name:"
                    value={displayPersonal.fullName}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('fullName', v)}
                    maxLength={MAX_FULL_NAME_LENGTH}
                  />
                  <InputRow
                    label="Company:"
                    value={displayPersonal.company}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('company', v)}
                    maxLength={MAX_COMPANY_LENGTH}
                  />
                  <InputRow
                    label="Email:"
                    value={displayPersonal.email}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('email', v)}
                    type="email"
                    maxLength={MAX_EMAIL_LENGTH}
                  />

                  {/* ── Phone Number — plain input, no country-code selector ── */}
                  <InputRow
                    label="Phone Number:"
                    value={displayPersonal.phone}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('phone', sanitizePhoneInput(v))}
                    type="tel"
                    inputMode="tel"
                    placeholder="e.g. 923001234567"
                    maxLength={E164_MAX_DIGITS + 1 /* allow for leading + */}
                  />

                  {/* ── WhatsApp — needs the full international format
                      (any country's calling code, no leading "0") since
                      this feeds a wa.me redirect link — see
                      isValidWhatsapp above. Explanation shown ABOVE the
                      field so it's read before typing, not just on error. ── */}
                  
                  <InputRow
                    label="WhatsApp:"
                    value={displayPersonal.whatsapp}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('whatsapp', sanitizePhoneInput(v))}
                    type="tel"
                    inputMode="tel"
                    placeholder="Include your country's calling code, e.g. 923001234567"
                    placeholderClassName="placeholder:text-xs placeholder:sm:text-[13px]"
                    maxLength={E164_MAX_DIGITS + 1 /* allow for leading + */}
                  />
                  {personalEditing && (
                    <p className="text-xs pb-1" style={{ color: '#FC7844' }}>
                      Include your country code, no leading "0" — e.g. 923001234567.
                    </p>
                  )}

                  {/* ── Website URL — shown to buyers on the ad detail page
                      as a "Visit seller website" link. ── */}
                  <InputRow
                    label="Website URL:"
                    value={displayPersonal.websiteUrl}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('websiteUrl', v)}
                    type="url"
                    placeholder="https://example.com"
                    maxLength={MAX_WEBSITE_URL_LENGTH}
                  />

                  {/* ── Date of Birth ── */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-6 py-2">
                    <span className="text-base sm:text-[18px] font-semibold text-black sm:shrink-0">Date of Birth:</span>
                    {personalEditing ? (
                      <input
                        type="date"
                        value={displayPersonal.dateOfBirth}
                        onChange={(e) => setPersonalField('dateOfBirth', e.target.value)}
                        max={new Date().toISOString().slice(0, 10)}
                        className="text-base sm:text-[18px] text-black border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 w-full sm:max-w-[60%] transition"
                      />
                    ) : (
                      <span className="text-base sm:text-[18px] text-black sm:text-right break-words">
                        {formatDateDisplay(displayPersonal.dateOfBirth)}
                      </span>
                    )}
                  </div>

                  <SelectRow
                    label="Nationality:"
                    value={displayPersonal.nationality}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('nationality', v)}
                    options={NATIONALITIES}
                    placeholder="Select nationality…"
                  />

                  <SelectRow
                    label="Country:"
                    value={displayPersonal.country}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('country', v)}
                    options={countries.map((c) => c.name)}
                    placeholder="Select country…"
                  />

                  {/* ── Time Zone — options come from the "Time Zone"
                      doctype (fetchTimeZones()), not a hardcoded list.
                      Saved to Saler Profile.time_zone, which
                      BuyerMessages.tsx/SellerMessages.tsx read (via
                      useMyProfile()) to display chat timestamps in this
                      user's own time zone instead of the system's. ── */}
                  <SelectRow
                    label="Time Zone:"
                    value={displayPersonal.timeZone}
                    editing={personalEditing}
                    onChange={(v) => setPersonalField('timeZone', v)}
                    options={timeZones.map((tz) => tz.name)}
                    placeholder="Select time zone…"
                  />
                </>
              )}
          </SectionCard>

          {/* Shipping & Address */}
          <SectionCard
            title="Shipping & Address Information"
            editing={shippingEditing}
            saving={shippingMutation.isPending}
            onEdit={handleShippingEdit}
            onSave={handleShippingSave}
            onCancel={handleShippingCancel}
          >
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              : (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-6 py-2">
                    <span className="text-base sm:text-[18px] font-semibold text-black sm:shrink-0">Default Port:</span>
                    {shippingEditing ? (
                      <div className="relative w-full sm:max-w-[60%]">
                        <input
                          type="text"
                          value={displayShipping.defaultPort}
                          onFocus={() => setShowDropdown(true)}
                          onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
                          onChange={(e) => {
                            setShippingField('defaultPort', e.target.value)
                            setShowDropdown(true)
                          }}
                          placeholder="Default Port"
                          className="w-full text-base sm:text-[18px] text-black border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition"
                        />
                        {showDropdown && filteredPorts.length > 0 && (
                          <div className="absolute z-50 w-full mt-1 overflow-y-auto bg-white border border-gray-200 shadow-lg rounded-lg max-h-48">
                            {filteredPorts.map((port) => (
                              <div
                                key={port.name}
                                onClick={() => {
                                  setShippingField('defaultPort', port.name)
                                  setShowDropdown(false)
                                }}
                                className="px-3 py-2 text-[14px] text-gray-700 transition-colors cursor-pointer hover:bg-orange-50 hover:text-orange-600"
                              >
                                {port.name}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-base sm:text-[18px] text-black sm:text-right break-words">{displayShipping.defaultPort || '—'}</span>
                    )}
                  </div>

                  <InputRow label="Shipping Address:"         value={displayShipping.shippingAddress}        editing={shippingEditing} onChange={(v) => setShippingField('shippingAddress', v)} maxLength={MAX_ADDRESS_LENGTH} />
                  <InputRow label="Billing Address:"          value={displayShipping.billingAddress}         editing={shippingEditing} onChange={(v) => setShippingField('billingAddress', v)} maxLength={MAX_ADDRESS_LENGTH} />
                  <InputRow label="Preferred Shipping Route:" value={displayShipping.preferredShippingRoute} editing={shippingEditing} onChange={(v) => setShippingField('preferredShippingRoute', v)} maxLength={MAX_ROUTE_LENGTH} />
                </>
              )}
          </SectionCard>

          {/* Profile Completion */}
          <div className="p-4 sm:p-6 bg-white border border-gray-100 shadow-sm rounded-2xl">
            <h3 className="mb-4 text-base sm:text-[18px] font-semibold text-black">Complete Your Profile</h3>
            <div className="flex justify-center py-6">
              <CircularProgress percent={profileCompletion} />
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}