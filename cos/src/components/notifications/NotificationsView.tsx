// Shared notifications page body — used by the buyer, the seller, the Auction User and the Auctioneer. The tabs
// (see tabs.ts) differ by role.
//
// Sources: COS Notification (everything the app sends, grouped by category =
// the tab) plus the Activity Log feed for Account & Security. A row is grey
// while unread, white once read; clicking it marks it read and opens its link.

import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { AlertCircle, ChevronRight } from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { getCsrfToken, BASE_URL } from "@/api/vehicles"
import {
  getNotificationTitle,
  getNotificationDescription,
  formatNotificationTime,
} from "@/api/notifications"
import {
  getCosNotifications,
  markCosNotificationRead,
  type CosNotification,
} from "@/api/cosNotifications"
import type { NotificationTab } from "./tabs"
import { useNotificationTabs } from "./useNotificationTabs"

// ─── Types ────────────────────────────────────────────────────────────────────

interface NotificationRow {
  id: string
  title: string
  description: string
  time: string
  creation: string
  unread: boolean
  link?: string | null
  cosName?: string
}

interface SectionState {
  title: string
  items: NotificationRow[]
  loading?: boolean
  error?: boolean
  signedOut?: boolean
}

// ─── Auth helpers (same "cos-auth" localStorage shape used across the app) ────

const getStoredAuth = (): { sid: string | null; user: string | null } => {
  try {
    const raw = localStorage.getItem("cos-auth")
    if (!raw) return { sid: null, user: null }
    const parsed = JSON.parse(raw) as {
      state?: { sid?: string; user?: string | { name?: string } }
    }
    const sid = parsed?.state?.sid ?? null
    const rawUser = parsed?.state?.user
    let user: string | null = null
    if (typeof rawUser === "string") user = rawUser
    else if (typeof rawUser === "object" && rawUser?.name) user = rawUser.name
    return { sid, user }
  } catch {
    return { sid: null, user: null }
  }
}

const authHeaders = (): Record<string, string> => {
  const { sid } = getStoredAuth()
  return {
    "X-Frappe-CSRF-Token": getCsrfToken(),
    ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
  }
}

// ─── Activity Log (Account & Security) ─────────────────────────────────────────

interface ActivityLogRecord {
  name: string
  subject?: string
  creation: string
  operation?: string
  status?: string
  reference_doctype?: string
  reference_name?: string
  ip_address?: string
}

const getRecentActivityLogs = async (user: string): Promise<ActivityLogRecord[]> => {
  const url = new URL(`/api/resource/Activity Log`, BASE_URL)
  url.searchParams.append("fields", JSON.stringify([
    "name", "subject", "creation", "operation", "status",
    "reference_doctype", "reference_name", "ip_address",
  ]))
  url.searchParams.append("filters", JSON.stringify([["user", "=", user]]))
  url.searchParams.append("order_by", "creation desc")
  url.searchParams.append("limit", "20")

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: authHeaders(),
  })
  if (!res.ok) throw new Error("Failed to fetch activity logs")
  const json = await res.json()
  return (json.data as ActivityLogRecord[]) ?? []
}

function activityLogToRow(log: ActivityLogRecord): NotificationRow {
  return {
    id: `log-${log.name}`,
    title: getNotificationTitle(log),
    description: getNotificationDescription(log),
    time: formatNotificationTime(log.creation),
    creation: log.creation,
    unread: false,
  }
}

