import NotificationsView from "@/components/notifications/NotificationsView"
import { AUCTION_TABS } from "@/components/notifications/tabs"

// The Auction User's notifications: bids and results, shipping of their cars, wallet and invoices, account.
export default function AuctionNotifications() {
  return <NotificationsView tabs={AUCTION_TABS} />
}
