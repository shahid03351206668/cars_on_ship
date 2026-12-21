import NotificationsView from "@/components/notifications/NotificationsView"
import { AUCTIONEER_TABS } from "@/components/notifications/tabs"

// The Auctioneer's notifications: bids placed and cancelled, won cars that were paid for, account.
export default function AuctioneerNotifications() {
  return <NotificationsView tabs={AUCTIONEER_TABS} />
}