function cosToRow(n: CosNotification): NotificationRow {
  return {
    id: `cos-${n.name}`,
    cosName: n.name,
    title: n.title,
    description: n.message ?? "",
    time: formatNotificationTime(n.creation),
    creation: n.creation,
    unread: !n.is_read,
    link: n.link,
  }
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────

const ALL = "All"

function TabBar({ tabs, active, onChange }: { tabs: string[]; active: string; onChange: (t: string) => void }) {
  return (
    <div className="mx-auto max-w-full overflow-x-auto rounded-[10px] bg-[#E8E8E8] p-[5px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-fit">
      <div role="tablist" className="flex min-w-max gap-1">
        {tabs.map((tab) => (
          <button
            key={tab}
            role="tab"
            type="button"
            aria-selected={active === tab}
            onClick={() => onChange(tab)}
            className={`h-[34px] whitespace-nowrap rounded-[8px] px-4 text-[14px] transition-colors sm:px-[22px] ${
              active === tab
                ? "bg-white font-medium text-[#212123] shadow-sm"
                : "text-[#656565] hover:text-[#212123]"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>
    </div>
  )
}

// ─── Section card ─────────────────────────────────────────────────────────────

function Row({ item, onOpen }: { item: NotificationRow; onOpen: (item: NotificationRow) => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(item) }}
      className={`group flex h-[60px] shrink-0 cursor-pointer items-center gap-3 rounded-[6px] px-[22px] transition-colors ${
        item.unread
          ? "bg-[#F4F4F4] hover:bg-[#EDEDED]"
          : "border border-[#EDEDED] bg-white hover:bg-[#FAFAFA]"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold leading-tight text-[#212123]">
          {item.title}
        </p>
        <p className="mt-0.5 truncate text-[14px] font-light leading-tight text-[#8B8B93]">
          {item.description}
        </p>
      </div>
      <span className="shrink-0 text-[13px] text-[#212123]">{item.time}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[#212123]" />
    </div>
  )
}

function RowSkeleton() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex h-[60px] shrink-0 animate-pulse items-center gap-3 rounded-[6px] bg-[#F4F4F4] px-[22px]">
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 rounded bg-gray-200" />
            <div className="h-3 w-1/2 rounded bg-gray-200" />
          </div>
          <div className="h-3 w-10 rounded bg-gray-200" />
        </div>
      ))}
    </>
  )
}

function SectionCard({
  section,
  onOpen,
}: {
  section: SectionState
  onOpen: (item: NotificationRow) => void
}) {
  const { title, items, loading, error, signedOut } = section

  return (
    <section className="rounded-[10px] bg-white py-5 pl-5 pr-3.5 sm:pl-[21px]">
      <h2 className="text-[20px] font-normal text-[#212123]">{title}</h2>

      <div className="mt-4 flex max-h-[276px] flex-col gap-[9px] overflow-y-auto pr-2.5 [scrollbar-color:#656565_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-[5px] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#656565] [&::-webkit-scrollbar-track]:bg-transparent">
        {signedOut && (
          <p className="py-8 text-center text-sm text-gray-400">Log in to view your notifications.</p>
        )}

        {!signedOut && loading && <RowSkeleton />}

        {!signedOut && error && (
          <div className="flex items-center justify-center gap-2 py-8 text-red-400">
            <AlertCircle className="h-4 w-4" />
            <p className="text-sm">Failed to load notifications.</p>
          </div>
        )}

        {!signedOut && !loading && !error && items.length === 0 && (
          <p className="py-8 text-center text-sm text-gray-400">No notifications available.</p>
        )}

        {!signedOut && !loading && !error && items.map((item) => (
          <Row key={item.id} item={item} onOpen={onOpen} />
        ))}
      </div>
    </section>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const COS_QUERY_KEY = ["cos-notifications", "page"]

export default function NotificationsView({ tabs: tabsOverride }: { tabs?: NotificationTab[] }) {
  // the tabs follow the person's roles, not the dashboard the page is opened from
  const roleTabs = useNotificationTabs().pageTabs
  const tabs = tabsOverride ?? roleTabs
  const [tab, setTab] = useState<string>(ALL)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = getStoredAuth()

  const cos = useQuery({
    queryKey: COS_QUERY_KEY,
    queryFn: () => getCosNotifications(undefined, 100),
    enabled: !!user,
    staleTime: 1000 * 30,
  })

  const activity = useQuery({
    queryKey: ["account-activity-logs", user],
    queryFn: () => getRecentActivityLogs(user as string),
    enabled: !!user,
    staleTime: 1000 * 60,
  })

  const markRead = useMutation({
    mutationFn: markCosNotificationRead,
    onMutate: (name) => {
      queryClient.setQueryData<CosNotification[]>(COS_QUERY_KEY, (old) =>
        (old ?? []).map((n) => (n.name === name ? { ...n, is_read: 1 } : n))
      )
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["cos-notifications"] })
      queryClient.invalidateQueries({ queryKey: ["cos-notifications-unread"] })
    },
  })

  const openRow = (item: NotificationRow) => {
    if (item.cosName && item.unread) markRead.mutate(item.cosName)
    if (item.link) navigate(item.link)
  }

  // each notification goes to the first tab it matches
  const placed = (cos.data ?? []).map((n) => ({ tab: tabs.find((t) => t.match(n))?.title, row: cosToRow(n) }))

  const sections: SectionState[] = tabs.map(({ title, activity: withActivity }) => {
    const own = placed.filter((c) => c.tab === title).map((c) => c.row)

    if (withActivity) {
      const merged = [...own, ...(activity.data ?? []).map(activityLogToRow)].sort((a, b) =>
        b.creation.localeCompare(a.creation)
      )
      return {
        title,
        items: merged,
        loading: !!user && (cos.isLoading || activity.isLoading),
        error: !!user && cos.isError && activity.isError,
        signedOut: !user,
      }
    }

    return {
      title,
      items: own,
      loading: !!user && cos.isLoading,
      error: !!user && cos.isError,
      signedOut: !user,
    }
  })

  const visible = tab === ALL ? sections : sections.filter((s) => s.title === tab)

  return (
    <div className="mx-auto w-full max-w-none py-2">
      <TabBar tabs={[ALL, ...tabs.map((t) => t.title)]} active={tab} onChange={setTab} />

      <div className="mx-auto mt-6 flex max-w-[748px] flex-col gap-[11px]">
        {visible.map((section) => (
          <SectionCard key={section.title} section={section} onOpen={openRow} />
        ))}
      </div>
    </div>
  )
}
