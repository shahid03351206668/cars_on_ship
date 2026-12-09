import { Outlet } from 'react-router-dom'
import AppHeader from './AppHeader'
import Footer from '../common/Footer'
import { useDesktopZoom, usePopupZoom, WIDE_DESIGN_ZOOM } from '@/hooks/useDesktopZoom'

// The public site is drawn for a desktop. From 1024px up the whole page is shown at the same fixed scale as the Seller / Buyer dashboards
// (0.8), so a 1280px laptop gets the desktop layout unchanged. Phones and tablets are not scaled.
export default function AppLayout() {
  const zoom = useDesktopZoom(WIDE_DESIGN_ZOOM)
  usePopupZoom(zoom)
  return (
    <div style={zoom === 1 ? undefined : { zoom, minHeight: `${100 / zoom}vh` }} className="flex flex-col min-h-screen bg-white">
      <AppHeader />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
