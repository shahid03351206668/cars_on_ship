"""Bids placed by Auction Users on lots of the Japanese auction.

A bid is a request: the person in Japan places it for the user. Only the lot's ID is
stored (plus a small summary for listings), never the auction data itself.
"""

import json
import re

import frappe
from frappe.utils import cint, flt

from cars_on_ship import bid_details, japan_auction
from cars_on_ship.auctioneer import LAST_STAGE, STAGES
from cars_on_ship.cos_notify import notify
from cars_on_ship.deposits import COMPETING, HOLD_STATUSES, bid_requirement, hold_for, yen_rate

BID_DOCTYPE = "COS Auction Bid"
FAVOURITE_DOCTYPE = "COS Favourite Auction"
ACTIVE = ("Pending", "Placed in Japan", "Underbid")
def _can_change(bid):
    # Pending = the highest bid, Underbid = someone bid higher; both can still be changed until our bidding on the car closes
    # (the auction's start time minus the hours set on the Japanese Auction Setting, 8 by default)
    if bid.status not in ("Pending", "Underbid") or not bid.auction_date:
        return False
    return not japan_auction.bidding_closed(bid.auction_date)


def _shape(bid):
    return {
        "name": bid.name,
        "lot_id": bid.lot_id,
        "amount": cint(bid.bid_amount),
        "status": bid.status,
        "final_price": cint(bid.get("final_price")),  # the price the lot sold for, set by the agent
        "created": str(bid.creation)[:19],
        "can_change": _can_change(bid),
        "highest": bid.status != "Underbid",
    }


def _tell(user, title, message, bid):
    """Tell a bidder about a change to their bid. A notification that cannot be made never stops the bid."""
    try:
        notify(user, "bid_update", title, message, link="/auction/bids", category="Miscellaneous", actor=frappe.session.user, reference_doctype=BID_DOCTYPE, reference_name=bid)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Bid notification")


def _tell_auctioneers(kind, title, bid):
    """Tell every Auctioneer about a bid. A notification that cannot be made never stops the bid."""
    try:
        from cars_on_ship.auctioneer import auctioneers_for

        who = frappe.db.get_value("User", bid.user, "full_name") or bid.user
        day = str(bid.get("auction_date") or "")[:10]
        text = f"{who} bid {cint(bid.bid_amount):,} JPY on {_car(bid)}" if kind == "new_bid" else f"{who} cancelled the bid of {cint(bid.bid_amount):,} JPY on {_car(bid)}"
        if bid.get("lot_number"):
            text += f" (lot {bid.lot_number})"
        notify(auctioneers_for(bid.get("auction_house")), kind, title, text, link=f"/auctioneer/all-auctions?date={day}" if day else "/auctioneer/all-auctions",
               category="Miscellaneous", actor=bid.user, reference_doctype=BID_DOCTYPE, reference_name=bid.name)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Auctioneer bid notification")


def _car(bid):
    return " ".join(p for p in (str(bid.get("year") or ""), (bid.get("make") or "").title(), (bid.get("model") or "").title()) if p) or "the car"


def _rebalance(lot_id):
    """Puts the bids on one car in order: the highest (the earlier bid wins a tie) is Pending and holds its share of
    the wallet; every other bid is Underbid and holds nothing. Bidders whose place changed are told."""
    rows = frappe.get_all(
        BID_DOCTYPE,
        filters={"lot_id": lot_id, "status": ["in", list(COMPETING)]},
        fields=["name", "user", "bid_amount", "status", "held_amount", "held_rate", "creation", "make", "model", "year"],
        order_by="bid_amount desc, creation asc",
        limit_page_length=0,
    )
    if not rows or rows[0].status == "Placed in Japan":
        return  # once the top bid is placed in Japan nothing about the lot changes any more
    if frappe.db.exists(BID_DOCTYPE, {"lot_id": lot_id, "status": ["in", ["Won", "Negotiation"]]}):
        return  # the Auctioneer has recorded a result: the outbid bids stay Underbid and must not move up
    for i, r in enumerate(rows):
        if i == 0:
            status = "Pending"
        elif r.status == "Placed in Japan":
            status = r.status
        else:
            status = "Underbid"
        # the yen rate is taken again only when the bid starts holding (it was Underbid before)
        held, rate = hold_for(status, r.bid_amount, r.held_rate, fresh=r.status not in HOLD_STATUSES)
        if status == r.status and cint(held) == cint(r.held_amount):
            continue
        frappe.db.set_value(BID_DOCTYPE, r.name, {"status": status, "held_amount": held, "held_rate": rate}, update_modified=False)
        if status != r.status:
            if status == "Underbid":
                _tell(r.user, "You were outbid", f"Someone bid higher on {_car(r)}. Raise your bid to be the highest again.", r.name)
            else:
                _tell(r.user, "Your bid is the highest", f"Your bid on {_car(r)} is now the highest.", r.name)


