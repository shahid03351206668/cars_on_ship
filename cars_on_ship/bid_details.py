"""Fills in the car details of bids that were placed before those details were kept on the bid.

A bid keeps a small copy of the car (photo, lot number, chassis, average price) so lists need no call to the
auction service. Bids placed before that copy existed have those fields empty, so the first time such a bid is
shown it is looked up once, saved on the bid, and used from then on.
"""

import frappe
from frappe.utils import cint

from cars_on_ship import japan_auction

BID_DOCTYPE = "COS Auction Bid"


def _values(lot):
    return {
        "photo": ((lot.get("photos") or [{}])[0] or {}).get("medium") or "",
        "lot_number": str(lot.get("lot_number") or ""),
        "chassis_no": "-".join(p for p in (lot.get("body"), lot.get("chassis_number")) if p),
        "average_price": cint(lot.get("estimated_price")),
    }


def fill(rows):
    """`rows` are bid rows from frappe.get_all that include name, lot_id and photo. Missing details are added in place and saved."""
    missing = [r for r in rows if r.get("lot_id") and not r.get("photo")]
    if not missing:
        return rows
    try:
        lots = {lot["lot_id"]: lot for lot in japan_auction.lots_by_ids(sorted({r.lot_id for r in missing}))}
    except Exception:
        # the auction service being down must never break a list
        frappe.log_error(frappe.get_traceback(), "Bid details lookup")
        return rows

    changed = False
    for r in missing:
        lot = lots.get(r.lot_id)
        if not lot:
            continue
        found = _values(lot)
        # only fill what the row asked for and what is still empty
        update = {k: v for k, v in found.items() if k in r and not r.get(k) and v}
        if not update:
            continue
        frappe.db.set_value(BID_DOCTYPE, r.name, update, update_modified=False)
        r.update(update)
        changed = True
    if changed:
        frappe.db.commit()  # lists are read with GET requests, which do not save on their own
    return rows
