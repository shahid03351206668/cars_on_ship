import { fetchAPIAuthPost } from "./vehicles" // adjust to your actual import path
import { SYSTEM_TIMEZONE, zonedTimeToUtc } from "../lib/timezone"

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NotificationItem {
  name: string
  subject?: string
  creation: string
  operation?: string
  status?: string
  reference_doctype?: string
  reference_name?: string
  ip_address?: string
  user?: string
  custom_seen: 0 | 1
}

// ─── Formatting helpers ─────────────────────────────────────────────────────
// Shared by the header dropdown and (optionally) pages/Notifications.tsx's
// Account & Security section, so both render the same title/description/
// time logic instead of drifting apart.

function stripHtml(value: string): string {
  // Activity Log's `subject` often comes back with inline HTML, e.g.
  // `testingsales logged out: <strong>User Manually Logged Out</strong>`
  return value.replace(/<[^>]*>/g, "").trim()
}

export function getNotificationTitle(n: Pick<NotificationItem, "subject" | "operation">): string {
  if (n.subject) return stripHtml(n.subject)
  if (n.operation) return stripHtml(n.operation)
  return "Account Activity"
}

export function getNotificationDescription(
  n: Pick<NotificationItem, "reference_doctype" | "reference_name" | "status" | "user">
): string {
  const parts: string[] = []
  if (n.reference_doctype && n.reference_name) {
    parts.push(`${n.reference_doctype}: ${n.reference_name}`)
  } else if (n.status) {
    parts.push(n.status)
  }
  // who it was (email / username), not the IP address
  if (n.user) parts.push(n.user)
  return parts.length > 0 ? parts.join(" • ") : "System event"
}

// Frappe datetimes come back as "YYYY-MM-DD HH:mm:ss" in SYSTEM_TIMEZONE
// (Europe/London) — never UTC, never the viewer's own browser zone. Naively
// substituting "T" and handing that straight to `new Date()` makes the
// browser assume the string is already in ITS OWN local zone, which skews
// every relative time by that viewer's offset from London (e.g. a login
// that really happened 3 minutes ago showed as "9h ago" for a Tokyo
// viewer). zonedTimeToUtc resolves the true UTC instant first — same fix,
// same helper, already proven correct on the Notifications page
// (pages/saler/notifications.tsx / pages/buyer/notifications.tsx).
export function formatNotificationTime(creation: string | undefined | null): string {
  if (!creation) return ""
  const instant = zonedTimeToUtc(creation, SYSTEM_TIMEZONE)
  if (!instant || Number.isNaN(instant.getTime())) return ""
  const then = instant.getTime()
  const diffMs = Math.max(0, Date.now() - then)
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

// ─── API calls ────────────────────────────────────────────────────────────────

/**
 * Fetch the current user's 20 most recent Activity Log entries, including
 * the custom_seen flag.
 *
 * REQUIRED BACKEND METHOD (not yet implemented server-side — add this):
 *
 *   @frappe.whitelist()
 *   def get_recent():
 *       """Return this user's latest 20 Activity Log rows, most-recent
 *       first, each including: name, subject, creation, operation, status,
 *       reference_doctype, reference_name, ip_address, custom_seen (0|1).
 *       Filtered to Activity Log where user == frappe.session.user.
 *       """
 */
export async function getRecentNotifications(hideDismissed = false): Promise<NotificationItem[]> {
  const response = await fetchAPIAuthPost("cars_on_ship.notifications.get_recent", hideDismissed ? { hide_dismissed: "1" } : {})
  return response as NotificationItem[]
}

/**
 * Marks every currently-unseen Activity Log row for the current user as
 * seen (custom_seen = 1), in one server-side bulk update.
 *
 * REQUIRED BACKEND METHOD (not yet implemented server-side — add this):
 *
 *   @frappe.whitelist()
 *   def mark_all_seen():
 *       """Bulk-update Activity Log rows where user == frappe.session.user
 *       and custom_seen == 0, setting custom_seen = 1. No return value
 *       needed — the frontend updates its own cache optimistically.
 *       """
 */
export async function markAllNotificationsSeen(): Promise<void> {
  await fetchAPIAuthPost("cars_on_ship.notifications.mark_all_seen", {})
}