def _require_funds(lot_id, amount):
    """A bid that would be the highest needs its share of the wallet to be free (confirmed money only)."""
    need = bid_requirement(frappe.session.user, amount, lot_id)
    if need["locked"]:
        frappe.throw("Bidding is closed for this lot.")
    if need["shortfall"] > 0:
        frappe.throw(
            f"Your wallet does not have enough free balance for this bid. You need {need['shortfall']:,} more. "
            "Please deposit; you can bid once the deposit is confirmed."
        )


def _own_bid(name):
    """The bid, only if it belongs to the logged-in user."""
    japan_auction._require_access()
    if not frappe.db.exists(BID_DOCTYPE, {"name": name, "user": frappe.session.user}):
        frappe.throw("That bid could not be found.")
    return frappe.get_doc(BID_DOCTYPE, name)


def _amount(value):
    amount = cint(value)
    if amount <= 0:
        frappe.throw("Please enter your bid amount.")
    return amount


def _closed_message(auction_date):
    closes = japan_auction.bidding_closes_at(auction_date)
    when = f" on {closes:%d.%m.%Y at %H:%M} (Japan time)" if closes else ""
    return f"Bidding on this car closed{when}. Our bidding ends {japan_auction.bid_close_hours()} hours before the auction starts."


def _above_start(lot, amount):
    """A bid must be at least the lot's start price (when the auction gave one)."""
    start = cint((lot or {}).get("start_price"))
    if start and amount < start:
        frappe.throw(f"Your bid must be at least the start price of {start:,} ¥.")


@frappe.whitelist()
def get_my_bid(lot_id):
    """The logged-in user's current bid on this lot (cancelled ones are ignored), or None."""
    japan_auction._require_access()
    rows = frappe.get_all(
        BID_DOCTYPE,
        filters={"user": frappe.session.user, "lot_id": lot_id, "status": ["!=", "Cancelled"]},
        pluck="name",
        order_by="creation desc",
        limit=1,
    )
    return _shape(frappe.get_doc(BID_DOCTYPE, rows[0])) if rows else None


@frappe.whitelist()
def place_bid(lot_id, amount):
    japan_auction._require_access()
    amount = _amount(amount)

    lot = japan_auction.get_lot(lot_id)  # also checks the lot exists
    if lot["status"] != "Upcoming":
        frappe.throw("Bidding is closed for this lot.")
    if not lot.get("bidding_open"):
        frappe.throw(_closed_message(lot["auction_date"]))
    if get_my_bid(lot["lot_id"]):
        frappe.throw("You already have a bid on this lot.")
    _above_start(lot, amount)
    _require_funds(lot["lot_id"], amount)

    bid = frappe.get_doc(
        {
            "doctype": BID_DOCTYPE,
            "naming_series": "B-.MM.-.YY.-.###",  # B-11-26-001: bid, month, year, count
            "user": frappe.session.user,
            "lot_id": lot["lot_id"],
            "bid_amount": amount,
            "status": "Pending",
            # a small summary so a "My Bids" list needs no call to the auction service
            "make": lot["make"],
            "model": lot["model"],
            "year": lot["year"] or None,
            "auction_house": lot["auction_house"],
            "auction_date": lot["auction_date"],
            # for the Auctioneer's lists
            "lot_number": str(lot.get("lot_number") or ""),
            "chassis_no": "-".join(p for p in (lot.get("body"), lot.get("chassis_number")) if p),
            "photo": ((lot.get("photos") or [{}])[0] or {}).get("medium") or "",
            "average_price": cint(lot.get("estimated_price")),
        }
    )
    bid.insert(ignore_permissions=True)
    _rebalance(bid.lot_id)  # it is the highest, or Underbid
    bid.reload()
    _tell_auctioneers("new_bid", "New bid", bid)
    return _shape(bid)


@frappe.whitelist()
def update_bid(name, amount):
    bid = _own_bid(name)
    if bid.status in ("Pending", "Underbid") and bid.auction_date and japan_auction.bidding_closed(bid.auction_date):
        frappe.throw(_closed_message(bid.auction_date))
    if not _can_change(bid):
        frappe.throw("This bid can no longer be changed.")
    amount = _amount(amount)
    if bid.status == "Pending" and amount < cint(bid.bid_amount):
        frappe.throw("You cannot lower your bid while it is the highest bid.")
    try:
        lot = japan_auction.get_lot(bid.lot_id)
    except Exception:
        lot = None  # the auction service could not be reached: the bid was above the start price when it was placed
    _above_start(lot, amount)
    _require_funds(bid.lot_id, amount)
    bid.bid_amount = amount
    bid.save(ignore_permissions=True)
    _rebalance(bid.lot_id)
    bid.reload()
    return _shape(bid)


