import type { CosNotification } from "@/api/cosNotifications"

// The tabs (sections) of a notifications page. Each role sees the ones that fit what it receives. A notification
// belongs to the first tab it matches; `activity` adds the account's login activity to that tab.
export interface NotificationTab {
  title: string
  match: (n: CosNotification) => boolean
  activity?: boolean
}

const category = (name: string) => (n: CosNotification) => n.category === name
const types = (...names: string[]) => (n: CosNotification) => names.includes(n.notification_type)

// Buyer and Seller
export const MARKET_TABS: NotificationTab[] = [
  { title: "Miscellaneous", match: category("Miscellaneous") },
  { title: "Shipment Updates", match: category("Shipment Updates") },
  { title: "Wallet & Payments", match: category("Wallet & Payments") },
  { title: "Documents & Compliance", match: category("Documents & Compliance") },
  { title: "Account & Security", match: category("Account & Security"), activity: true },
]

// Auction User: their bids and the results, their cars' shipping, their money
const BID_TYPES = ["bid_update", "auction_result"]
export const AUCTION_TABS: NotificationTab[] = [
  { title: "Bids & Results", match: types(...BID_TYPES) },
  { title: "Shipment Updates", match: category("Shipment Updates") },
  { title: "Wallet & Payments", match: category("Wallet & Payments") },
  { title: "Account & Security", match: category("Account & Security"), activity: true },
  { title: "Other", match: (n) => category("Miscellaneous")(n) && !BID_TYPES.includes(n.notification_type) },
]

// Auctioneer: the bids placed and cancelled, and the won cars that have been paid for
export const AUCTIONEER_TABS: NotificationTab[] = [
  { title: "Bids", match: types("new_bid", "bid_cancelled") },
  { title: "Payments", match: types("invoice_paid") },
  { title: "Account & Security", match: category("Account & Security"), activity: true },
]
