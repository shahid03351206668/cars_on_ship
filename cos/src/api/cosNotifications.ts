// COS Notification inbox + following a seller. Server side: cars_on_ship/cos_notify.py.

import { useQuery } from "@tanstack/react-query"
import { fetchAPIAuth, fetchAPIAuthPost } from "./vehicles"

export interface CosNotification {
  name: string
  category: string
  notification_type: string
  title: string
  message?: string | null
  link?: string | null
  actor?: string | null
  is_read: 0 | 1
  creation: string
}

export const getCosNotifications = (category?: string, limit = 50) =>
  fetchAPIAuthPost<CosNotification[]>("cars_on_ship.cos_notify.get_notifications", {
    ...(category ? { category } : {}),
    limit: String(limit),
  })

export const getCosUnreadCount = () =>
  fetchAPIAuthPost<{ count: number; by_category: Record<string, number> }>(
    "cars_on_ship.cos_notify.get_unread_notification_count",
    {}
  )

export const markCosNotificationRead = (name: string) =>
  fetchAPIAuthPost("cars_on_ship.cos_notify.mark_notification_read", { name })

export const markAllCosNotificationsRead = (category?: string) =>
  fetchAPIAuthPost("cars_on_ship.cos_notify.mark_all_notifications_read", category ? { category } : {})

// ── Following a seller ───────────────────────────────────────────────────

export interface FollowState {
  following: boolean
  followers: number
}

export const getFollowStatus = (seller: string) =>
  fetchAPIAuth<FollowState>("cars_on_ship.cos_notify.get_follow_status", { seller })

export const followSeller = (seller: string) =>
  fetchAPIAuthPost<FollowState>("cars_on_ship.cos_notify.follow_seller", { seller })

export const unfollowSeller = (seller: string) =>
  fetchAPIAuthPost<FollowState>("cars_on_ship.cos_notify.unfollow_seller", { seller })

/** How many notifications the signed-in user has not read (refreshes when a live notification arrives). */
export const useCosUnread = () =>
  useQuery({ queryKey: ["cos-notifications-unread"], queryFn: getCosUnreadCount, staleTime: 30 * 1000, select: (d) => d.count })
