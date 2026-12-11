import { ChevronDown, Search, X } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'

import { getStoredSid, getCsrfToken } from '@/api/auth'
import { getMyInbox } from '@/api/useChat'
import type { InboxRoom } from '@/api/useChat'
import {
  getRecentNotifications,
  markAllNotificationsSeen,
  getNotificationTitle,
  getNotificationDescription,
  formatNotificationTime,
  type NotificationItem,
} from '@/api/notifications'
import { getCosNotifications, markAllCosNotificationsRead, type CosNotification } from '@/api/cosNotifications'
import CurrencySwitcher from '@/components/ui/CurrencySwitcher'
import { useAuthStore } from '@/store/auth'
import { useLogoutConfirm } from '@/store/logoutConfirm'
import { useUnreadCount } from '@/hooks/useUnreadCount'
import { useMakeModelIndex } from '@/hooks/useMakeModelIndex'
import { useAdSearchSuggestions, filterAdSuggestions, type AdSearchSuggestion } from '@/hooks/useAdSearchSuggestions'
import { parseVehicleSearch, type ParsedVehicleSearch } from '@/lib/parseVehicleSearch'
import CarsOnShip from "../../../assets/icons/CarsOnShip.svg";
import Message from "../../../assets/icons/Message.svg";
import Message2 from "../../../assets/icons/Message2.svg";
// Same seen/unseen naming convention as Message/Message2 above:
// NotificationUnseen (bare "Notification.svg") shows when there's unseen
// activity, NotificationSeen ("Notification2.svg") is the default/seen state.
import NotificationUnseen from "../../../assets/icons/Notification.svg";
import NotificationSeen from "../../../assets/icons/Notification2.svg";

const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

// ─── Types ───────────────────────────────────────────────────
interface ProfileSnippet {
  full_name: string
  image: string | null
}

type OpenDropdown = 'message' | 'notification' | null

// ─── Fetchers ─────────────────────────────────────────────────
async function fetchProfileSnippet(role: 'buyer' | 'seller'): Promise<ProfileSnippet> {
  const sid = getStoredSid()
  const res = await fetch(
    `${BASE_URL}/api/method/cars_on_ship.api.get_my_profile?role=${role}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Frappe-CSRF-Token': getCsrfToken(),
        ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
      },
    }
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  return data.message as ProfileSnippet
}

// ─── Avatar ───────────────────────────────────────────────────
function avatarFallback(name: string) {
  return name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2)
}

function RoomAvatar({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  const [imgError, setImgError] = useState(false)
  if (src && !imgError) {
    return (
      <img src={src} alt={name} style={{ width: size, height: size }}
        className="rounded-full object-cover flex-shrink-0"
        onError={() => setImgError(true)} />
    )
  }
  return (
    <div style={{ width: size, height: size, fontSize: size * 0.36 }}
      className="rounded-full bg-gray-200 flex items-center justify-center text-gray-600 font-semibold flex-shrink-0">
      {avatarFallback(name || '?')}
    </div>
  )
}

// ─── Unread Dropdown (messages) ─────────────────────────────────
function UnreadDropdown({ rooms, viewAllPath, onClose }: {
  rooms: InboxRoom[]
  viewAllPath: string
  onClose: () => void
}) {
  const navigate = useNavigate()

  const handleRoomClick = (room: InboxRoom) => {
    // Use the ROOM's own role (not the page you happen to be viewing) to
    // build the correct link — a room where you're "Sales User" should
    // open under /seller/messages even if you clicked the dropdown while
    // browsing the buyer dashboard, and vice versa.
    const roomRole: 'buyer' | 'seller' = room.my_role === 'Buyer' ? 'buyer' : 'seller'
    const params = new URLSearchParams({
      room: room.room_id,
      [roomRole === 'buyer' ? 'seller' : 'buyer']: room.other_user,
    })
    navigate(`/${roomRole}/messages?${params.toString()}`)
    onClose()
  }

  return (
    <div className="w-[min(92vw,320px)] bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50">
        <span className="text-sm font-semibold text-gray-900">Unread Messages</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
        {rooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 gap-2">
            <span className="text-2xl">💬</span>
            <p className="text-xs text-gray-400">No unread messages</p>
          </div>
        ) : (
          rooms.map((room) => (
            <button key={room.room_id} onClick={() => handleRoomClick(room)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left">
              <RoomAvatar src={room.other_user_avatar} name={room.other_user_full_name || room.other_user} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-gray-900 truncate">
                    {room.other_user_full_name || room.other_user}
                  </span>
                  {room.unread_count > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#FC7844] text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                      {room.unread_count > 9 ? '9+' : room.unread_count}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 truncate">{room.last_message || 'No messages yet'}</p>
              </div>
            </button>
          ))
        )}
      </div>

      <div className="border-t border-gray-100">
        <button
          onClick={() => { navigate(viewAllPath); onClose() }}
          className="w-full py-3 text-xs font-semibold text-[#FC7844] hover:bg-orange-50 transition-colors">
          View all messages →
        </button>
      </div>
    </div>
  )
}

// ─── Notification Dropdown ───────────────────────────────────────
// Deliberately no unread dot / bold styling per row — same "keep it
// simple, no read/unread visual" decision already applied on the full
// Notifications page.
interface BellItem {
  key: string
  title: string
  description: string
  creation: string
  link?: string | null
}

function NotificationDropdown({
  items,
  isLoading,
  viewAllPath,
  onClose,
}: {
  items: BellItem[]
  isLoading: boolean
  viewAllPath: string
  onClose: () => void
}) {
  const navigate = useNavigate()

  return (
    <div className="w-[min(92vw,340px)] bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50">
        <span className="text-sm font-semibold text-gray-900">Notifications</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
        {isLoading ? (
          <div className="flex items-center justify-center py-10">
            <div className="w-6 h-6 border-2 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 gap-2">
            <span className="text-2xl">🔔</span>
            <p className="text-xs text-gray-400">No unread notifications</p>
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.key}
              role={n.link ? 'button' : undefined}
              onClick={n.link ? () => { navigate(n.link as string); onClose() } : undefined}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left ${n.link ? 'cursor-pointer hover:bg-gray-50' : ''}`}
            >
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">{n.title}</p>
                <p className="text-xs text-gray-500 truncate">{n.description}</p>
              </div>
              <span className="text-[11px] text-gray-400 shrink-0">{formatNotificationTime(n.creation)}</span>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-gray-100">
        <button
          onClick={() => { navigate(viewAllPath); onClose() }}
          className="w-full py-3 text-xs font-semibold text-[#FC7844] hover:bg-orange-50 transition-colors">
          View all notifications →
        </button>
      </div>
    </div>
  )
}

