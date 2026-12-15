import { useState } from "react"
import { Link, NavLink, useLocation } from "react-router-dom"
import { ArrowRight, CarFront, ChevronUp, Search } from "lucide-react"
import FigIcon from "./FigIcon"
import messagesIcon from "../../../assets/auction/nav-messages.svg"
import dividerIcon from "../../../assets/auction/nav-divider.svg"
import dashboardIcon from "../../../assets/auction/new-icons/dashboard.svg"
import recentlyIcon from "../../../assets/auction/new-icons/recently-watched.svg"
import favoriteIcon from "../../../assets/auction/new-icons/favorite-cars.svg"
import trackingIcon from "../../../assets/auction/new-icons/tracking.svg"
import bidsIcon from "../../../assets/auction/new-icons/my-bids.svg"
import japanIcon from "../../../assets/auction/new-icons/japan-auction.svg"
import walletIcon from "../../../assets/auction/new-icons/wallet.svg"
import advanceIcon from "../../../assets/auction/new-icons/advance.svg"
import helpIcon from "../../../assets/auction/new-icons/help.svg"
import notificationsIcon from "../../../assets/auction/new-icons/notifications.svg"
import profileIcon from "../../../assets/auction/new-icons/profile.svg"
import disputesIcon from "../../../assets/auction/new-icons/disputes.svg"
import summaryIcon from "../../../assets/auction/new-icons/account-summary.svg"
import reportIcon from "../../../assets/auction/new-icons/account-report.svg"
import purchasesIcon from "../../../assets/auction/new-icons/general-purchases.svg"
import invoiceIcon from "../../../assets/auction/new-icons/payments-invoice.svg"

type RailItem = { label: string; url: string; end?: boolean; also?: string; icon: React.ReactNode } // `also`: another address that keeps this item highlighted

// The Figma icons are whole SVGs; they show at their own size, centred in the same 24px box.
const Pic = (src: string) => (
  <span className="flex size-[24px] items-center justify-center">
    <img src={src} alt="" className="block max-w-none" />
  </span>
)

const BidsIcon = Pic(bidsIcon)
const InvoiceIcon = Pic(invoiceIcon)

const ICON = {
  dashboard: Pic(dashboardIcon),
  messages: <FigIcon src={messagesIcon} size={27} inset="8.33%" pad="-3.33%" />,
  recently: Pic(recentlyIcon),
  favorites: Pic(favoriteIcon),
  tracking: Pic(trackingIcon),
  wallet: Pic(walletIcon),
  cash: Pic(advanceIcon),
  help: Pic(helpIcon),
  notifications: Pic(notificationsIcon),
  profile: Pic(profileIcon),
  exchange: Pic(disputesIcon),
}

// ── Closed: the icon rail ────────────────────────────────────────────────
const RAIL_TOP: RailItem[] = [
  { label: "Dashboard", url: "/auction", end: true, icon: ICON.dashboard },
  { label: "My Bids", url: "/auction/bids", also: "/auction/winning-bids", icon: BidsIcon },
  { label: "Messages", url: "/auction/messages", icon: ICON.messages },
  { label: "Recently Watched", url: "/auction/recently-watched", icon: ICON.recently },
  { label: "My Favorite Cars", url: "/auction/favorites", icon: ICON.favorites },
]

const RAIL_BOTTOM: RailItem[] = [
  { label: "Wallet / Payments", url: "/auction/wallet", icon: ICON.wallet },
  { label: "Payments & Invoice", url: "/auction/payments", icon: InvoiceIcon },
  { label: "Advance", url: "/auction/advance", icon: ICON.cash },
  { label: "Help & Support", url: "/auction/help-support", icon: ICON.help },
  { label: "Notifications", url: "/auction/notifications", icon: ICON.notifications },
  { label: "Profile & Settings", url: "/auction/profile-settings", icon: ICON.profile },
  { label: "Disputes & Refunds", url: "/auction/disputes", icon: ICON.exchange },
]

// ── Open: icons with labels, grouped ─────────────────────────────────────
const MAIN: RailItem[] = [
  { label: "Dashboard", url: "/auction", end: true, icon: ICON.dashboard },
  { label: "Messages", url: "/auction/messages", icon: ICON.messages },
  { label: "Recently Watched", url: "/auction/recently-watched", icon: ICON.recently },
  { label: "My Favorite Cars", url: "/auction/favorites", icon: ICON.favorites },
  { label: "My Tracking", url: "/auction/tracking", icon: ICON.tracking },
]

const AUCTION: RailItem[] = [
  { label: "My Bids", url: "/auction/bids", also: "/auction/winning-bids", icon: BidsIcon },
  { label: "Japan Auction", url: "/auction/live", icon: Pic(japanIcon) },
]

const OTHERS: RailItem[] = [
  { label: "Wallet / Payments", url: "/auction/wallet", icon: ICON.wallet },
  { label: "Advance", url: "/auction/advance", icon: ICON.cash },
  { label: "Help & Support", url: "/auction/help-support", icon: ICON.help },
  { label: "Notifications", url: "/auction/notifications", icon: ICON.notifications },
  { label: "Profile & Settings", url: "/auction/profile-settings", icon: ICON.profile },
  { label: "Disputes & Refunds", url: "/auction/disputes", icon: ICON.exchange },
]

const scrollbarless = "[&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"

// Links that share a page and differ by ?view= are highlighted by their own view, and plain Profile & Settings only when no view is picked.
function useExtraActive(item: RailItem) {
  const { pathname, search } = useLocation()
  if (item.url.includes("?")) return { own: true, on: pathname + search === item.url }
  if (item.url === "/auction/profile-settings") return { own: true, on: pathname === item.url && !search.includes("view=") }
  return { own: false, on: !!item.also && pathname.startsWith(item.also) }
}

