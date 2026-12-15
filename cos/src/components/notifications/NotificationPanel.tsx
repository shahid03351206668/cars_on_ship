import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { X } from "lucide-react"
import { formatNotificationTime } from "@/api/notifications"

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

// Buyer and Seller
export const MARKET_PANEL_TABS: PanelTab[] = [
  { title: "Offers", match: (i) => /offer/.test(text(i)) },
  { title: "Wallet & Payments", match: (i) => /wallet|payment|deposit/.test(text(i)) },
  { title: "Ad Expires", match: (i) => /expire/.test(text(i)) },
  { title: "Call Back", match: (i) => /call.?back/.test(text(i)) },
]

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
}: {
  items: PanelItem[]
  isLoading: boolean
  tabs: PanelTab[]
  viewAllPath: string
  onClose: () => void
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
                  className={`relative shrink-0 whitespace-nowrap pb-[10px] text-[13px] text-[#212123] transition-opacity sm:text-[14px] ${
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
              <p className="text-[13px] text-[#656565]">No notifications</p>
            </div>
          ) : (
            shown.map((n) => (
              <div
                key={n.key}
                role={n.link ? "button" : undefined}
                onClick={n.link ? () => go(n.link as string) : undefined}
                className={`relative border-b border-[#e4e4e4] px-4 py-3 pr-12 sm:px-5 sm:py-[13px] ${n.unread ? "bg-[#f4f4f4]" : "bg-white"} ${
                  n.link ? "cursor-pointer hover:bg-[#efefef]" : ""
                }`}
              >
                <p className="break-words text-[14px] font-medium leading-[22px] text-[#212123] sm:text-[16px]">{n.title}</p>
                {n.description && <p className="break-words text-[13px] font-light leading-[22px] text-[#656565] sm:text-[14px]">{n.description}</p>}
                <p className="text-[13px] leading-[22px] text-black sm:text-[14px]">
                  <span className="text-[#f0652e]">{formatNotificationTime(n.creation)}</span>
                </p>
                {/\bexpire/i.test(text(n)) && n.link && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      go(n.link as string)
                    }}
                    className="mt-2 h-[27px] rounded-[6px] bg-[#f0652e] px-[18px] text-[12px] font-medium text-white transition-colors hover:bg-[#d9561f]"
                  >
                    Renew
                  </button>
                )}
                <CloseDot label="Remove notification" onClick={() => setDismissed((d) => new Set(d).add(n.key))} className="absolute right-4 top-[7px] sm:right-5" />
                {n.unread && <span className="absolute right-[22px] top-1/2 size-[10px] -translate-y-1/2 rounded-full bg-[#e00000] sm:right-[26px]" />}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="relative flex h-[52px] shrink-0 items-center justify-center">
          <button type="button" onClick={() => go(viewAllPath)} className="text-[15px] text-[#212123] transition-colors hover:text-[#f0652e] sm:text-[16px]">
            View All
          </button>
          {visible.length > 0 && (
            <button
              type="button"
              onClick={() => setDismissed(new Set(items.map((i) => i.key)))}
              className="absolute right-4 flex items-center gap-2 text-[12px] text-[#656565] transition-colors hover:text-[#f0652e] sm:right-5"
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
