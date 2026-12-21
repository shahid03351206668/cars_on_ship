import { useMemo } from "react"
import { useAuthStore } from "@/store/auth"
import { MARKET_PANEL_TABS, type PanelTab } from "./NotificationPanel"
import { AUCTION_TABS, AUCTIONEER_TABS, MARKET_TABS, type NotificationTab } from "./tabs"

// The notification tabs belong to the PERSON (their roles), not to the dashboard they happen to be on, so a Seller sees
// the same tabs on the Seller, Buyer or Auction dashboard.
//   * Buyer / Seller (Sales User)  -> the market tabs (Offers, Wallet & Payments, Ad Expires, Call Back ...)
//   * Auction User                 -> the auction tabs (Bids & Results, Shipment Updates, ...)
//   * Auctioneer                   -> the auctioneer tabs (Bids, Payments, ...)
// An account with several of these roles gets all of their tabs together (a tab title is never repeated).

function unique<T extends { title: string }>(lists: T[][]): T[] {
  const seen = new Set<string>()
  return lists.flat().filter((t) => (seen.has(t.title) ? false : (seen.add(t.title), true)))
}

const toPanelTab = (t: NotificationTab): PanelTab => ({
  title: t.title,
  match: (i) => t.match({ category: i.category ?? "", notification_type: i.type ?? "" } as never),
})

export function notificationTabsFor(roles: readonly string[]) {
  const auctioneer = roles.includes("Auctioneer")
  const auction = roles.includes("Auction User")
  // a login with no known role (or only a Buyer / Seller one) gets the market tabs
  const market = roles.includes("Buyer") || roles.includes("Sales User") || (!auctioneer && !auction)

  // Full page: a notification goes to the first tab it matches, so the specialised tabs come before the market ones.
  let pageTabs = unique<NotificationTab>([auctioneer ? AUCTIONEER_TABS : [], auction ? AUCTION_TABS : [], market ? MARKET_TABS : []])
  // "Other" already collects the non-bid Miscellaneous notifications, so a second "Miscellaneous" tab would stay empty
  if (pageTabs.some((t) => t.title === "Other")) pageTabs = pageTabs.filter((t) => t.title !== "Miscellaneous")

  // Dropdown (bell): every tab filters the same list, so the order is only for show.
  const panelTabs = unique<PanelTab>([market ? MARKET_PANEL_TABS : [], auction ? AUCTION_TABS.map(toPanelTab) : [], auctioneer ? AUCTIONEER_TABS.map(toPanelTab) : []])

  return { pageTabs, panelTabs }
}

export function useNotificationTabs() {
  const roles = useAuthStore((s) => s.user?.roles)
  return useMemo(() => notificationTabsFor(roles ?? []), [roles])
}
