import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  dismissNotifications,
  getCosNotifications,
  markAllCosNotificationsRead,
  useCosUnread,
  type CosNotification,
} from "@/api/cosNotifications"
import {
  getNotificationDescription,
  getNotificationTitle,
  getRecentNotifications,
  markAllNotificationsSeen,
  type NotificationItem,
} from "@/api/notifications"
import NotificationPanel, { usePanelTabs, type PanelItem } from "./NotificationPanel"
import { useAuthStore } from "@/store/auth"
import NotificationUnseen from "../../assets/icons/Notification.svg"
import NotificationSeen from "../../assets/icons/Notification2.svg"

// The header bell of the Auction User and the Auctioneer. It works like the Buyer / Seller bell: the dot shows while
// something is unread; opening the bell lists what is new and marks it all as seen, so the dot goes away.
export default function BellMenu({ viewAllPath }: { viewAllPath: string }) {
  const panelTabs = usePanelTabs()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user?.name) ?? ""
  const { data: unreadCount = 0 } = useCosUnread()
  const bell = useQuery({
    queryKey: ["cos-notifications", "bell", user],
    queryFn: () => getCosNotifications(undefined, 20, true),
    enabled: !!user,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  })
  // login activity (Activity Log) — the same second source the Buyer / Seller bell shows, so every dashboard of one user
  // lists the same notifications
  const activity = useQuery({
    queryKey: ["header-notifications", user],
    queryFn: () => getRecentNotifications(true),
    enabled: !!user,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  })
  const markAll = useMutation({ mutationFn: () => markAllCosNotificationsRead() })
  const markActivitySeen = useMutation({ mutationFn: markAllNotificationsSeen })
  const hasUnseenActivity = (activity.data ?? []).some((n) => !n.custom_seen)

  const [open, setOpen] = useState(false)
  // what the list shows: the latest ones, each remembering if it was unread at the moment the bell was opened (they are
  // marked seen right away)
  const [shown, setShown] = useState<PanelItem[]>([])
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", esc)
    }
  }, [open])

  // x / Clear All: remember it on the server and drop it from the cached list, so it never shows in the bell again
  // (rows are keyed "cos-<name>" for COS notifications and "log-<name>" for login activity)
  const dismiss = (key: string) => {
    const name = key.slice(key.indexOf("-") + 1)
    if (key.startsWith("cos-")) {
      dismissNotifications({ cos: [name] })
      queryClient.setQueryData<CosNotification[]>(["cos-notifications", "bell", user], (old) => (old ?? []).filter((n) => n.name !== name))
    } else {
      dismissNotifications({ logs: [name] })
      queryClient.setQueryData<NotificationItem[]>(["header-notifications", user], (old) => (old ?? []).filter((n) => n.name !== name))
    }
  }
  const clearAll = () => {
    dismissNotifications({ all: true })
    queryClient.setQueryData<CosNotification[]>(["cos-notifications", "bell", user], [])
    queryClient.setQueryData<NotificationItem[]>(["header-notifications", user], [])
  }

  const toggle = () => {
    if (open) return setOpen(false)
    const unread = (bell.data ?? []).filter((n) => !n.is_read)
    setShown(
      [
        ...(bell.data ?? []).map((n) => ({
          key: `cos-${n.name}`,
          title: n.title,
          description: n.message ?? "",
          creation: n.creation,
          link: n.link,
          category: n.category,
          type: n.notification_type,
          unread: !n.is_read,
        })),
        ...(activity.data ?? []).map((n) => ({
          key: `log-${n.name}`,
          title: getNotificationTitle(n),
          description: getNotificationDescription(n),
          creation: n.creation,
          category: "Account & Security",
          unread: !n.custom_seen,
        })),
      ]
        .sort((x, y) => y.creation.localeCompare(x.creation))
        .slice(0, 20)
    )
    setOpen(true)
    if (hasUnseenActivity) {
      queryClient.setQueryData<NotificationItem[]>(["header-notifications", user], (old) => (old ?? []).map((n) => ({ ...n, custom_seen: 1 })))
      markActivitySeen.mutate()
    }
    if (unreadCount > 0 || unread.length > 0) {
      queryClient.setQueryData(["cos-notifications-unread"], { count: 0, by_category: {} })
      queryClient.setQueryData<CosNotification[]>(["cos-notifications", "bell", user], (old) => (old ?? []).map((n) => ({ ...n, is_read: 1 })))
      markAll.mutate(undefined, {
        onSettled: () => {
          queryClient.invalidateQueries({ queryKey: ["cos-notifications"] })
          queryClient.invalidateQueries({ queryKey: ["cos-notifications-unread"] })
        },
      })
    }
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" onClick={toggle} className="relative flex h-9 w-8 items-center justify-center rounded-[10px] transition-colors hover:bg-muted md:h-[37px] md:w-9" aria-label="Notifications" aria-expanded={open}>
        <img src={unreadCount > 0 || hasUnseenActivity ? NotificationUnseen : NotificationSeen} alt="" className="h-5 w-5 lg:h-[21px] lg:w-[21px]" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50">
          <NotificationPanel items={shown} isLoading={bell.isLoading || activity.isLoading} tabs={panelTabs} viewAllPath={viewAllPath} onClose={() => setOpen(false)} onDismiss={dismiss} onClearAll={clearAll} />
        </div>
      )}
    </div>
  )
}
