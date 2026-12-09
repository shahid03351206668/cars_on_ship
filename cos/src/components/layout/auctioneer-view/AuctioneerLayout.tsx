import { useEffect, useRef, useState } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { Menu } from "lucide-react"
import AuctioneerHeader from "./AuctioneerHeader"
import AuctioneerSidebar from "./AuctioneerSidebar"
import { useDesktopZoom, zoomedRootStyle } from "@/hooks/useDesktopZoom"

// The Auctioneer's own dashboard shell: header, the blue menu on the left, and the page.
// Below `lg` the menu is an overlay that opens from the menu button.
export default function AuctioneerLayout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  const zoom = useDesktopZoom()

  // every page opens at its top
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [pathname])

  return (
    <div style={zoomedRootStyle(zoom)} className="flex flex-col overflow-hidden bg-[#eceef0]">
      <AuctioneerHeader />

      <div className="relative flex min-h-0 flex-1">
        {open && <div onClick={() => setOpen(false)} className="absolute inset-0 z-30 bg-black/40 lg:hidden" />}

        <aside
          className={`absolute inset-y-0 left-0 z-40 w-[260px] shrink-0 transition-transform duration-300 ease-in-out sm:w-[293px] lg:w-[276px] lg:static lg:translate-x-0 ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <AuctioneerSidebar onNavigate={() => setOpen(false)} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center border-b border-[#d8d8d8] bg-white px-2 lg:hidden">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="flex size-9 items-center justify-center rounded-[10px] bg-[#f4f4f4] transition-colors hover:bg-[#e8e8e8]"
            >
              <Menu className="size-5 text-black" />
            </button>
          </div>
          <main
            ref={mainRef}
            className="min-h-0 flex-1 overflow-auto p-4 pt-[17px] sm:px-[30px] sm:pb-8 xl:pr-[40px] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
          >
            <div className="mx-auto w-full max-w-none">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
