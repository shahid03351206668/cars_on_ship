import { useEffect, useState } from "react"

// The Auction User and Auctioneer dashboards are drawn slightly smaller than the Seller / Buyer ones: header, sidebar, pages
// and pop-ups all share one fixed scale, so text, headings, icons and images stay in proportion. The scale does not depend
// on the screen width (every screen from 1024px up gets the same one), so desktop and laptop look the same. Phones and
// tablets below 1024px are left as they are.
const COMPACT_ZOOM = 0.87
const FROM = 1024

// The Seller and Buyer dashboards are drawn for a desktop (their wide layout starts at 1536px). 0.8 shows that same layout, unchanged,
// on a 1280px laptop (1280 / 0.8 = 1600px).
export const WIDE_DESIGN_ZOOM = 0.8

const zoomFor = (width: number, scale: number) => (width >= FROM ? scale : 1)

export function useDesktopZoom(scale: number = COMPACT_ZOOM) {
  const [zoom, setZoom] = useState(() => zoomFor(window.innerWidth, scale))
  useEffect(() => {
    const update = () => setZoom(zoomFor(window.innerWidth, scale))
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [scale])
  return zoom
}

/**
 * Pop-ups are drawn straight into <body>, outside a scaled page. While a scaled shell (Seller / Buyer dashboards, the public site) is
 * mounted this marks <body>, and index.css gives those pop-ups the same scale.
 */
export function usePopupZoom(zoom: number) {
  useEffect(() => {
    if (zoom === 1) return
    document.body.classList.add("cos-zoomed")
    document.body.style.setProperty("--cos-zoom", String(zoom))
    return () => {
      document.body.classList.remove("cos-zoomed")
      document.body.style.removeProperty("--cos-zoom")
    }
  }, [zoom])
}

/** Style for the full-screen root of a dashboard: scaled, and lengthened so it still fills the window exactly. */
export const zoomedRootStyle = (zoom: number): React.CSSProperties =>
  zoom === 1 ? { height: "100vh" } : { zoom, height: `${100 / zoom}vh` }

// Pop-ups and side panels are drawn above the page (in document.body), outside the scaled dashboard, so they take the
// same scale themselves. Heights are divided by the scale so they still end exactly at the screen edge.
/** Style for a centred pop-up panel: scaled, and never taller than `vh` percent of the screen. */
export const dialogPanelStyle = (zoom: number, vh = 94): React.CSSProperties =>
  zoom === 1 ? { maxHeight: `${vh}vh` } : { zoom, maxHeight: `${vh / zoom}vh` }

/** Style for a side panel that fills the screen's height. */
export const drawerPanelStyle = (zoom: number): React.CSSProperties =>
  zoom === 1 ? { height: "100vh" } : { zoom, height: `${100 / zoom}vh` }
