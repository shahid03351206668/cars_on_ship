import type { AuctionBid } from "@/api/auctionBids"

// The auction's own status comes from the Japan auction API. When our team sets one of these on the user's bid
// (COS Auction Bid), that status is shown instead, on every Auction User page.
// Underbid is shown too: it tells the user someone else bid higher (also after the Auctioneer records a negotiation for the highest bid).
// Pending is worked out by the system and Cancelled is the user's own choice, so they never replace it.
const STAFF_STATUSES: AuctionBid["status"][] = ["Placed in Japan", "Won", "Lost", "Unsold", "Negotiation", "Underbid"]

/** The status our team set on the user's bid, or null when the auction's own status should be shown. */
export const staffStatus = (bid?: AuctionBid | null): AuctionBid["status"] | null => (bid && STAFF_STATUSES.includes(bid.status) ? bid.status : null)

/** Text colour for a status set by our team. */
export const staffColor = (status: string) => (status === "Won" ? "text-[#34c759]" : status === "Lost" ? "text-[#ff2d55]" : "text-[#ff8c27]")