// ─── Header ───────────────────────────────────────────────────
type HeaderProps = {
  onLogoClick?: () => void
  searchPlaceholder?: string
  actions?: React.ReactNode
  profileSettingsUrl?: string
}

export default function Header({
  onLogoClick,
  searchPlaceholder = 'Search...',
  actions,
  profileSettingsUrl = '/buyer/profile-settings',
}: HeaderProps) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const queryClient = useQueryClient()
  const role: 'buyer' | 'seller' = pathname.startsWith('/seller') || pathname.startsWith('/app')
    ? 'seller'
    : 'buyer'

  // Only one of the two header dropdowns (message / notification) can be
  // open at a time — this single piece of state replaces what used to be
  // a standalone boolean just for messages, so the position/outside-click/
  // scroll/escape handling below can cover both without being duplicated.
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null)
  const [unreadRooms, setUnreadRooms] = useState<InboxRoom[]>([])
  const [inboxLoading, setInboxLoading] = useState(false)

  // The message/notification icons live inside a horizontally-scrollable
  // row (needed so all header icons/buttons fit on mobile). A dropdown
  // positioned with `absolute` inside a scrollable ancestor gets clipped by
  // that ancestor's overflow, so instead we portal the dropdown to
  // document.body and position it with `fixed` coordinates computed from
  // the button itself.
  const messageWrapperRef = useRef<HTMLDivElement>(null)
  const messageButtonRef = useRef<HTMLButtonElement>(null)
  const notifWrapperRef = useRef<HTMLDivElement>(null)
  const notifButtonRef = useRef<HTMLButtonElement>(null)
  const portalDropdownRef = useRef<HTMLDivElement>(null)
  const [dropdownPos, setDropdownPos] = useState<{ top: number; right: number } | null>(null)

  const currentUser = useAuthStore((s) => s.user?.name) ?? ""
  const logout = useAuthStore((s) => s.logout)
  const askLogout = useLogoutConfirm((s) => s.ask)
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef<HTMLDivElement>(null)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const profileButtonRef = useRef<HTMLButtonElement>(null)
  const [profilePos, setProfilePos] = useState<{ top: number; left: number; width: number } | null>(null)
  const unreadTotal = useUnreadCount(currentUser)

  // ── Notifications (Activity Log) ────────────────────────────────────────
  const { data: notifications = [], isLoading: notifLoading } = useQuery({
    queryKey: ['header-notifications', currentUser],
    queryFn: getRecentNotifications,
    enabled: !!currentUser,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: true,
  })

  // ── Notifications (COS Notification) ────────────────────────────────────
  const { data: cosNotifs = [], isLoading: cosLoading } = useQuery({
    queryKey: ['cos-notifications', 'bell', currentUser],
    queryFn: () => getCosNotifications(undefined, 20),
    enabled: !!currentUser,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: true,
  })

  const hasUnseenNotifications =
    notifications.some((n) => !n.custom_seen) || cosNotifs.some((n) => !n.is_read)

  // What the dropdown actually displays — a snapshot of "currently unseen"
  // items taken at the moment it opens, BEFORE the cache is flipped to
  // seen. If it rendered straight from the queries, the list would always
  // look empty (the flip happens immediately on open) while the icon state
  // still updates right away.
  const [displayedUnseen, setDisplayedUnseen] = useState<BellItem[]>([])

  const { mutate: markSeen } = useMutation({ mutationFn: markAllNotificationsSeen })
  const { mutate: markCosRead } = useMutation({ mutationFn: () => markAllCosNotificationsRead() })

  const handleNotifButtonClick = () => {
    setOpenDropdown((prev) => {
      const opening = prev !== 'notification'
      if (opening) {
        const unseenActivity = notifications.filter((n) => !n.custom_seen)
        const unreadCos = cosNotifs.filter((n) => !n.is_read)

        const snapshot: BellItem[] = [
          ...unreadCos.map((n) => ({
            key: `cos-${n.name}`,
            title: n.title,
            description: n.message ?? '',
            creation: n.creation,
            link: n.link,
          })),
          ...unseenActivity.map((n) => ({
            key: `log-${n.name}`,
            title: getNotificationTitle(n),
            description: getNotificationDescription(n),
            creation: n.creation,
          })),
        ].sort((a, b) => b.creation.localeCompare(a.creation))
        setDisplayedUnseen(snapshot)

        if (unseenActivity.length > 0) {
          queryClient.setQueryData<NotificationItem[]>(
            ['header-notifications', currentUser],
            (old) => (old ?? []).map((n) => ({ ...n, custom_seen: 1 }))
          )
          markSeen()
        }
        if (unreadCos.length > 0) {
          queryClient.setQueryData<CosNotification[]>(
            ['cos-notifications', 'bell', currentUser],
            (old) => (old ?? []).map((n) => ({ ...n, is_read: 1 }))
          )
          markCosRead(undefined, {
            onSettled: () => queryClient.invalidateQueries({ queryKey: ['cos-notifications'] }),
          })
        }
      }
      return opening ? 'notification' : null
    })
  }

  // ── Search bar ──────────────────────────────────────────────────────────
  // Typing "suzuki alto 2022", "alto 2022", "land cruiser 2001", "honda
  // city", "honda 2002" all parse to { make, model, yearFrom, yearTo } —
  // order-independent. Submits redirect to /buyer or /seller depending on
  // which dashboard the user is currently in. Submitting an EMPTY search
  // clears whatever filters are currently applied there.
  const [searchValue, setSearchValue] = useState('')
  const { makes, models } = useMakeModelIndex()

  // Suggestion dropdown, sourced from real ad inventory (not the static
  // catalog) — only what's actually available shows up. The underlying
  // ads fetch stays dormant (`enabled: false`) until the user types their
  // first character, so pages where nobody ever touches search pay no
  // extra network cost.
  const [suggestionsActive, setSuggestionsActive] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const searchWrapperRef = useRef<HTMLDivElement>(null)
  // Portaled to document.body (see the dropdown's render below) — same
  // reasoning as the message/notification dropdowns further down: this
  // sits inside the sticky <header>, which establishes its own stacking
  // context, so no z-index on a plain absolutely-positioned descendant
  // can ever beat a later sibling (page content — a CarCard, a chat
  // panel, a profile image, etc.) that starts its own stacking context.
  // Escaping to body + `position: fixed` sidesteps that entirely instead
  // of chasing z-index values.
  const searchPortalRef = useRef<HTMLDivElement>(null)
  const [searchDropdownPos, setSearchDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const { suggestions } = useAdSearchSuggestions(suggestionsActive)

  const filteredSuggestions = useMemo(
    () => filterAdSuggestions(suggestions, searchValue),
    [suggestions, searchValue]
  )

  useEffect(() => {
    if (!showSuggestions) return
    const handle = (e: MouseEvent) => {
      const target = e.target as Node
      // Once portaled, the dropdown is no longer a DOM descendant of
      // searchWrapperRef — has to be checked separately or every click
      // inside it would immediately close it.
      const clickedWrapper = searchWrapperRef.current?.contains(target)
      const clickedPortal = searchPortalRef.current?.contains(target)
      if (!clickedWrapper && !clickedPortal) {
        setShowSuggestions(false)
      }
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [showSuggestions])

  // Compute where the portaled suggestions dropdown should sit (fixed to
  // viewport, matching the search input's own left edge and width) every
  // time it opens — same technique as the message/notification dropdowns'
  // position effect further down.
  useEffect(() => {
    if (!showSuggestions) return
    const wrapperEl = searchWrapperRef.current
    if (!wrapperEl) return
    const rect = wrapperEl.getBoundingClientRect()
    setSearchDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width })
  }, [showSuggestions])

  // Close on scroll/resize instead of re-tracking position every frame —
  // same as the message/notification dropdowns. Registered in the capture
  // phase so it also sees scrolls from inside the dropdown's own
  // overflow-y-auto list; those are excluded below so scrolling the
  // suggestion list itself doesn't close it.
  useEffect(() => {
    if (!showSuggestions) return
    const handleScroll = (e: Event) => {
      const target = e.target as Node | null
      if (target && searchPortalRef.current?.contains(target)) return
      setShowSuggestions(false)
    }
    const handleResize = () => setShowSuggestions(false)
    window.addEventListener('resize', handleResize)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [showSuggestions])

  const goToSearch = useCallback((searchFilters: ParsedVehicleSearch) => {
    navigate(role === 'seller' ? '/seller' : '/buyer', { state: { searchFilters } })
  }, [role, navigate])

  const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setSearchValue(val)
    if (!suggestionsActive) setSuggestionsActive(true)
    setShowSuggestions(val.trim().length > 0)
  }, [suggestionsActive])

  const handleSearchSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault()
    setShowSuggestions(false)
    const trimmed = searchValue.trim()

    if (!trimmed) {
      // Empty search + hit Search/Enter = clear whatever filters are
      // currently applied on whichever dashboard we're in.
      goToSearch({ reset: true })
      return
    }

    const parsed = parseVehicleSearch(trimmed, makes, models)
    goToSearch({
      make: parsed.make,
      model: parsed.model,
      yearFrom: parsed.yearFrom,
      yearTo: parsed.yearTo,
    })
  }, [searchValue, makes, models, goToSearch])

  const handleSuggestionClick = useCallback((s: AdSearchSuggestion) => {
    setSearchValue(s.label)
    setShowSuggestions(false)
    // Suggestion came straight from real ad data — use it exactly as-is
    // rather than re-parsing the label text.
    goToSearch({ make: s.make, model: s.model, yearFrom: s.year, yearTo: s.year })
  }, [goToSearch])

  const handleClearSearch = useCallback(() => {
    setSearchValue('')
    setShowSuggestions(false)
  }, [])

  const loadUnreadRooms = useCallback(() => {
    setInboxLoading(true)
    // getMyInbox() returns EVERY room the current user belongs to, across
    // BOTH roles they might hold (Buyer in one chat, Sales User in
    // another — my_role is per-room, not per-account). The dropdown
    // should surface all of them regardless of which dashboard page
    // you're currently viewing — filtering by the page's role was the
    // bug: it hid unread rooms whenever my_role for that room didn't
    // match whatever page you happened to be standing on.
    getMyInbox()
      .then((rooms) => {
        setUnreadRooms(rooms.filter((room) => room.unread_count > 0))
      })
      .catch((err) => {
        console.error('[Header] loadUnreadRooms failed:', err)
      })
      .finally(() => setInboxLoading(false))
  }, [])

  useEffect(() => {
    if (openDropdown === 'message') loadUnreadRooms()
  }, [openDropdown, loadUnreadRooms])

  // Compute where the portaled dropdown should sit (fixed to viewport,
  // anchored under whichever button opened it) every time it opens.
  // Clamped so it can never overflow the left edge of the viewport — the
  // message/notification buttons aren't the last icon in their row
  // (profile chip follows), so anchoring purely to the button's own right
  // edge could otherwise push the dropdown's left side off-screen on
  // narrow phones.
  useEffect(() => {
    if (!openDropdown) return
    const buttonEl = openDropdown === 'message' ? messageButtonRef.current : notifButtonRef.current
    if (!buttonEl) return
    const rect = buttonEl.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    // Keep in sync with the dropdowns' own "w-[min(92vw,320px|340px)]" class.
    const dropdownWidth = Math.min(viewportWidth * 0.92, openDropdown === 'message' ? 320 : 340)
    const margin = 8 // minimum breathing room from either viewport edge
    const idealRight = viewportWidth - rect.right
    const maxAllowedRight = Math.max(margin, viewportWidth - dropdownWidth - margin)
    setDropdownPos({
      top: rect.bottom + 8,
      right: Math.min(idealRight, maxAllowedRight),
    })
  }, [openDropdown])

  useEffect(() => {
    if (!openDropdown) return
    const handle = (e: MouseEvent) => {
      const target = e.target as Node
      const clickedMessageBtn = messageWrapperRef.current?.contains(target)
      const clickedNotifBtn = notifWrapperRef.current?.contains(target)
      const clickedPortal = portalDropdownRef.current?.contains(target)
      if (!clickedMessageBtn && !clickedNotifBtn && !clickedPortal) {
        setOpenDropdown(null)
      }
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [openDropdown])

  // Close on scroll/resize instead of trying to re-track position on every
  // frame — simpler and avoids the dropdown drifting away from the button.
  // IMPORTANT: this listener is registered in the capture phase (`true`),
  // which means it also fires for scroll events from elements INSIDE the
  // dropdown itself (e.g. the notification list's own internal
  // overflow-y-auto) — not just the page behind it. Without the check
  // below, scrolling the dropdown's own content immediately closed it.
  // Only page/background scrolls (where the event target is NOT inside
  // the portaled dropdown) should close it.
  useEffect(() => {
    if (!openDropdown) return
    const handleScroll = (e: Event) => {
      const target = e.target as Node | null
      if (target && portalDropdownRef.current?.contains(target)) return
      setOpenDropdown(null)
    }
    const handleResize = () => setOpenDropdown(null)
    window.addEventListener('resize', handleResize)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [openDropdown])

  useEffect(() => {
    if (!openDropdown) return
    const handle = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenDropdown(null) }
    document.addEventListener('keydown', handle)
    return () => document.removeEventListener('keydown', handle)
  }, [openDropdown])

  // The menu is fixed to the screen and kept fully inside it, wherever the
  // profile button ends up on a narrow header.
  const toggleProfile = () => {
    if (profileOpen) {
      setProfileOpen(false)
      return
    }
    const rect = profileButtonRef.current?.getBoundingClientRect()
    if (rect) {
      const width = Math.min(220, window.innerWidth - 16)
      const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8)
      setProfilePos({ top: rect.bottom + 8, left, width })
    }
    setProfileOpen(true)
  }

  // Close the profile menu on an outside click / Escape.
  useEffect(() => {
    if (!profileOpen) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (!profileRef.current?.contains(target) && !profileMenuRef.current?.contains(target)) setProfileOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setProfileOpen(false) }
    const close = () => setProfileOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [profileOpen])

  const { data: profile } = useQuery({
    queryKey: ['profile-snippet', role],
    queryFn: () => fetchProfileSnippet(role),
    staleTime: Infinity,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  })

  const avatarSrc = profile?.image
    ? `${BASE_URL}${profile.image}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.full_name ?? 'User')}&background=f97316&color=fff`

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-6 md:min-h-[64px] lg:flex-nowrap lg:gap-x-4">
        <button
          type="button"
          onClick={onLogoClick}
          className="mr-auto flex shrink-0 items-center"
          aria-label="Cars on Ship — home"
        >
          <img src={CarsOnShip} alt="Cars on Ship" className="h-8 w-auto sm:h-9" />
        </button>

        {/* Search: its own full-width row on phones (with the main action beside
            it), in the middle of the bar from tablet up. */}
        <div className="order-3 flex w-full min-w-0 items-center gap-2 lg:order-2 lg:w-auto">
          <div ref={searchWrapperRef} className="relative min-w-0 flex-1 lg:w-[310px] lg:flex-none">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <input
              type="text"
              value={searchValue}
              onChange={handleSearchChange}
              onFocus={() => { if (searchValue.trim()) setShowSuggestions(true) }}
              placeholder={searchPlaceholder}
              className="
                w-full text-black bg-[#f5f5f5] border border-border rounded-[10px]
                outline-none focus:border-primary/40 transition-colors
                placeholder:text-gray-500
                h-9 md:h-[37px]
                pl-3 md:pl-4 pr-16 md:pr-20
                text-xs md:text-[13px]
              "
            />
            {searchValue && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-9 md:right-11 w-6 h-6 md:w-7 md:h-7 p-0 flex items-center justify-center shrink-0 text-gray-400 hover:text-gray-600 transition-colors"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5 md:w-4 md:h-4" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 md:right-2 w-6 h-6 md:w-7 md:h-7 p-0 flex items-center justify-center shrink-0"
              aria-label="Search"
            >
              <Search className="w-4 h-4 text-black" />
            </button>
          </form>

          {showSuggestions && filteredSuggestions.length > 0 && searchDropdownPos && createPortal(
            <div
              ref={searchPortalRef}
              style={{
                position: 'fixed',
                top: searchDropdownPos.top,
                left: searchDropdownPos.left,
                width: searchDropdownPos.width,
              }}
              className="bg-white border border-gray-200 rounded-lg shadow-xl max-h-64 overflow-y-auto z-[2147483647]"
            >
              {filteredSuggestions.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => handleSuggestionClick(s)}
                  className="w-full text-left px-3 py-2 text-xs lg:text-sm text-gray-800 hover:bg-gray-50 transition-colors truncate"
                >
                  {s.label}
                </button>
              ))}
            </div>,
            document.body
          )}
          </div>
          {/* Tablets: the action buttons sit right beside the search. */}
          {actions && <div className="hidden min-w-0 max-w-[65%] items-center gap-2 overflow-x-auto md:flex lg:hidden [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">{actions}</div>}
        </div>

        {/* Phones: every action button (Switch to … and the main one) gets its own
            row under the search, sharing the width equally. */}
        {actions && <div className="order-4 flex w-full items-center gap-2 overflow-x-auto md:hidden [&>*]:flex-1 [&>button]:justify-center [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">{actions}</div>}

        <div className="order-2 ml-auto flex min-w-0 items-center gap-1 sm:gap-3 lg:order-3 lg:ml-0 lg:gap-4">
          {actions && (
            <div className="hidden min-w-0 flex-nowrap items-center gap-2 overflow-x-auto lg:flex lg:gap-3 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {actions}
            </div>
          )}

          <div className="flex items-center gap-0">
          <CurrencySwitcher className="mr-1 sm:mr-2" />
          {/* Message icon */}
          <div ref={messageWrapperRef} className="relative shrink-0">
            <button
              ref={messageButtonRef}
              onClick={() => setOpenDropdown((p) => (p === 'message' ? null : 'message'))}
              className="
                relative flex items-center justify-center rounded-[10px]
                transition-colors hover:bg-muted
                h-9 w-8 md:h-[37px] md:w-9
              "
            >
              <img
                src={unreadTotal > 0 ? Message : Message2}
                alt="message"
                className="h-[23px] w-[23px] lg:h-[27px] lg:w-[27px]"
              />
              {unreadTotal > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-0.5 rounded-full bg-[#FC7844] text-white text-[9px] font-bold flex items-center justify-center leading-none">
                  {unreadTotal > 99 ? '99+' : unreadTotal}
                </span>
              )}
            </button>

            {openDropdown === 'message' && dropdownPos && createPortal(
              <div
                ref={portalDropdownRef}
                style={{ position: 'fixed', top: dropdownPos.top, right: dropdownPos.right }}
                className="z-50"
              >
                {inboxLoading ? (
                  <div className="w-[min(92vw,320px)] bg-white rounded-xl shadow-xl border border-gray-100 flex items-center justify-center py-10">
                    <div className="w-6 h-6 border-2 border-[#FC7844] border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : (
                  <UnreadDropdown
                    rooms={unreadRooms}
                    viewAllPath={role === 'seller' ? '/seller/messages' : '/buyer/messages'}
                    onClose={() => setOpenDropdown(null)}
                  />
                )}
              </div>,
              document.body
            )}
          </div>

          {/* Notification icon */}
          <div ref={notifWrapperRef} className="relative shrink-0">
            <button
              ref={notifButtonRef}
              onClick={handleNotifButtonClick}
              className="
                relative flex items-center justify-center rounded-[10px]
                transition-colors hover:bg-muted
                h-9 w-8 md:h-[37px] md:w-9
              "
            >
              <img
                src={hasUnseenNotifications ? NotificationUnseen : NotificationSeen}
                alt="notification"
                className="h-5 w-5 lg:h-[21px] lg:w-[21px]"
              />
            </button>

            {openDropdown === 'notification' && dropdownPos && createPortal(
              <div
                ref={portalDropdownRef}
                style={{ position: 'fixed', top: dropdownPos.top, right: dropdownPos.right }}
                className="z-50"
              >
                <NotificationDropdown
                  items={displayedUnseen}
                  isLoading={notifLoading || cosLoading}
                  viewAllPath={role === 'seller' ? '/seller/notifications' : '/buyer/notifications'}
                  onClose={() => setOpenDropdown(null)}
                />
              </div>,
              document.body
            )}
          </div>
          </div>

          {/* Profile + menu */}
          <div ref={profileRef} className="relative shrink-0">
            <button
              ref={profileButtonRef}
              type="button"
              onClick={toggleProfile}
              aria-expanded={profileOpen}
              className="flex cursor-pointer items-center gap-2 transition-opacity hover:opacity-80 lg:gap-[12px]"
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-muted md:h-[37px] md:w-[37px]">
                <img src={avatarSrc} alt={profile?.full_name ?? 'User'} className="h-full w-full object-cover" />
              </div>
              <div className="hidden min-w-0 flex-col text-left leading-none sm:flex">
                <span className="whitespace-nowrap text-[9px] text-muted-foreground lg:text-[11px]">Welcome</span>
                <span className="max-w-[110px] truncate text-[13px] font-semibold text-foreground lg:text-[16px]">
                  {profile?.full_name ?? '...'}
                </span>
              </div>
              <ChevronDown className={`h-4 w-4 text-black transition-transform ${profileOpen ? 'rotate-180' : ''}`} />
            </button>

            {profileOpen && profilePos && createPortal(
              <div
                ref={profileMenuRef}
                style={{ position: 'fixed', top: profilePos.top, left: profilePos.left, width: profilePos.width }}
                className="z-[60] rounded-[12px] border border-[#EDEDED] bg-white p-2 shadow-[0_10px_30px_rgba(0,0,0,0.15)]"
              >
                <button
                  type="button"
                  onClick={() => { setProfileOpen(false); navigate(profileSettingsUrl) }}
                  className="w-full rounded-[8px] px-4 py-3 text-left text-[16px] text-[#212123] hover:bg-[#F4F4F4]"
                >
                  Profile
                </button>
                <button
                  type="button"
                  onClick={() => { setProfileOpen(false); navigate(role === 'seller' ? '/seller/notifications' : '/buyer/notifications') }}
                  className="w-full rounded-[8px] px-4 py-3 text-left text-[16px] text-[#212123] hover:bg-[#F4F4F4]"
                >
                  Notifications
                </button>
                <a
                  href={BASE_URL}
                  onClick={() => setProfileOpen(false)}
                  className="block w-full rounded-[8px] px-4 py-3 text-left text-[16px] text-[#212123] hover:bg-[#F4F4F4]"
                >
                  Back to Website
                </a>
                <div className="my-1 border-t border-[#E4E4E4]" />
                <button
                  type="button"
                  onClick={() => { setProfileOpen(false); askLogout(logout) }}
                  className="w-full rounded-[8px] px-4 py-3 text-left text-[16px] text-[#212123] hover:bg-[#F4F4F4]"
                >
                  Sign out
                </button>
              </div>,
              document.body
            )}
          </div>
        </div>
      </div>
    </header>
  )
}