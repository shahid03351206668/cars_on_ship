// Ad lifetime on the seller side: which ads are expired / about to expire, and
// renewing them. Status ("Active" / "Deactive") and expiry_date live on the Ad;
// the daily job on the server flips expired ads to Deactive.

import { SYSTEM_TIMEZONE, zonedTimeToUtc } from "@/lib/timezone"
import { fetchAPIAuthPost } from "./vehicles"

export const RENEW_DAYS = 30
export const EXPIRING_SOON_DAYS = 3

const DAY = 24 * 60 * 60 * 1000

export interface AdLifecycleInfo {
  kind: "expiring" | "expired"
  /** Whole days until expiry (0 = today, negative = already past). */
  daysLeft: number
  listedOn: string
  expiresOn: string
  /** The expiry date a renewal would give (previous expiry, or today if later, + 30 days). */
  newExpiry: string
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

// "YYYY-MM-DD" -> that calendar day at local midnight
function parseDay(value?: string | null): number | null {
  if (!value) return null
  const [y, m, d] = value.slice(0, 10).split("-").map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d).getTime()
}

const formatDay = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })

interface LifecycleSource {
  status?: string | null
  expiry_date?: string | null
  creation?: string | null
}

// null = nothing to show for this ad (still has plenty of time, or an older
// ad with no expiry date at all).
export function getAdLifecycle(ad: LifecycleSource): AdLifecycleInfo | null {
  const expiry = parseDay(ad.expiry_date)
  if (expiry === null) return null

  const today = dayStart(new Date())
  const daysLeft = Math.round((expiry - today) / DAY)

  let kind: AdLifecycleInfo["kind"] | null = null
  if (ad.status === "Deactive" || daysLeft < 0) kind = "expired"
  else if (daysLeft <= EXPIRING_SOON_DAYS) kind = "expiring"
  if (!kind) return null

  const listed = ad.creation ? zonedTimeToUtc(ad.creation, SYSTEM_TIMEZONE) : null

  return {
    kind,
    daysLeft,
    listedOn: listed && !Number.isNaN(listed.getTime()) ? formatDay(dayStart(listed)) : "—",
    expiresOn: formatDay(expiry),
    newExpiry: formatDay(Math.max(expiry, today) + RENEW_DAYS * DAY),
  }
}

// "Listed on" / "Expires on" for the ad's own page; either is null when the
// ad has no such date (older ads were created before expiry existed).
export function getAdDates(ad: LifecycleSource): { listedOn: string | null; expiresOn: string | null } {
  const listed = ad.creation ? zonedTimeToUtc(ad.creation, SYSTEM_TIMEZONE) : null
  const expiry = parseDay(ad.expiry_date)
  return {
    listedOn: listed && !Number.isNaN(listed.getTime()) ? formatDay(dayStart(listed)) : null,
    expiresOn: expiry === null ? null : formatDay(expiry),
  }
}

/** An ad can be expired by hand only once it has been listed for this many months. */
export const MIN_MONTHS_TO_EXPIRE = 6

/** When the "Expire this car" switch becomes usable: 6 months after the ad was posted. */
export function manualExpireFrom(ad: LifecycleSource): { allowed: boolean; from: string | null } {
  const listed = ad.creation ? zonedTimeToUtc(ad.creation, SYSTEM_TIMEZONE) : null
  if (!listed || Number.isNaN(listed.getTime())) return { allowed: false, from: null }
  const from = new Date(listed)
  from.setMonth(from.getMonth() + MIN_MONTHS_TO_EXPIRE)
  return { allowed: from.getTime() <= Date.now(), from: formatDay(dayStart(from)) }
}

export async function expireAd(adName: string): Promise<{ status: string; expiry_date: string }> {
  const res = await fetchAPIAuthPost("cars_on_ship.ad_expiry.expire_ad", { ad_name: adName })
  return res as { status: string; expiry_date: string }
}

export async function renewAd(adName: string): Promise<{ status: string; expiry_date: string }> {
  const res = await fetchAPIAuthPost("cars_on_ship.ad_expiry.renew_ad", { ad_name: adName })
  return res as { status: string; expiry_date: string }
}

// For the seller's regular card lists (dashboard, My Cars tabs): an expired ad
// gets the "Expired" sticker and Message/Edit buttons, but not the renew
// footer — that lives in the Expired tab. Anything not expired gets nothing.
export function getExpiredBadge(ad: LifecycleSource): (AdLifecycleInfo & { compact: true }) | undefined {
  const info = getAdLifecycle(ad)
  return info?.kind === "expired" ? { ...info, compact: true } : undefined
}
