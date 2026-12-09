import type { UserRole } from "../api/auth";

// The dashboard a person lands on by default. An Auction User also holds the
// Sales User and Buyer roles, so Auction comes first.
export function dashboardPath(roles: UserRole[]): string {
  // An Auctioneer only ever has this one dashboard.
  if (roles.includes("Auctioneer")) return "/auctioneer";
  if (roles.includes("Auction User")) return "/auction";
  if (roles.includes("Sales User")) return "/seller";
  return "/buyer";
}