@frappe.whitelist()
def cancel_bid(name):
    bid = _own_bid(name)
    if not _can_change(bid):
        frappe.throw("This bid can no longer be cancelled.")
    was_highest = bid.status == "Pending"
    bid.status = "Cancelled"
    bid.save(ignore_permissions=True)
    _tell_auctioneers("bid_cancelled", "Bid cancelled", bid)
    if was_highest:
        # nobody is left above them, so every bid under it is cancelled too: they start again as new bids
        for other in frappe.get_all(BID_DOCTYPE, filters={"lot_id": bid.lot_id, "status": "Underbid"}, fields=["name", "user", "make", "model", "year"], limit_page_length=0):
            frappe.db.set_value(BID_DOCTYPE, other.name, {"status": "Cancelled", "held_amount": 0}, update_modified=False)
            _tell(other.user, "Your bid was cancelled", f"The highest bid on {_car(other)} was cancelled, so your bid was cancelled too. You can bid again.", other.name)
    else:
        _rebalance(bid.lot_id)
    return _shape(bid)


def _ids(value):
    """A list of lot IDs sent from the browser (a JSON string), cleaned."""
    if isinstance(value, str):
        try:
            value = json.loads(value or "[]")
        except ValueError:
            value = []
    out = []
    for i in value or []:
        i = str(i).strip()
        if re.fullmatch(r"[A-Za-z0-9]{6,24}", i) and i not in out:
            out.append(i)
    return out[:200]


@frappe.whitelist()
def get_bid_info(lot_ids=None):
    """For each lot: the user's own bid, the highest bid of the other users (amount only, never who) and how many bids the lot has."""
    japan_auction._require_access()
    ids = _ids(lot_ids)
    info = {i: {"mine": None, "top_other": 0, "count": 0} for i in ids}
    if not ids:
        return info

    rows = frappe.get_all(
        BID_DOCTYPE,
        filters={"lot_id": ["in", ids], "status": ["!=", "Cancelled"]},
        fields=["name", "user", "lot_id", "bid_amount", "status", "final_price", "auction_date", "creation"],
        order_by="creation desc",
    )
    for r in rows:
        entry = info[r.lot_id]
        entry["count"] += 1
        if r.user == frappe.session.user:
            entry["mine"] = entry["mine"] or _shape(r)
        else:
            entry["top_other"] = max(entry["top_other"], cint(r.bid_amount))
    return info


