import { useEffect, useRef, useState } from "react"
import { Outlet, useLocation } from "react-router-dom"
import AuctionHeader from "./AuctionHeader"
import AuctionSidebar from "./AuctionSidebar"
import FigIcon from "./FigIcon"
import arrowLeftIcon from "../../../assets/auction/c-arrow-left.svg"
import { useDesktopZoom, zoomedRootStyle } from "@/hooks/useDesktopZoom"
import { useAuctionDashboard } from "@/api/auctionBids"

const DESKTOP = "(min-width: 1024px)"

export type AuctionOutletContext = { menuOpen: boolean }

// Auction User dashboard shell: full-width header, a blue sidebar and the page.
// The sidebar toggles between the open labelled menu (the default on desktop) and
// the closed icon rail. On phones/tablets it is an overlay, closed until opened.
export default function AuctionLayout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const [expanded, setExpanded] = useState(true) // desktop: open menu vs icon rail (open by default, like the other dashboards)
  const [mobileOpen, setMobileOpen] = useState(false) // mobile: overlay shown
  const zoom = useDesktopZoom()
  // the number of buyer requests on the Requested Cars button (shared with the dashboard's request)
  const summary = useAuctionDashboard()

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [pathname])

  const toggle = () => {
    if (window.matchMedia(DESKTOP).matches) setExpanded((e) => !e)
    else setMobileOpen((o) => !o)
  }

  const closeOnMobile = () => setMobileOpen(false)

  return (
    <div style={zoomedRootStyle(zoom)} className="flex flex-col overflow-hidden bg-[#eceef0]">
      <AuctionHeader />

      <div className="relative flex min-h-0 flex-1">
        {mobileOpen && <div onClick={() => setMobileOpen(false)} className="absolute inset-0 z-30 bg-black/40 lg:hidden" />}

        <aside
          className={`absolute inset-y-0 left-0 z-40 shrink-0 overflow-hidden transition-all duration-300 ease-in-out lg:static lg:translate-x-0 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          } w-[260px] sm:w-[293px] ${expanded ? "lg:w-[276px]" : "lg:w-[83px]"}`}
        >
          <AuctionSidebar badge={summary.data ? summary.data.requested_cars : "-"} expanded={expanded} onNavigate={closeOnMobile} />
        </aside>

        <button
          type="button"
          onClick={toggle}
          aria-label={expanded || mobileOpen ? "Close menu" : "Open menu"}
          className={`absolute top-[6px] z-50 flex size-[18px] items-center justify-center rounded-[5px] bg-white shadow-[0_4px_4px_rgba(0,0,0,0.1)] transition-[left] duration-300 ease-in-out ${
            mobileOpen ? "left-[251px] sm:left-[284px]" : "left-[6px]"
          } ${expanded ? "lg:left-[267px]" : "lg:left-[74px]"}`}
        >
          <span
            className={`transition-transform duration-300 ${mobileOpen ? "rotate-0" : "rotate-180"} ${
              expanded ? "lg:rotate-0" : "lg:rotate-180"
            }`}
          >
            <FigIcon src={arrowLeftIcon} size={14} inset="25% 37.5%" pad="-10.71% -21.43% -10.71% -15.51%" />
          </span>
        </button>

        <main
          ref={mainRef}
          className="min-w-0 flex-1 overflow-auto p-4 pt-[17px] sm:p-5 sm:pt-[17px] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        >
          <Outlet context={{ menuOpen: expanded } satisfies AuctionOutletContext} />
        </main>
      </div>
    </div>
  )
}
