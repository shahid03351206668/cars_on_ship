import { useState } from "react"
import { NavLink } from "react-router-dom"
import { Bell } from "lucide-react"
import FigIcon from "../auction-view/FigIcon"
import dashboardIcon from "../../../assets/auctioneer/menu-dashboard.svg"
import carIcon from "../../../assets/auctioneer/menu-car01.svg"
import badgeA from "../../../assets/auctioneer/menu-badge-a.svg"
import badgeB from "../../../assets/auctioneer/menu-badge-b.svg"
import policyIcon from "../../../assets/auctioneer/menu-policy.svg"
import car02Icon from "../../../assets/auctioneer/menu-car02.svg"
import dividerIcon from "../../../assets/auctioneer/menu-divider.svg"
import otherChevron from "../../../assets/auctioneer/menu-other-chevron.svg"

// A car with a small badge in its top-right corner (the icons of the auction pages).
function CarBadge({ badge, w, h, left, pad }: { badge: string; w: number; h: number; left: number; pad: string }) {
  return (
    <span className="relative block size-[24px]">
      <FigIcon src={carIcon} size={24} inset="12.5% 8.33%" pad="-4.17% -3.75%" flipY />
      <span className="absolute top-0" style={{ left, width: w, height: h }}>
        <span className="absolute" style={{ inset: pad }}>
          <img src={badge} alt="" className="block size-full max-w-none" />
        </span>
      </span>
    </span>
  )
}

// A document with a small car (History / Profile).
const DocIcon = (
  <span className="relative block size-[24px]">
    <FigIcon src={policyIcon} size={24} inset="8.33% 12.5%" pad="-3.75% -4.17%" />
    <span className="absolute left-[12px] top-[10px]">
      <FigIcon src={car02Icon} size={12} inset="12.5% 8.33%" pad="-5.56% -5%" flipY />
    </span>
  </span>
)

type Item = { label: string; to: string; end?: boolean; icon: React.ReactNode }

const MAIN: Item[] = [
  { label: "Dashboard", to: "/auctioneer", end: true, icon: <FigIcon src={dashboardIcon} size={25} inset="8.34% 8.33% 8.33% 8.33%" pad="-3.6%" /> },
  { label: "All Auctions", to: "/auctioneer/all-auctions", icon: <CarBadge badge={badgeA} w={9} h={6} left={18} pad="-12.5% -8.33%" /> },
  { label: "Calendar", to: "/auctioneer/calendar", icon: <CarBadge badge={badgeB} w={9} h={8} left={20} pad="-9.38% -8.33%" /> },
  { label: "Winning Cars", to: "/auctioneer/winning-cars", icon: <CarBadge badge={badgeB} w={9} h={8} left={20} pad="-9.38% -8.33%" /> },
  { label: "Shipped Cars", to: "/auctioneer/shipped-cars", icon: <CarBadge badge={badgeB} w={9} h={8} left={20} pad="-9.38% -8.33%" /> },
]

const OTHER: Item[] = [
  { label: "Notifications", to: "/auctioneer/notifications", icon: <Bell className="size-[24px]" strokeWidth={1.5} /> },
  { label: "History", to: "/auctioneer/history", icon: DocIcon },
  { label: "Profile", to: "/auctioneer/profile", icon: DocIcon },
]

function MenuLink({ item, onNavigate, indent = false }: { item: Item; onNavigate: () => void; indent?: boolean }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex h-[44px] items-center gap-[16px] rounded-[12px] text-[15px] font-medium text-white transition-colors ${
          indent ? "pl-[26px]" : "pl-[20px]"
        } ${isActive ? "bg-[#324485]" : "hover:bg-[#324485]/60"}`
      }
    >
      <span className="flex w-[22px] shrink-0 items-center justify-center" style={{ zoom: 0.875 }}>{item.icon}</span>
      <span className="truncate">{item.label}</span>
    </NavLink>
  )
}

const Divider = () => <img src={dividerIcon} alt="" className="mx-[19px] my-[8px] block h-px w-[calc(100%-38px)]" />

// The Auctioneer's menu (blue column on the left, same width as the Seller and Buyer menus).
export default function AuctioneerSidebar({ onNavigate }: { onNavigate: () => void }) {
  const [otherOpen, setOtherOpen] = useState(true)
  return (
    <nav aria-label="Auctioneer menu" className="h-full w-full overflow-y-auto bg-[#3d53a0] px-[20px] pb-8 pt-[41px] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
      <div className="flex flex-col">
        {MAIN.map((item) => (
          <MenuLink key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </div>

      <div className="mt-[34px]">
        <Divider />
      </div>

      <button
        type="button"
        onClick={() => setOtherOpen((o) => !o)}
        aria-expanded={otherOpen}
        className="mt-[12px] flex h-[36px] w-full items-center justify-between pl-[8px] pr-[14px] text-[15px] text-white"
      >
        Other
        <img src={otherChevron} alt="" className={`block w-[12px] transition-transform ${otherOpen ? "rotate-180" : ""}`} />
      </button>
      {otherOpen && (
        <div className="mt-[6px] flex flex-col">
          {OTHER.map((item) => (
            <MenuLink key={item.to} item={item} onNavigate={onNavigate} indent />
          ))}
        </div>
      )}

      <div className="mt-[22px]">
        <Divider />
      </div>
    </nav>
  )
}
