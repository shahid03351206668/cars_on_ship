// The Vehicle Status record that means "still on the ship" — found by name
// ("On Ship", "On Sea"...) so the filters use whatever the doctype calls it.
export function pickOnShipStatus(statuses?: { name: string }[]): string {
  return statuses?.find((s) => /ship|sea/i.test(s.name))?.name ?? "On Ship"
}

// The Landed / On Ship quick filters in the buyer header carry their choice
// in `/buyer/browse?status=…`; these two map that value to the status name
// (and back) so the header and the Browse page always agree.
export type StatusParam = "landed" | "on-ship"

export function statusFromParam(param: string | null, statuses?: { name: string }[]): string | null {
  if (param === "landed") return "Landed"
  if (param === "on-ship") return pickOnShipStatus(statuses)
  return null
}

export function paramFromStatus(name: string, statuses?: { name: string }[]): StatusParam | null {
  if (name === "Landed") return "landed"
  if (name === pickOnShipStatus(statuses)) return "on-ship"
  return null
}