@frappe.whitelist()
def get_lot_bids(lot_id):
    """Every bid on one lot, from all users and in every status (highest first). Amounts only: who bid is never shown,
    only which of the bids is the logged-in user's own."""
    japan_auction._require_access()
    lot_id = str(lot_id or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{6,24}", lot_id):
        return []
    rows = frappe.get_all(
        BID_DOCTYPE,
        filters={"lot_id": lot_id},
        fields=["name", "user", "bid_amount", "status", "creation"],
        order_by="bid_amount desc, creation asc",
        limit_page_length=200,
    )
    return [
        {"amount": cint(r.bid_amount), "status": r.status, "created": str(r.creation)[:19], "mine": r.user == frappe.session.user}
        for r in rows
    ]


@frappe.whitelist()
def get_my_lot_ids():
    """The lots the user has bid on and the lots they favourited (newest first)."""
    japan_auction._require_access()
    user = frappe.session.user
    bids = frappe.get_all(
        BID_DOCTYPE,
        filters={"user": user, "status": ["!=", "Cancelled"]},
        pluck="lot_id",
        order_by="creation desc",
    )
    favourites = frappe.get_all(FAVOURITE_DOCTYPE, filters={"user": user}, pluck="lot_id", order_by="creation desc")
    return {"bids": list(dict.fromkeys(bids)), "favourites": list(dict.fromkeys(favourites))}


@frappe.whitelist()
def toggle_favourite(lot_id):
    """Adds the lot to the user's favourites, or removes it if it is already there."""
    japan_auction._require_access()
    lot_id = (lot_id or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{6,24}", lot_id):
        frappe.throw("That lot could not be found.")

    existing = frappe.get_all(FAVOURITE_DOCTYPE, filters={"user": frappe.session.user, "lot_id": lot_id}, pluck="name")
    if existing:
        for name in existing:
            frappe.delete_doc(FAVOURITE_DOCTYPE, name, ignore_permissions=True)
        return {"favourite": False}
    frappe.get_doc({"doctype": FAVOURITE_DOCTYPE, "user": frappe.session.user, "lot_id": lot_id}).insert(ignore_permissions=True)
    return {"favourite": True}


# ── The Auction User's dashboard and winning bids ────────────────────────
DASHBOARD_FIELDS = [
    "name", "lot_id", "status", "bid_amount", "final_price", "make", "model", "year", "auction_house", "auction_date",
    "photo", "average_price", "shipping_stage", "chassis_no", "lot_number", "creation",
]


def _car_title(bid):
    return " ".join(p for p in (str(bid.get("year") or ""), (bid.get("make") or "").title(), (bid.get("model") or "").title()) if p)


def _slide(bid):
    return {
        "name": bid.name,
        "lot_id": bid.lot_id,
        "status": "won" if bid.status == "Won" else "active",
        "title": _car_title(bid),
        "auction_date": str(bid.auction_date or "")[:16],
        "auction_house": bid.auction_house or "",
        "my_bid": cint(bid.bid_amount),
        "average_price": cint(bid.average_price),
        "sold_price": cint(bid.final_price) or cint(bid.bid_amount),
        "photo": bid.photo or "",
        "stage": cint(bid.shipping_stage),
        "can_change": _can_change(bid),
    }


@frappe.whitelist()
def get_dashboard():
    """What the dashboard shows: the counters, the bids to page through and the number of open buyer requests."""
    japan_auction._require_access()
    user = frappe.session.user
    rows = frappe.get_all(
        BID_DOCTYPE,
        filters={"user": user, "status": ["!=", "Cancelled"]},
        fields=DASHBOARD_FIELDS,
        order_by="creation desc",
        limit_page_length=0,
    )
    # only the bids the dashboard shows need their car details
    shown = [r for r in rows if r.status == "Won"][:3] + [r for r in rows if r.status in ("Pending", "Underbid", "Placed in Japan", "Negotiation")][:7]
    bid_details.fill(shown)
    won = [r for r in rows if r.status == "Won"]
    active = [r for r in rows if r.status in ("Pending", "Underbid", "Placed in Japan", "Negotiation")]
    return {
        "cars_won": len(won),
        "in_shipping": sum(1 for r in won if 0 < cint(r.shipping_stage) < LAST_STAGE),
        "departed": sum(1 for r in won if cint(r.shipping_stage) >= LAST_STAGE),
        "favourites": frappe.db.count(FAVOURITE_DOCTYPE, {"user": user}),
        "requested_cars": frappe.db.count("Request Car", {"status": "Activate"}),
        "bids": [_slide(r) for r in won[:3] + active[:7]],
    }


@frappe.whitelist()
def get_winning_bids():
    """The user's won cars with the shipping stage each has reached and when every finished stage was ticked."""
    japan_auction._require_access()
    rows = frappe.get_all(
        BID_DOCTYPE,
        filters={"user": frappe.session.user, "status": "Won"},
        fields=DASHBOARD_FIELDS + ["result_recorded_on"],
        order_by="result_recorded_on desc, creation desc",
        limit_page_length=0,
    )
    bid_details.fill(rows)
    done = {}
    if rows:
        for s in frappe.db.sql(
            """select parent, stage_no, completed_on from `tabCOS Auction Shipment Stage`
               where parenttype = %s and parent in %s""",
            (BID_DOCTYPE, tuple(r.name for r in rows)),
            as_dict=True,
        ):
            done.setdefault(s.parent, {})[cint(s.stage_no)] = str(s.completed_on or "")[:16]
    for r in rows:  # the win and the invoice stage are completed from the moment the car is won
        when = str(r.result_recorded_on or "")[:16]
        for n in (1, 2):
            done.setdefault(r.name, {}).setdefault(n, when)
    return {
        "stages": [{"title": t, "text": d} for t, d in STAGES],
        "bids": [
            {**_slide(r), "chassis": r.chassis_no or "", "lot_number": r.lot_number or "", "completed": done.get(r.name, {})}
            for r in rows
        ],
    }


# ── Keeping old bids in line (after every bench migrate) ─────────────────
def after_migrate():
    """Sets the held amount and the Pending / Underbid order of the bids that already exist. Safe to run again."""
    try:
        if not yen_rate():
            # without a rate the held amounts would all become 0, which would free everyone's money: leave them as they are
            frappe.log_error(title="Bid held amounts", message="The yen exchange rate is not set, so the held amounts of the bids were not updated. Add a JPY rate in Currency Exchange and run bench migrate again.")
            return
        lots = frappe.get_all(BID_DOCTYPE, filters={"status": ["in", list(COMPETING)]}, pluck="lot_id", distinct=True)
        for lot_id in lots:
            _rebalance(lot_id)
        for r in frappe.get_all(BID_DOCTYPE, fields=["name", "status", "bid_amount", "held_amount", "held_rate"], limit_page_length=0):
            held, rate = hold_for(r.status, r.bid_amount, r.held_rate)  # bids made before the rate was kept get today's rate
            if cint(held) != cint(r.held_amount) or flt(rate) != flt(r.held_rate):
                frappe.db.set_value(BID_DOCTYPE, r.name, {"held_amount": held, "held_rate": rate}, update_modified=False)
        frappe.db.commit()
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Bid held amounts")
