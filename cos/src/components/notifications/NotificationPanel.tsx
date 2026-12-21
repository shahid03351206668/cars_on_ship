import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { X } from "lucide-react"
import { formatNotificationTime } from "@/api/notifications"
import { useAuthStore } from "@/store/auth"
import { AUCTION_TABS, AUCTIONEER_TABS, type NotificationTab } from "./tabs"

// The notification dropdown (header bell) of every role, built from the design: tabs with counts, rows with an unread
// dot and a close button, "View All" and "Clear All" at the bottom. The header decides what goes in the list and which
// tabs there are; this only draws it. It is mounted each time the bell opens, so the tab and the cleared rows start
// fresh.
export interface PanelItem {
  key: string
  title: string
  description: string
  creation: string
  link?: string | null
  category?: string
  type?: string
  unread: boolean // was still unseen when the bell was opened
}

export interface PanelTab {
  title: string
  match: (item: PanelItem) => boolean
}

const text = (item: PanelItem) => `${item.type ?? ""} ${item.category ?? ""} ${item.title}`.toLowerCase()

// An ad that expired or is about to. A login notice such as "logged out: Session Expired" also says "expired" but
// has nothing to do with an ad, so those are left out.
const isAdExpiry = (item: PanelItem) => /expire/.test(text(item)) && !/session|logged (in|out)|log ?(in|out)/.test(text(item))

// Buyer and Seller
export const MARKET_PANEL_TABS: PanelTab[] = [
  { title: "Offers", match: (i) => /offer/.test(text(i)) },
  { title: "Wallet & Payments", match: (i) => /wallet|payment|deposit/.test(text(i)) },
  { title: "Ad Expires", match: isAdExpiry },
  { title: "Call Back", match: (i) => /call.?back/.test(text(i)) },
]

const fromTabs = (tabs: NotificationTab[]): PanelTab[] =>
  tabs.map((t) => ({
    title: t.title,
    match: (i) => t.match({ category: i.category ?? "", notification_type: i.type ?? "" } as never),
  }))
const AUCTION_PANEL_TABS = fromTabs(AUCTION_TABS)
const AUCTIONEER_PANEL_TABS = fromTabs(AUCTIONEER_TABS)

/** The dropdown's tabs follow who the person is, not which dashboard they are on: an Auctioneer and an Auction User
 *  always get their own tabs (an Auction User also holds the Seller and Buyer roles, so the order matters, the same
 *  as the default dashboard), a Seller or a Buyer the market tabs. */
export function usePanelTabs(): PanelTab[] {
  const user = useAuthStore((s) => s.user)
  const roles: string[] = user?.roles ?? (user?.role ? [user.role] : [])
  if (roles.includes("Auctioneer")) return AUCTIONEER_PANEL_TABS
  if (roles.includes("Auction User")) return AUCTION_PANEL_TABS
  return MARKET_PANEL_TABS
}

// Where a notification leads when it carries no link of its own: the page of what it is about, else the full
// notifications page. So every row of the dropdown opens something.
function targetOf(item: PanelItem, viewAllPath: string): string {
  if (item.link) return item.link
  const t = text(item)
  const area = viewAllPath.split("/")[1]
  if (area === "seller") {
    if (/call.?back/.test(t)) return "/seller/call-back-requests"
    if (/offer/.test(t)) return "/seller/offers"
    if (isAdExpiry(item)) return "/seller/mycars"
    if (/enquir/.test(t)) return "/seller/enquiries"
  } else if (area === "buyer") {
    if (/offer/.test(t)) return "/buyer/myoffer"
    if (/chat|message/.test(t)) return "/buyer/messages"
  } else if (area === "auction") {
    if (/wallet|payment|deposit|invoice/.test(t)) return "/auction/wallet"
    if (/shipment|shipping/.test(t)) return "/auction/winning-bids"
    if (/bid|auction/.test(t)) return "/auction/bids"
  } else if (area === "auctioneer") {
    if (/shipment|shipping/.test(t)) return "/auctioneer/winning-cars"
    if (/bid/.test(t)) return "/auctioneer/all-auctions"
  }
  return viewAllPath
}

const scrollbarless = "[&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
const orangeScrollbar =
  "[scrollbar-width:thin] [scrollbar-color:#f0652e_transparent] [&::-webkit-scrollbar]:w-[3px] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#f0652e] [&::-webkit-scrollbar-track]:bg-transparent"

function CloseDot({ onClick, label, className = "" }: { onClick: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      aria-label={label}
      className={`flex size-5 shrink-0 items-center justify-center rounded-full border border-[#d4d4d8] bg-white text-[#656565] transition-colors hover:border-[#f0652e] hover:text-[#f0652e] ${className}`}
    >
      <X className="size-3" strokeWidth={1.75} />
    </button>
  )
}