function RailLink({ item, onNavigate }: { item: RailItem; onNavigate: () => void }) {
  const extra = useExtraActive(item)
  return (
    <NavLink
      to={item.url}
      end={item.end}
      title={item.label}
      aria-label={item.label}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex size-[43px] shrink-0 items-center justify-center rounded-[10px] transition-colors ${
          (extra.own ? extra.on : isActive || extra.on) ? "bg-[#324485]" : "hover:bg-[#324485]/60"
        }`
      }
    >
      {item.icon}
    </NavLink>
  )
}

function LabelLink({ item, onNavigate }: { item: RailItem; onNavigate: () => void }) {
  const extra = useExtraActive(item)
  return (
    <NavLink
      to={item.url}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex h-[40px] items-center gap-3 rounded-[10px] px-3 text-[15px] font-medium text-white transition-colors ${
          (extra.own ? extra.on : isActive || extra.on) ? "bg-[#324485]" : "hover:bg-[#324485]/60"
        }`
      }
    >
      <span className="flex w-[27px] shrink-0 items-center justify-center" style={{ zoom: 0.875 }}>{item.icon}</span>
      <span className="truncate">{item.label}</span>
    </NavLink>
  )
}

// The account pages. Account Summary and General Purchases are sections of the Profile & Settings page (opened with ?view=).
const ACCOUNTS: RailItem[] = [
  { label: "Account Summary", url: "/auction/profile-settings?view=summary", icon: Pic(summaryIcon) },
  { label: "Account Report", url: "/auction/account-report", icon: Pic(reportIcon) },
  { label: "General Purchases", url: "/auction/profile-settings?view=purchase", icon: Pic(purchasesIcon) },
  { label: "Payments & Invoice", url: "/auction/payments", icon: InvoiceIcon },
]

function Section({ title, items, onNavigate }: { title: string; items: RailItem[]; onNavigate: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-3 py-2 text-[15px] text-white"
      >
        {title}
        <ChevronUp className={`size-4 transition-transform ${open ? "" : "rotate-180"}`} />
      </button>
      {open && (
        <div className="mt-1 flex flex-col gap-1">
          {items.map((item) => <LabelLink key={item.url} item={item} onNavigate={onNavigate} />)}
        </div>
      )}
    </div>
  )
}

const Divider = () => <div className="mx-4 my-4 h-px bg-white/25" />

function ClosedRail({ badge, onNavigate }: { badge: number | string; onNavigate: () => void }) {
  return (
    <nav
      aria-label="Auction user menu"
      className={`flex h-full w-[83px] flex-col items-center overflow-y-auto bg-[#3d53a0] pb-6 pt-5 ${scrollbarless}`}
    >
      <Link
        to="/auction/requested-cars"
        title="Requested Cars"
        className="mb-[17px] flex h-[40px] w-[43px] shrink-0 items-center justify-center rounded-[12px] border-2 border-white bg-gradient-to-b from-white to-[#e7e7e7] text-[14px] font-bold leading-none text-[#f0652e]"
      >
        {badge}
      </Link>
      <div className="flex flex-col items-center gap-3">
        {RAIL_TOP.map((item) => <RailLink key={item.url} item={item} onNavigate={onNavigate} />)}
      </div>
      <img src={dividerIcon} alt="" className="my-[21px] block" />
      <div className="flex flex-col items-center gap-[19px]">
        {RAIL_BOTTOM.map((item) => <RailLink key={item.url} item={item} onNavigate={onNavigate} />)}
      </div>
    </nav>
  )
}

function OpenMenu({ badge, onNavigate }: { badge: number | string; onNavigate: () => void }) {
  return (
    <nav
      aria-label="Auction user menu"
      className={`h-full w-full overflow-y-auto bg-[#3d53a0] px-3 pb-6 pt-5 ${scrollbarless}`}
    >
      <Link
        to="/auction/requested-cars"
        onClick={onNavigate}
        className="mb-5 flex items-center gap-3 rounded-[12px] border-2 border-white bg-gradient-to-b from-white to-[#e7e7e7] px-3 py-3 text-black shadow-sm"
      >
        <span className="relative flex size-[24px] shrink-0 items-center justify-center">
          <CarFront className="size-5" strokeWidth={1.6} />
          <Search className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-white" strokeWidth={2.4} />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[14px] font-bold">Requested Cars</span>
          <span className="block text-[10px] text-[#555]">
            <b className="text-[#f0652e]">{badge} cars</b> requested by buyers
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0" />
      </Link>

      <div className="flex flex-col gap-1">
        {MAIN.map((item) => <LabelLink key={item.url} item={item} onNavigate={onNavigate} />)}
      </div>
      <Divider />
      <Section title="Auction" items={AUCTION} onNavigate={onNavigate} />
      <Divider />
      <Section title="Others" items={OTHERS} onNavigate={onNavigate} />
      <Divider />
      <Section title="Accounts" items={ACCOUNTS} onNavigate={onNavigate} />
    </nav>
  )
}

// `expanded` picks the labelled menu; otherwise the icon rail. Below `lg` the
// sidebar is an overlay that always shows the labelled menu.
export default function AuctionSidebar({
  badge,
  expanded,
  onNavigate,
}: {
  badge: number | string
  expanded: boolean
  onNavigate: () => void
}) {
  return (
    <>
      <div className={`h-full ${expanded ? "flex" : "flex lg:hidden"}`}>
        <OpenMenu badge={badge} onNavigate={onNavigate} />
      </div>
      <div className={`hidden h-full ${expanded ? "" : "lg:flex"}`}>
        <ClosedRail badge={badge} onNavigate={onNavigate} />
      </div>
    </>
  )
}
