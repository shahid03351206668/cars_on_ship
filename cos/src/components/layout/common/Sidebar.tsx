import { useEffect, useRef, useState } from 'react'
import { LogOut, Menu } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import Header from './Header'
import { usePageTitle } from '@/hooks/usePageTitle'
import { SidebarItem } from './sidebar-item'
import { useAuthStore, type AuthState } from '@/store/auth'
import { useLogoutConfirm } from '@/store/logoutConfirm'
import { useDesktopZoom, usePopupZoom, zoomedRootStyle, WIDE_DESIGN_ZOOM } from '@/hooks/useDesktopZoom'


export type SidebarItemType = {
  label: string
  icon?: React.ReactNode
  url: string
  badge?: number
  disabled?: boolean
  section?: boolean
  children?: SidebarItemType[]
}

type HeaderProps = {
  title?: string
  searchPlaceholder?: string
  actions?: React.ReactNode
  profileSettingsUrl?: string
}

type AppLayoutProps = {
  children?: React.ReactNode
  menuItems: SidebarItemType[]
  headerProps?: HeaderProps
  /** Rendered above the menu items (e.g. a summary card). */
  sidebarTop?: React.ReactNode
  /** Newer sidebar look (dark grey active pill, section headings). */
  modernSidebar?: boolean
}

export function AppLayout({ children, menuItems, headerProps, sidebarTop, modernSidebar }: AppLayoutProps) {
  const pageTitle = usePageTitle()
  // Every page opens at its top — the content area scrolls on its own, so it
  // keeps the previous page's position unless it is reset here.
  const mainRef = useRef<HTMLElement>(null)
  const logout = useAuthStore((state: AuthState) => state.logout)
  const askLogout = useLogoutConfirm((s) => s.ask)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const zoom = useDesktopZoom(WIDE_DESIGN_ZOOM) // the desktop design, shown whole on a laptop

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [pathname])

  usePopupZoom(zoom) // pop-ups drawn into <body> get the same scale

  // Same sidebar/layout shell is reused for both the buyer and seller
  // dashboards, so the logo's destination depends on whichever one is
  // currently active — clicking it should always return to that role's
  // own home ("/seller" or "/buyer"), not a hardcoded route.
  const handleLogoClick = () => {
    const isSellerArea = pathname.startsWith('/seller') || pathname.startsWith('/app')
    navigate(isSellerArea ? '/seller' : '/buyer')
    setSidebarOpen(false)
  }

  return (
    <div style={zoomedRootStyle(zoom)} className="flex flex-col overflow-hidden bg-background relative">
      <Header {...headerProps} onLogoClick={handleLogoClick} />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
        />
      )}

      <aside
        className={`
          flex flex-col w-[260px] sm:w-[293px] shrink-0 bg-[#1a1a1a] text-white
          fixed inset-y-0 left-0 z-50 transition-transform duration-300 ease-in-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:static lg:translate-x-0 lg:z-auto
        `}
      >
        <nav
          className="flex-1 overflow-y-auto py-6 px-2 space-y-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] flex flex-col items-center"
        >
          {sidebarTop}
          {menuItems.map((item) => (
            <SidebarItem
              key={item.label}
              item={item}
              modern={modernSidebar}
              onNavigate={() => setSidebarOpen(false)}
            />
          ))}
        {/* Same look and left edge as the menu items above. */}
        <div className="!mt-auto flex w-full flex-col items-center gap-2 border-t border-white/[0.08] py-2">
          <button
            type="button"
            onClick={() => askLogout(logout)}
            className="flex items-center justify-center gap-4 px-3 py-[9px] text-md transition-colors rounded-xl w-[249px] pl-6 text-white hover:bg-white/[0.08] hover:text-white"
          >
            <span className="flex items-center justify-center w-[18px] h-[18px] shrink-0">
              <LogOut className="w-[18px] h-[18px]" />
            </span>
            <span className="flex-1 truncate text-left">Logout</span>
          </button>
        </div>

        <div className="w-full border-t border-white/[0.08] px-4 py-3 text-[11px] text-white">
          © 2026 COS
        </div>
        </nav>

      </aside>

      <div className="flex flex-col flex-1 overflow-hidden min-w-0 bg-[#F4F4F4]">
        <div className="lg:hidden flex items-center h-12 px-2 border-b border-border bg-background shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            className="flex items-center justify-center w-9 h-9 rounded-[10px] bg-[#F4F4F4] hover:bg-muted transition-colors"
          >
            <Menu className="w-5 h-5 text-black" />
          </button>
        </div>

        <main ref={mainRef} className="min-w-0 flex-1 overflow-auto bg-[#F4F4F4] p-4 pt-[17px] sm:p-5 sm:pt-[17px] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {/* data-fixed-page (a page root that also has data-fill-page) pins this area to exactly the visible height,
              so the page scrolls inside its own panels (e.g. the chat) instead of growing past the screen. */}
          <div className="mx-auto flex min-h-full w-full max-w-none flex-col has-[[data-fixed-page]]:h-full">
            <p className="mb-2 shrink-0 whitespace-nowrap text-[16px] font-medium text-black lg:text-[20px]">{pageTitle}</p>
            {/* A page can mark its root with data-fill-page to stretch to the
                full height of this area (otherwise it is only as tall as its
                content, e.g. a filter panel collapsing on an empty result). */}
            <div className="min-h-0 flex-1 has-[>[data-fill-page]]:flex has-[>[data-fill-page]]:flex-col">{children}</div>
          </div>
        </main>
      </div>
      </div>
    </div>
  )
}