export default function NotificationPanel({
  items,
  isLoading,
  tabs,
  viewAllPath,
  onClose,
  onDismiss,
  onClearAll,
}: {
  items: PanelItem[]
  isLoading: boolean
  tabs: PanelTab[]
  viewAllPath: string
  onClose: () => void
  /** A row was cleared with its x: remember it so it never comes back. */
  onDismiss?: (key: string) => void
  /** Clear All was pressed: remember that everything is cleared. */
  onClearAll?: () => void
}) {
  const navigate = useNavigate()
  const [active, setActive] = useState("All")
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const visible = useMemo(() => items.filter((i) => !dismissed.has(i.key)), [items, dismissed])
  const allTabs: PanelTab[] = useMemo(() => [{ title: "All", match: () => true }, ...tabs], [tabs])
  const current = allTabs.find((t) => t.title === active) ?? allTabs[0]
  const shown = visible.filter(current.match)

  const go = (to: string) => {
    onClose()
    navigate(to)
  }

  return (
    <div className="relative mt-[10px] w-[min(94vw,429px)]">
      {/* the little pointer towards the bell */}
      <div className="absolute -top-[7px] right-[11px] size-4 rotate-45 rounded-[3px] bg-white" />

      <div className="relative flex flex-col overflow-hidden rounded-[20px] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.14)]">
        {/* Tabs */}
        <div className="relative shrink-0 border-b border-[#e4e4e4] px-4 pt-[18px] sm:px-5 sm:pt-[22px]">
          <div className={`flex items-end gap-4 overflow-x-auto overflow-y-visible pt-3 sm:gap-6 ${scrollbarless}`}>
            {allTabs.map((tab) => {
              const count = visible.filter((i) => i.unread && tab.match(i)).length
              const on = tab.title === current.title
              return (
                <button
                  key={tab.title}
                  type="button"
                  onClick={() => setActive(tab.title)}
                  className={`relative shrink-0 whitespace-nowrap pb-[10px] text-[12px] text-[#212123] transition-opacity sm:text-[13px] ${
                    on ? "font-semibold" : "opacity-60 hover:opacity-100"
                  }`}
                >
                  {tab.title}
                  {count > 0 && (
                    <span className="absolute -right-[9px] -top-[9px] flex size-[13px] items-center justify-center rounded-full bg-[#e00000] text-[10px] font-medium leading-none text-white">
                      {count > 9 ? "9+" : count}
                    </span>
                  )}
                  {on && <span className="absolute inset-x-0 -bottom-px h-[2px] bg-[#f0652e]" />}
                </button>
              )
            })}
          </div>
        </div>

        {/* List */}
        <div className={`max-h-[min(58vh,495px)] min-h-[120px] overflow-y-auto ${orangeScrollbar}`}>
          {isLoading ? (
            <div className="flex items-center justify-center py-14">
              <div className="size-6 animate-spin rounded-full border-2 border-[#f0652e] border-t-transparent" />
            </div>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14">
              <span className="text-2xl">🔔</span>
              <p className="text-[12px] text-[#656565]">No notifications</p>
            </div>
          ) : (
            shown.map((n) => (
              <div
                key={n.key}
                role="button"
                onClick={() => go(targetOf(n, viewAllPath))}
                className={`relative border-b border-[#e4e4e4] px-4 py-3 pr-12 sm:px-5 sm:py-[13px] ${n.unread ? "bg-[#f4f4f4]" : "bg-white"} cursor-pointer hover:bg-[#efefef]`}
              >
                <p className="break-words text-[13px] font-medium leading-[20px] text-[#212123] sm:text-[14px]">{n.title}</p>
                {n.description && <p className="break-words text-[12px] font-light leading-[20px] text-[#656565] sm:text-[13px]">{n.description}</p>}
                <p className="text-[12px] leading-[20px] text-black sm:text-[13px]">
                  <span className="text-[#f0652e]">{formatNotificationTime(n.creation)}</span>
                </p>
                {isAdExpiry(n) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      go(targetOf(n, viewAllPath))
                    }}
                    className="mt-2 h-[27px] rounded-[6px] bg-[#f0652e] px-[18px] text-[11px] font-medium text-white transition-colors hover:bg-[#d9561f]"
                  >
                    Renew
                  </button>
                )}
                <CloseDot label="Remove notification" onClick={() => {
                  setDismissed((d) => new Set(d).add(n.key))
                  onDismiss?.(n.key)
                }} className="absolute right-4 top-[7px] sm:right-5" />
                {n.unread && <span className="absolute right-[22px] top-1/2 size-[10px] -translate-y-1/2 rounded-full bg-[#e00000] sm:right-[26px]" />}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="relative flex h-[52px] shrink-0 items-center justify-center">
          <button type="button" onClick={() => go(viewAllPath)} className="text-[13px] text-[#212123] transition-colors hover:text-[#f0652e] sm:text-[14px]">
            View All
          </button>
          {visible.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDismissed(new Set(items.map((i) => i.key)))
                onClearAll?.()
              }}
              className="absolute right-4 flex items-center gap-2 text-[11px] text-[#656565] transition-colors hover:text-[#f0652e] sm:right-5"
            >
              Clear All
              <span className="flex size-5 items-center justify-center rounded-full border border-[#d4d4d8] bg-white">
                <X className="size-3" strokeWidth={1.75} />
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
