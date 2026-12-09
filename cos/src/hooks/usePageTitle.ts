import { useLocation } from "react-router-dom"

// ─── Route → Title map ────────────────────────────────────────
const ROUTE_TITLES: { path: string; title: string }[] = [
  { path: '/buyer/browse',           title: 'All Cars' },
  { path: '/buyer/myoffer',          title: 'My Offers' },
  { path: '/buyer/request',          title: 'Request a Car' },
  { path: '/buyer/messages',         title: 'Messages' },
  { path: '/buyer/tracking',         title: 'Tracking' },
  { path: '/buyer/deals',            title: 'Deals' },
  { path: '/buyer/recent-viewed',    title: 'Recent Viewed Cars' },
  { path: '/buyer/recently-viewed-cars', title: 'Recently Viewed Cars' },
  { path: '/buyer/car',              title: 'Car Details' },
  { path: '/buyer/importerdetail',   title: 'Importer Details' },
  { path: '/buyer/saved-cars',       title: 'Favourite Cars' },
  { path: '/buyer/wallet',           title: 'Wallet / Payments' },
  { path: '/buyer/help-support',     title: 'Help & Support' },
  { path: '/buyer/notifications',    title: 'Notifications' },
  { path: '/buyer/profile-settings', title: 'Profile & Settings' },
  { path: '/buyer',                  title: 'Dashboard' },
  { path: '/seller/messages',        title: 'Messages' },
  { path: '/seller/mycars',          title: 'My Cars' },
  { path: '/seller/offers',          title: 'All Offers' },
  { path: '/seller/car',             title: 'Car Details' },
  { path: '/seller/advance-received', title: 'Advance Received' },
  { path: '/seller/tracking',        title: 'Tracking' },
  { path: '/seller/deals',           title: 'Deals' },
  { path: '/seller/wallet',          title: 'Wallet / Payments' },
  { path: '/seller/help-support',    title: 'Help & Support' },
  { path: '/seller/notifications',   title: 'Notifications' },
  { path: '/seller/call-back-requests', title: 'Call Back Requests' },
  { path: '/seller/requested-cars', title: 'Requested Cars' },
  { path: '/seller/enquiries', title: 'Enquiries' },
  { path: '/seller/profile-settings',title: 'Profile & Settings' },
  { path: '/seller/addcar',          title: 'Add a Car' },
  { path: '/app/my-cars',            title: 'My Cars' },
  { path: '/app/offers',             title: 'All Offers' },
  { path: '/app/tracking',           title: 'Tracking' },
  { path: '/app/deals',              title: 'Deals' },
  { path: '/app/messages',           title: 'Messages' },
  { path: '/seller',                 title: 'Dashboard' },
]

// The name of the dashboard page the visitor is on (shown at the top-left of
// the page content).
export function usePageTitle(): string {
  const { pathname } = useLocation()
  // Longest matching path wins, so "/seller/offers" is "All Offers" and not
  // the "/seller" Dashboard entry.
  const match = ROUTE_TITLES
    .filter(({ path }) => pathname === path || pathname.startsWith(path + '/'))
    .sort((x, y) => y.path.length - x.path.length)[0]
  return match?.title ?? 'Dashboard'
}

