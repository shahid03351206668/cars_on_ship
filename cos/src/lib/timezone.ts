// src/lib/timezone.ts
//
// Shared timezone conversion helpers. Originally lived inline in
// Notifications.tsx (getTimezoneOffsetMinutes / zonedTimeToUtc /
// SYSTEM_TIMEZONE) — pulled out here so BuyerMessages.tsx and
// SellerMessages.tsx can reuse the exact same "naive datetime -> real
// UTC instant" conversion instead of re-implementing it, and so any
// future page needing the same thing has one place to import from.

// The site's System Settings time zone. Frappe stores every datetime
// field (Chat Message.sent_at, Activity Log.creation, etc.) as a naive
// string in THIS zone — never UTC, never the browser's local zone.
// Update this if System Settings > Time Zone is ever changed.
export const SYSTEM_TIMEZONE = 'Europe/London'

// Returns the offset (in minutes) to add to a UTC instant to get the
// local wall-clock time in `timeZone` at that instant — computed per-date
// so DST is handled correctly.
export function getTimezoneOffsetMinutes(instant: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const parts = dtf.formatToParts(instant).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = p.value
    return acc
  }, {})
  const asUTC = Date.UTC(
    Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second),
  )
  return (asUTC - instant.getTime()) / 60000
}

// Converts a naive "YYYY-MM-DD HH:mm:ss" string that represents a
// wall-clock time in `fromZone` into the real UTC instant it refers to.
export function zonedTimeToUtc(naive: string | undefined | null, fromZone: string): Date | null {
  if (!naive) return null
  const m = naive.replace(' ', 'T').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/)
  if (!m) return null
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number)
  const approxUtcMs = Date.UTC(y, mo - 1, d, h, mi, s)
  const offsetMin = getTimezoneOffsetMinutes(new Date(approxUtcMs), fromZone)
  return new Date(approxUtcMs - offsetMin * 60000)
}

// Takes a naive datetime string that's in SYSTEM_TIMEZONE (as every
// Frappe datetime field is) and formats it for display in `userTimeZone`
// — the actual person's own timezone preference, read off their Buyer
// Profile / Saler Profile `time_zone` field. Falls back to
// SYSTEM_TIMEZONE if the user has no time_zone set (e.g. new profile).
//
// This is the piece that was missing: Notifications.tsx (and, before
// this fix, BuyerMessages/SellerMessages) unwound the SYSTEM_TIMEZONE
// offset to get a true UTC instant, but then displayed that instant
// using `toLocaleString` with no `timeZone` option — which silently
// falls back to the BROWSER's local zone, not the user's chosen one.
// Passing `timeZone` explicitly here is what actually fixes that.
export function formatInUserTimezone(
  naiveDateTime: string,
  userTimeZone: string | undefined | null,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-GB',
): string {
  const instant = zonedTimeToUtc(naiveDateTime, SYSTEM_TIMEZONE)
  if (!instant || Number.isNaN(instant.getTime())) return ''
  return instant.toLocaleString(locale, { ...options, timeZone: userTimeZone || SYSTEM_TIMEZONE })
}

// Converts a real Date instant into a naive "YYYY-MM-DD HH:mm:ss" string
// representing that same instant's wall-clock time IN `timeZone` — the
// exact inverse of zonedTimeToUtc above, and the shape Frappe's own
// datetime fields (and therefore every `sent_at` that comes back from the
// backend) are always in.
//
// This exists specifically for OPTIMISTIC UI updates: when a message is
// sent, the frontend shows a temporary bubble immediately, before the
// backend confirms and returns its own `sent_at`. That temporary
// timestamp needs to be built with `new Date()` (a real instant) but then
// converted into the SAME naive-in-SYSTEM_TIMEZONE shape as a real
// backend `sent_at` — using `new Date().toISOString()` directly for that
// temporary value produces a real UTC string, which zonedTimeToUtc/
// formatInUserTimezone would then incorrectly treat as if it were a naive
// London wall-clock string and re-offset a second time, shifting the
// displayed time off by the zone's UTC offset (this was the "1 hour
// behind until reload" bug).
export function utcToZonedString(instant: Date, timeZone: string): string {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const parts = dtf.formatToParts(instant).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = p.value
    return acc
  }, {})
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

// Whether two instants fall on the same calendar day WHEN VIEWED in
// `timeZone` — used by the inbox list's "show time if today, else show
// date" logic. Comparing calendar days has to happen in a specific zone
// (Date.getDate()/getMonth()/getFullYear() alone use the BROWSER's local
// zone, which isn't necessarily the user's chosen timezone either).
export function isSameDayInTimeZone(a: Date, b: Date, timeZone: string): boolean {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
  })
  return fmt.format(a) === fmt.format(b)
}