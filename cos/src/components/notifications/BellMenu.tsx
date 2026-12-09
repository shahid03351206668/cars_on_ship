import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { X } from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  getCosNotifications,
  markAllCosNotificationsRead,
  useCosUnread,
  type CosNotification,
} from "@/api/cosNotifications"
import { formatNotificationTime } from "@/api/notifications"
import { useAuthStore } from "@/store/auth"
import NotificationUnseen from "../../assets/icons/Notification.svg"
import NotificationSeen from "../../assets/icons/Notification2.svg"

// The header bell of the Auction User and the Auctioneer. It works like the Buyer / Seller bell: the dot shows while
// something is unread; opening the bell lists what is new and marks it all as seen, so the dot goes away.
export default function BellMenu({ viewAllPath }: { viewAllPath: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user?.name) ?? ""
  const { data: unreadCount = 0 } = useCosUnread()
  const bell = useQuery({
    queryKey: ["cos-notifications", "bell", user],
    queryFn: () => getCosNotifications(undefined, 20),
    enabled: !!user,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  })
  const markAll = useMutation({ mutationFn: () => markAllCosNotificationsRead() })

  const [open, setOpen] = useState(false)
  // what the list shows: the unread ones at the moment the bell was opened (they are marked seen right away)
  const [shown, setShown] = useState<CosNotification[]>([])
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

  const toggle = () => {
    if (open) return setOpen(false)
    const unread = (bell.data ?? []).filter((n) => !n.is_read)
    setShown(unread)
    setOpen(true)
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

  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" onClick={toggle} className="relative flex h-9 w-8 items-center justify-center rounded-[10px] transition-colors hover:bg-muted md:h-[37px] md:w-9" aria-label="Notifications" aria-expanded={open}>
        <img src={unreadCount > 0 ? NotificationUnseen : NotificationSeen} alt="" className="h-5 w-5 lg:h-[21px] lg:w-[21px]" />
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-[min(92vw,340px)] overflow-hidden rounded-xl border border-gray-100 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-3">
            <span className="text-sm font-semibold text-gray-900">Notifications</span>
            <button type="button" onClick={() => setOpen(false)} className="text-gray-400 transition-colors hover:text-gray-600" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-80 divide-y divide-gray-50 overflow-y-auto">
            {bell.isLoading ? (
              <div className="flex items-center justify-center py-10">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#FC7844] border-t-transparent" />
              </div>
            ) : shown.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10">
                <span className="text-2xl">🔔</span>
                <p className="text-xs text-gray-400">No unread notifications</p>
              </div>
            ) : (
              shown.map((n) => (
                <div
                  key={n.name}
                  role={n.link ? "button" : undefined}
                  onClick={n.link ? () => go(n.link as string) : undefined}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left ${n.link ? "cursor-pointer hover:bg-gray-50" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-900">{n.title}</p>
                    <p className="truncate text-xs text-gray-500">{n.message ?? ""}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-gray-400">{formatNotificationTime(n.creation)}</span>
                </div>
              ))
            )}
          </div>
          <div className="border-t border-gray-100">
            <button type="button" onClick={() => go(viewAllPath)} className="w-full py-3 text-xs font-semibold text-[#FC7844] transition-colors hover:bg-orange-50">
              View all notifications →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
