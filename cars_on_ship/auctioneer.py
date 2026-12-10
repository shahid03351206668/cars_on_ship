"""Everything the Auctioneer dashboard needs.

The Auctioneer records what happened to each lot at the actual auction and then follows the won cars
through the 13 shipping stages. All of it lives on the COS Auction Bid doctype; nothing is stored twice.

A "lot" in these lists is every live bid on one lot grouped together: the highest bid is the lot's top bid and
its user is the highest bidder. Recording "Won" gives the car to that bidder (every other bid on the lot is Lost).

Only the Auctioneer role (and the Administrator) may call these functions. The Auctioneer never places bids
in the app; they place them at the auction house in Japan for the Auction Users, then record the result here.
"""

import json

import frappe
from frappe.utils import add_months, cint, flt, get_datetime, get_first_day, get_last_day, now_datetime, nowdate

from cars_on_ship import bid_details
from cars_on_ship.cos_notify import notify

BID_DOCTYPE = "COS Auction Bid"
ROLE = "Auctioneer"

# Every bid an Auction User places is shown to the Auctioneer straight away (Pending), so they know which car
# to bid on and at what price. It stays "awaiting" until they record the result of the auction.
AWAITING_STATUSES = ("Pending", "Placed in Japan", "Underbid")  # Underbid bids sit under the highest one of their car
AWAITING = "Placed in Japan"
RESULT_STATUSES = ("Won", "Lost", "Unsold", "Negotiation")
LIVE_STATUSES = AWAITING_STATUSES + RESULT_STATUSES

# status -> the key the dashboard uses
KEY = {"Pending": "awaiting", "Underbid": "awaiting", AWAITING: "awaiting", "Won": "won", "Lost": "lost", "Unsold": "unsold", "Negotiation": "negotiation"}
RESULTS = {"won": "Won", "lost": "Lost", "unsold": "Unsold", "negotiation": "Negotiation"}

LAST_STAGE = 13  # Shipped / Departed
STAGES = [
    ("Auction Won", "Winning bid confirmed; purchase record created .available."),
    ("Payment Pending", "Invoice issued; awaiting payment confirmation."),
    ("Payment Confirmed", "Payment verified and vehicle collection authorized."),
    ("In Transit to Yard", "Vehicle collected and being transported"),
    ("Received at Yard at Japan", "Yard staff confirm receipt and vehicle identity."),
    ("Inspection & Photos", "Condition checks, photos and optional cleaning."),
    ("Export Documentation", "Deregistration, export documents and required inspections."),
    ("Shipping Booked / Date", "Vessel booking confirmed; sailing details recorded."),
    ("In Transit to Port", "Vehicle moving from yard to port, if applicable."),
    ("Received at Port", "Port confirms acceptance of the vehicle."),
    ("Ready for Loading", "Export and carrier requirements satisfied."),
    ("Loaded on Vessel", "Export and carrier requirements satisfied."),
    ("Shipped / Departed", "Vessel has departed; ETA and shipping documents available."),
]

def _f(key, label, kind="text", required=False, options=None, limit=1, placeholder=""):
    return {"key": key, "label": label, "type": kind, "required": required, "options": options or [], "limit": limit, "placeholder": placeholder}


# Every stage stands on its own: the Auctioneer can fill any of them, in any order, and change or undo it later.
# Stage 1 (the win) and stage 3 (Payment Confirmed) have no form: the first happens on its own when the car is won, and the
# second is filled by the system (sync_payment_stage) when every submitted sales invoice of the bid (Main and Extra Charges) is paid in full. Stage 11 has no form either; it is only ticked.
# Stage 2 is recorded on its own when the car is won, but its invoice details can still be added.
TICK_ONLY = {11}
NO_FORM = {1, 3}
FORMS = {
    2: [_f("invoice_no", "Invoice Number"), _f("invoice", "Invoice", "attach")],
    4: [_f("transporter", "Transporter / Driver Name", required=True), _f("pickup_date", "Pick-up Date", "date")],
    5: [
        _f("yard_owner", "Yard Owner Name", required=True, placeholder="Provide yard reference name or Yard Owner Name"),
        _f("yard_location", "Yard Location", "location", placeholder="Select Location"),
    ],
    6: [
        _f("condition", "Vehicle Condition", "select", required=True, options=["Good", "Fair", "Needs attention"]),
        _f("cleaning", "Cleaning", "select", options=["Not needed", "Done"]),
        _f("photos", "Photos", "attach", limit=10),
        _f("notes", "Notes", "longtext"),
    ],
    7: [
        _f("deregistration", "Deregistration", "select", required=True, options=["Pending", "Completed"]),
        _f("export_certificate_no", "Export Certificate No."),
        _f("documents", "Export Documents", "attach", limit=5),
    ],
    8: [
        _f("vessel", "Vessel Name", required=True),
        _f("booking_no", "Booking Number"),
        _f("sailing_date", "Sailing Date", "date"),
        _f("booking_doc", "Booking Confirmation", "attach"),
    ],
    9: [_f("transporter", "Transporter / Driver Name", required=True), _f("dispatch_date", "Dispatch Date", "date"), _f("port", "Destination Port")],
    10: [_f("port", "Port", required=True), _f("received_date", "Received Date", "date"), _f("receipt", "Port Receipt", "attach")],
    12: [_f("vessel", "Vessel Name", required=True), _f("loading_date", "Loading Date", "date"), _f("photos", "Loading Photos", "attach", limit=5)],
    13: [
        _f("vessel", "Vessel Name", required=True),
        _f("departure_date", "Departure Date", "date", required=True),
        _f("eta", "ETA", "date"),
        _f("bl_no", "Bill of Lading No."),
        _f("documents", "Shipping Documents", "attach", limit=5),
    ],
}


HEADINGS = {5: "Yard details"}  # the title of the form when it is not "<stage name> details"


def _stage_list():
    """What the dashboard needs to draw the timeline: each stage with how it is filled."""
    out = []
    for n, (title, text) in enumerate(STAGES, 1):
        kind = "locked" if n == 3 else "auto" if n == 1 else "tick" if n in TICK_ONLY else "form"
        out.append({"title": title, "text": text, "kind": kind, "heading": HEADINGS.get(n, f"{title} details"), "fields": FORMS.get(n, [])})
    return out


BID_FIELDS = [
    "name", "user", "lot_id", "bid_amount", "status", "final_price", "make", "model", "year", "auction_house",
    "auction_date", "lot_number", "chassis_no", "photo", "average_price", "shipping_stage", "result_recorded_on", "creation",
]


# ── helpers ──────────────────────────────────────────────────────────────
def _require():
    frappe.only_for([ROLE])


# ── which auction houses an Auctioneer works ─────────────────────────────
# Each Auctioneer has a COS Auctioneer Assignment: the auction houses they work (a child table) or "all houses". They see
# and can change only the bids of those houses. An Auctioneer with no (or a disabled) assignment sees nothing.
ASSIGNMENT = "COS Auctioneer Assignment"
ASSIGNMENT_HOUSE = "COS Auctioneer Assignment House"
NO_HOUSE = ["-- no auction house --"]  # an "in" list that matches no bid


def _houses():
    """The logged-in Auctioneer's auction houses: None = every house, a list (maybe empty) = only those."""
    user = frappe.session.user
    if user == "Administrator":
        return None
    row = frappe.db.get_value(ASSIGNMENT, {"user": user, "enabled": 1}, ["name", "all_houses"], as_dict=True)
    if not row:
        return []
    if row.all_houses:
        return None
    return frappe.get_all(ASSIGNMENT_HOUSE, filters={"parent": row.name, "parenttype": ASSIGNMENT}, pluck="auction_house", limit_page_length=0)


def _scoped(filters):
    """`filters` (for frappe.get_all on COS Auction Bid) limited to the Auctioneer's houses."""
    houses = _houses()
    if houses is not None:
        filters["auction_house"] = ["in", houses or NO_HOUSE]
    return filters


def _scope_sql(values):
    """The SQL condition for the same limit (starts with ' and'); its value is added to `values`."""
    houses = _houses()
    if houses is None:
        return ""
    values["houses"] = tuple(houses) or tuple(NO_HOUSE)
    return " and auction_house in %(houses)s"


def _check_house(bid):
    """Stops an Auctioneer from reading or changing a bid of a house that is not theirs (`bid` is a document)."""
    houses = _houses()
    if houses is not None and bid.auction_house not in houses:
        frappe.throw("This car belongs to an auction house that is not assigned to you.", frappe.PermissionError)


def auctioneers_for(house):
    """The enabled Auctioneers who work `house`, plus the ones assigned to all houses (who are told about every bid)."""
    from cars_on_ship.cos_notify import users_with_role

    wanted = set(frappe.get_all(ASSIGNMENT, filters={"enabled": 1, "all_houses": 1}, pluck="user", limit_page_length=0))
    house = (house or "").strip()
    if house:
        wanted |= set(
            frappe.db.sql_list(
                f"""select a.user from `tab{ASSIGNMENT}` a
                    join `tab{ASSIGNMENT_HOUSE}` h on h.parent = a.name and h.parenttype = %s
                    where a.enabled = 1 and h.auction_house = %s""",
                (ASSIGNMENT, house),
            )
        )
    return [u for u in users_with_role(ROLE) if u in wanted]


def _day(value):
    """A 'YYYY-MM-DD' string from the browser, as a date."""
    try:
        return frappe.utils.getdate(value)
    except Exception:
        frappe.throw("Please choose a valid date.")


def _short_name(user):
    """'Ahmed Khan' -> 'Ahmed K.'"""
    full = (frappe.db.get_value("User", user, "full_name") or "").strip()
    if not full:
        return (user or "").split("@")[0].title()
    parts = full.split()
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0].upper()}."


def _tell(user, kind, title, message, link, bid, category="Miscellaneous"):
    """Tell the bidder. A notification that cannot be created never stops the Auctioneer's work."""
    try:
        notify(
            user,
            kind,
            title,
            message,
            link=link,
            category=category,
            actor=frappe.session.user,
            reference_doctype=BID_DOCTYPE,
            reference_name=bid,
        )
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Auctioneer notification")


def _title(bid):
    return " ".join(p for p in (str(bid.get("year") or ""), (bid.get("make") or "").title(), (bid.get("model") or "").title()) if p)


def _auction_day(bid):
    d = bid.get("auction_date")
    return get_datetime(d).strftime("%b %d, %Y") if d else ""


def _lots(rows):
    """Group bids by lot. Each lot: its bids with the highest first (the earlier bid wins a tie)."""
    lots = {}
    for r in sorted(rows, key=lambda r: (-cint(r.bid_amount), str(r.creation))):
        lots.setdefault(r.lot_id, []).append(r)
    return list(lots.values())


def _lot_row(bids, no):
    top = bids[0]
    status = KEY.get(top.status, "awaiting")
    return {
        "no": no,
        "lot_id": top.lot_id,
        "bid": top.name,  # the top bid (the one that wins)
        "id": f"COS-{top.lot_number}" if top.lot_number else top.lot_id,
        "year": cint(top.year),
        "title": _title(top),
        "chassis": top.chassis_no or "",
        "house": top.auction_house or "",
        "amount": cint(top.final_price) if status == "won" and cint(top.final_price) else cint(top.bid_amount),
        "bids": len(bids),
        "bidder": _short_name(top.user),
        "auction_date": _auction_day(top),
        "photo": top.photo or "",
        "status": status,
        "stage": cint(top.shipping_stage),
    }


def _bids_on(day_start, day_end, statuses=LIVE_STATUSES):
    return bid_details.fill(
        frappe.get_all(
            BID_DOCTYPE,
            filters=_scoped({"status": ["in", list(statuses)], "auction_date": ["between", [day_start, day_end]]}),
            fields=BID_FIELDS,
            limit_page_length=0,
        )
    )


def _lots_on(day):
    return _lots(_bids_on(f"{day} 00:00:00", f"{day} 23:59:59"))


def _count(lots, key):
    return sum(1 for b in lots if KEY.get(b[0].status) == key)


def _pct(part, whole):
    return round(part * 100.0 / whole, 1) if whole else 0


def _match(row, search):
    q = (search or "").strip().lower()
    return not q or any(q in str(row[k]).lower() for k in ("title", "id", "chassis", "bidder", "house"))


# ── dashboard ────────────────────────────────────────────────────────────
@frappe.whitelist()
def get_dashboard():
    """The six count cards: this month against last month."""
    _require()
    today = frappe.utils.getdate(nowdate())
    this_start, this_end = get_first_day(today), get_last_day(today)
    last_start, last_end = get_first_day(add_months(today, -1)), get_last_day(add_months(today, -1))

    now_lots = _lots(_bids_on(f"{this_start} 00:00:00", f"{this_end} 23:59:59"))
    last_lots = _lots(_bids_on(f"{last_start} 00:00:00", f"{last_end} 23:59:59"))

    # results are overdue once the auction has happened and nobody has recorded one yet
    now = now_datetime()
    # a lot whose result was recorded is not waiting, even if some of its bids stay Underbid (the outbid ones in a negotiation)
    decided = set(frappe.get_all(BID_DOCTYPE, filters=_scoped({"status": ["in", list(RESULT_STATUSES)]}), pluck="lot_id"))
    waiting = _lots([b for b in frappe.get_all(BID_DOCTYPE, filters=_scoped({"status": ["in", list(AWAITING_STATUSES)]}), fields=BID_FIELDS, limit_page_length=0) if b.lot_id not in decided])
    delays = [
        (now - get_datetime(b[0].auction_date)).total_seconds() / 3600
        for b in waiting
        if b[0].auction_date and get_datetime(b[0].auction_date) < now
    ]

    total = len(now_lots)
    won = _count(now_lots, "won")
    lost = _count(now_lots, "lost")
    unsold = _count(now_lots, "unsold")
    negotiation = _count(now_lots, "negotiation")
    houses = _houses()
    return {
        "scope": {"all": houses is None, "houses": houses or []},  # which auction houses this Auctioneer works
        "total": {"value": total, "change": total - len(last_lots)},
        "won": {"value": won, "rate": _pct(won, total)},
        "awaiting": {
            "value": len(waiting),
            "delay_hours": round(sum(delays) / len(delays)) if delays else 0,
        },
        "unsold": {"value": unsold, "last_month": _count(last_lots, "unsold")},
        "lost": {"value": lost, "percent": _pct(lost, total)},
        "negotiation": {"value": negotiation, "change": negotiation - _count(last_lots, "negotiation")},
    }


@frappe.whitelist()
def get_days(year=None, month=None):
    """Auction days that have bids, with how many lots each: one month (for the calendar) or the latest 60 days."""
    _require()
    conditions, values = "status in %(statuses)s and auction_date is not null", {"statuses": LIVE_STATUSES}
    conditions += _scope_sql(values)
    if year and month:
        start = f"{cint(year):04d}-{cint(month):02d}-01"
        conditions += " and auction_date >= %(start)s and auction_date < %(end)s"
        values["start"] = start
        values["end"] = str(get_first_day(add_months(start, 1)))
    rows = frappe.db.sql(
        f"""select date(auction_date) as d, count(distinct lot_id) as lots
            from `tab{BID_DOCTYPE}` where {conditions}
            group by date(auction_date) order by d desc limit 60""",
        values,
        as_dict=True,
    )
    return [{"date": str(r.d), "count": cint(r.lots)} for r in rows]


@frappe.whitelist()
def get_day_times(date):
    """The start times ("HH:MM") of the lots that have bids on one auction day, earliest first, with how many lots each."""
    _require()
    day = _day(date)
    counts = {}
    for lot in _lots_on(day):
        if lot[0].auction_date:
            t = get_datetime(lot[0].auction_date).strftime("%H:%M")
            counts[t] = counts.get(t, 0) + 1
    return [{"time": t, "count": counts[t]} for t in sorted(counts)]


@frappe.whitelist()
def search_cars(search=""):
    """The header search box: the lots that have bids, found by car name, lot number (COS-60001 or 60001), chassis,
    bidder or auction house. Newest auction first, at most 8. Each row has `date` (YYYY-MM-DD) so the page can open
    that auction day."""
    _require()
    q = (search or "").strip()[:60]
    if len(q) < 2:
        return []
    like = f"%{q}%"
    values = {"statuses": LIVE_STATUSES, "like": like}
    scope = _scope_sql(values)
    names = frappe.db.sql_list(
        f"""select name from `tab{BID_DOCTYPE}`
            where status in %(statuses)s{scope}
              and (lot_id like %(like)s or lot_number like %(like)s or chassis_no like %(like)s
                   or make like %(like)s or model like %(like)s or auction_house like %(like)s
                   or concat_ws(' ', year, make, model) like %(like)s or user like %(like)s)
            order by auction_date desc limit 200""",
        values,
    )
    if not names:
        return []
    rows = frappe.get_all(BID_DOCTYPE, filters={"name": ["in", names]}, fields=BID_FIELDS, limit_page_length=0)
    lots = sorted(_lots(rows), key=lambda b: str(b[0].auction_date or ""), reverse=True)[:8]
    bid_details.fill([b for lot in lots for b in lot])  # fills the rows in place; old bids get their photo for these few only
    out = []
    for lot in lots:
        row = _lot_row(lot, len(out) + 1)
        row["date"] = str(get_datetime(lot[0].auction_date).date()) if lot[0].auction_date else ""
        out.append(row)
    return out


# ── All Auctions ─────────────────────────────────────────────────────────
@frappe.whitelist()
def get_day_results(date, status="all", page=1, page_size=5, time=""):
    """The lots of one auction day (or only those starting at or after a time of it, "HH:MM"): the four counts, the tab
    counts and one page of lots."""
    _require()
    day = _day(date)
    lots = _lots_on(day)
    time = (time or "").strip()
    if time:
        lots = [b for b in lots if b[0].auction_date and get_datetime(b[0].auction_date).strftime("%H:%M") >= time[:5]]
    total = len(lots)

    values = {"statuses": LIVE_STATUSES, "start": f"{day} 00:00:00"}
    scope = _scope_sql(values)
    previous = frappe.db.sql(
        f"""select date(auction_date) from `tab{BID_DOCTYPE}`
            where status in %(statuses)s and auction_date < %(start)s{scope}
            order by auction_date desc limit 1""",
        values,
    )
    previous_total = len(_lots_on(previous[0][0])) if previous else 0

    won, lost, unsold = _count(lots, "won"), _count(lots, "lost"), _count(lots, "unsold")
    tabs = {"all": total}
    for key in ("won", "lost", "awaiting", "negotiation", "unsold"):
        tabs[key] = _count(lots, key)

    rows = [_lot_row(b, i + 1) for i, b in enumerate(sorted(lots, key=lambda b: str(b[0].auction_date)))]
    if status in tabs and status != "all":
        rows = [r for r in rows if r["status"] == status]

    page_size = min(max(cint(page_size), 1), 1000)
    page = max(cint(page), 1)
    start = (page - 1) * page_size
    return {
        "date": str(day),
        "stats": {
            "total": total,
            "change": total - previous_total,
            "won": won,
            "success_rate": _pct(won, total),
            "lost": lost,
            "lost_percent": _pct(lost, total),
            "unsold": unsold,
            "unsold_percent": _pct(unsold, total),
        },
        "tabs": tabs,
        "total_results": len(rows),
        "page": page,
        "pages": max(1, -(-len(rows) // page_size)),
        "rows": rows[start : start + page_size],
    }


@frappe.whitelist()
def get_lot_bids(lot_id):
    """The bids our Auction Users placed on one car (highest first) and where the car stands - for the car's detail page."""
    _require()
    lot_id = (lot_id or "").strip()
    rows = bid_details.fill(
        frappe.get_all(
            BID_DOCTYPE,
            filters=_scoped({"lot_id": lot_id, "status": ["in", list(LIVE_STATUSES)]}),
            fields=BID_FIELDS,
            limit_page_length=0,
        )
    )
    if not rows:
        return {"lot": None, "bids": []}
    group = _lots(rows)[0]
    return {
        "lot": _lot_row(group, 1),
        "bids": [
            {"name": b.name, "bidder": _short_name(b.user), "amount": cint(b.bid_amount), "status": b.status, "placed": str(b.creation)}
            for b in group
        ],
    }


@frappe.whitelist()
def record_result(lot_id, result, price=0, reference="", notes=""):
    """What happened to the lot at the actual auction.

    Won: the highest bidder gets the car at `price` and shipping starts; every other bid on the lot is Lost.
    Negotiation: only the highest bid is in negotiation; every other bid stays Underbid (it was outbid).
    Lost / Unsold: every bid on the lot gets that status.
    """
    _require()
    status = RESULTS.get((result or "").strip().lower())
    if not status:
        frappe.throw("Please choose the auction result.")
    price = cint(price)
    if status in ("Won", "Lost") and price <= 0:
        frappe.throw("Please enter the price.")

    names = frappe.get_all(
        BID_DOCTYPE,
        filters=_scoped({"lot_id": lot_id, "status": ["in", list(LIVE_STATUSES)]}),
        fields=BID_FIELDS,
        limit_page_length=0,
    )
    if not names:
        frappe.throw("That lot could not be found.")
    bids = [frappe.get_doc(BID_DOCTYPE, b.name) for b in _lots(names)[0]]
    top = bids[0]

    if top.status == "Won" and cint(top.shipping_stage) > 2:
        frappe.throw("This car is already being shipped, so its result can no longer be changed.")

    now = now_datetime()
    for bid in bids:
        winner = status == "Won" and bid.name == top.name
        if winner:
            bid.status = "Won"
        elif status == "Won":
            bid.status = "Lost"
        elif status == "Negotiation" and bid.name != top.name:
            bid.status = "Underbid"  # only the highest bid is being negotiated; the others were outbid
        else:
            bid.status = status
        bid.final_price = price  # the price the lot closed at (0 when none was given)
        bid.handled_by = frappe.session.user
        bid.result_recorded_on = now
        bid.auction_reference = (reference or "").strip()[:60]
        bid.result_notes = (notes or "").strip()[:500]
        bid.set("stage_log", [])
        bid.shipping_stage = 0
        if winner:
            # the win itself is stage 1; the car now waits at stage 2 (Payment Pending)
            _log(bid, 1, now)
            bid.shipping_stage = 2
        bid.flags.skip_lose_others = True  # this loop already sets every other bid
        bid.save(ignore_permissions=True)

    car = _title(top)
    for bid in bids:
        if bid.status == "Won":
            outcome = "You won"
        elif bid.status == "Underbid":
            outcome = "Another bid was the highest, so yours was outbid"
        else:
            outcome = f"Result: {bid.status}"
        _tell(bid.user, "auction_result", "Auction result", f"{car} — {outcome}", "/auction/winning-bids" if bid.status == "Won" else "/auction/bids", bid.name)
    return {"status": KEY[status]}


# ── Winning cars and shipping ────────────────────────────────────────────
def _log(bid, stage, when, data=None):
    bid.append(
        "stage_log",
        {
            "stage_no": stage,
            "stage_name": STAGES[stage - 1][0],
            "completed_on": when,
            "completed_by": frappe.session.user,
            "details": json.dumps(data) if data else "",
        },
    )


def _done_stages(names):
    """{bid: set of the stage numbers that are completed}. Stages 1 and 2 are always completed for a won car."""
    done = {n: {1, 2} for n in names}
    if names:
        for s in frappe.db.sql(
            "select parent, stage_no from `tabCOS Auction Shipment Stage` where parenttype = %s and parent in %s",
            (BID_DOCTYPE, tuple(names)),
            as_dict=True,
        ):
            done[s.parent].add(cint(s.stage_no))
    return done


def _highest(doc):
    """The highest stage that is completed (the stage kept on the bid for the lists and counters)."""
    return max([2] + [cint(r.stage_no) for r in doc.stage_log])


def _won_rows(search=""):
    bids = bid_details.fill(frappe.get_all(BID_DOCTYPE, filters=_scoped({"status": "Won"}), fields=BID_FIELDS, order_by="modified desc", limit_page_length=0))
    done = _done_stages([b.name for b in bids])
    counts = {}
    for r in frappe.get_all(BID_DOCTYPE, filters={"status": ["in", ["Won", "Lost"]], "lot_id": ["in", [b.lot_id for b in bids] or [""]]}, fields=["lot_id"], limit_page_length=0):
        counts[r.lot_id] = counts.get(r.lot_id, 0) + 1
    rows = []
    for i, b in enumerate(bids):
        row = _lot_row([b], i + 1)
        row["bids"] = counts.get(b.lot_id, 1)
        row["done"] = sorted(done[b.name])
        row["stage"] = max(done[b.name])
        rows.append(row)
    return [r for r in rows if _match(r, search)], bids, done


@frappe.whitelist()
def get_winning_cars(search=""):
    """Every won car with the stages it has completed, and the four counts."""
    _require()
    rows, bids, done = _won_rows(search)
    all_won = len(bids)
    month_start = f"{get_first_day(nowdate())} 00:00:00"
    recent = sum(1 for b in bids if b.result_recorded_on and str(b.result_recorded_on) >= month_start)
    departed = sum(1 for b in bids if LAST_STAGE in done[b.name])
    payment = sum(1 for b in bids if 3 not in done[b.name])
    in_progress = all_won - departed
    return {
        "stats": {
            "won": all_won,
            "won_this_month": recent,
            "in_progress": in_progress,
            "in_progress_percent": _pct(in_progress, all_won),
            "payment_pending": payment,
            "payment_percent": _pct(payment, all_won),
            "departed": departed,
            "departed_percent": _pct(departed, all_won),
        },
        "stages": _stage_list(),
        "rows": rows,
    }


@frappe.whitelist()
def get_history(search="", status="all", page=1, page_size=20, date=""):
    """Every bid ever placed on the cars (not only the highest one of each car), newest auction first, 20 to a page.
    `status` is a tab: all / won / lost / awaiting / negotiation / unsold. Also returns the count of every tab."""
    _require()
    q = (search or "").strip()[:60]
    values = {"statuses": LIVE_STATUSES}
    where = "status in %(statuses)s" + _scope_sql(values)
    if (date or "").strip():
        day = _day(date)  # one auction day picked in the date dropdown
        where += " and auction_date >= %(day_start)s and auction_date <= %(day_end)s"
        values["day_start"], values["day_end"] = f"{day} 00:00:00", f"{day} 23:59:59"
    if q:
        where += """ and (lot_id like %(like)s or lot_number like %(like)s or chassis_no like %(like)s
                   or make like %(like)s or model like %(like)s or auction_house like %(like)s
                   or concat_ws(' ', year, make, model) like %(like)s or user like %(like)s)"""
        values["like"] = f"%{q}%"

    # the tab counts (for the current search)
    tabs = {"all": 0, "won": 0, "lost": 0, "awaiting": 0, "negotiation": 0, "unsold": 0}
    for s, n in frappe.db.sql(f"select status, count(*) from `tab{BID_DOCTYPE}` where {where} group by status", values):
        tabs[KEY.get(s, "awaiting")] += cint(n)
        tabs["all"] += cint(n)

    shown = [s for s in LIVE_STATUSES if status == "all" or KEY.get(s) == status] if status in tabs else list(LIVE_STATUSES)
    values["statuses"] = shown or list(LIVE_STATUSES)
    page_size = min(max(cint(page_size), 1), 100)
    page = max(cint(page), 1)
    start = (page - 1) * page_size
    names = frappe.db.sql_list(
        f"""select name from `tab{BID_DOCTYPE}` where {where}
            order by auction_date desc, bid_amount desc, creation desc limit {start}, {page_size}""",
        values,
    )
    total = tabs["all"] if status == "all" or status not in tabs else tabs[status]

    rows = []
    if names:
        bids = bid_details.fill(frappe.get_all(BID_DOCTYPE, filters={"name": ["in", names]}, fields=BID_FIELDS, limit_page_length=0))
        by_name = {b.name: b for b in bids}
        on_lot = {}
        for r in frappe.get_all(BID_DOCTYPE, filters={"status": ["in", list(LIVE_STATUSES)], "lot_id": ["in", list({b.lot_id for b in bids})]}, fields=["lot_id"], limit_page_length=0):
            on_lot[r.lot_id] = on_lot.get(r.lot_id, 0) + 1
        done = _done_stages([b.name for b in bids if b.status == "Won"])
        for i, n in enumerate(names):
            b = by_name.get(n)
            if not b:
                continue
            row = _lot_row([b], start + i + 1)
            row["bids"] = on_lot.get(b.lot_id, 1)
            row["bid_status"] = b.status
            row["done"] = sorted(done[b.name]) if b.status == "Won" else []
            rows.append(row)
    return {
        "stages": _stage_list(),
        "tabs": tabs,
        "total_results": total,
        "page": page,
        "pages": max(1, -(-total // page_size)),
        "rows": rows,
    }


@frappe.whitelist()
def get_shipped_cars(search=""):
    """The won cars whose last stage (Shipped / Departed) is completed."""
    _require()
    rows, _, _ = _won_rows(search)
    return {"stages": _stage_list(), "rows": [r for r in rows if LAST_STAGE in r["done"]]}


@frappe.whitelist()
def get_stage_details(bid):
    """What was saved on each completed stage of one car: {stage number: {on, by, data}}."""
    _require()
    doc = frappe.get_doc(BID_DOCTYPE, bid)
    _check_house(doc)
    if doc.status != "Won":
        frappe.throw("Only won cars have shipping stages.")
    out = {1: {"on": str(doc.result_recorded_on or "")[:16], "by": doc.handled_by or "", "data": {}}}
    out[2] = {"on": out[1]["on"], "by": out[1]["by"], "data": {}}
    for r in doc.stage_log:
        try:
            data = json.loads(r.details) if r.details else {}
        except ValueError:
            data = {}
        out[cint(r.stage_no)] = {"on": str(r.completed_on or "")[:16], "by": r.completed_by or "", "data": data}
    return out


def _clean(field, value):
    """One saved value, checked against its field. Returns '' / [] when it was left empty."""
    if field["type"] == "attach":
        files = value if isinstance(value, list) else ([value] if value else [])
        files = [str(f).strip() for f in files if str(f or "").strip()]
        if len(files) > field["limit"]:
            frappe.throw(f"{field['label']}: you can attach up to {field['limit']} file{'s' if field['limit'] > 1 else ''}.")
        for f in files:
            if not (f.startswith("/files/") or f.startswith("/private/files/")) or ".." in f:
                frappe.throw(f"{field['label']}: that file could not be used. Please attach it again.")
        return files
    value = str(value if value is not None else "").strip()
    if not value:
        return ""
    if field["type"] == "date":
        return str(_day(value))
    if field["type"] == "select":
        if value not in field["options"]:
            frappe.throw(f"{field['label']}: please choose one of the options.")
        return value
    limit = 1000 if field["type"] == "longtext" else 200
    if len(value) > limit:
        frappe.throw(f"{field['label']} is too long (most {limit} characters).")
    return value


@frappe.whitelist()
def save_stage(bid, stage, data=None):
    """Save one stage, whenever the Auctioneer wants: no other stage has to be done first.

    The stage is completed once it is saved; saving it again only changes what was entered. The bidder is told the first time.
    Stages 1 and 3 cannot be saved here.
    """
    _require()
    doc = frappe.get_doc(BID_DOCTYPE, bid)
    _check_house(doc)
    stage = cint(stage)
    if doc.status != "Won":
        frappe.throw("Only won cars have shipping stages.")
    if stage < 1 or stage > LAST_STAGE or stage in NO_FORM:
        frappe.throw("This stage cannot be filled in here.")
    if isinstance(data, str):
        try:
            data = json.loads(data) if data.strip() else {}
        except ValueError:
            frappe.throw("The details could not be read. Please try again.")
    data = data if isinstance(data, dict) else {}

    saved = {}
    for field in FORMS.get(stage, []):
        value = _clean(field, data.get(field["key"]))
        if field["required"] and not value:
            frappe.throw(f"Please fill in {field['label']}.")
        if value:
            saved[field["key"]] = value

    now = now_datetime()
    row = next((r for r in doc.stage_log if cint(r.stage_no) == stage), None)
    first = row is None
    if first:
        _log(doc, stage, now, saved)
    else:
        row.details = json.dumps(saved) if saved else ""
    doc.shipping_stage = _highest(doc)
    doc.save(ignore_permissions=True)

    if first and stage != 2:
        _tell(
            doc.user,
            "shipment_stage",
            "Shipment update",
            f"{_title(doc)} — {STAGES[stage - 1][0]}",
            "/auction/winning-bids",
            doc.name,
            category="Shipment Updates",
        )
    return {"stage": stage, "highest": cint(doc.shipping_stage)}


@frappe.whitelist()
def undo_stage(bid, stage):
    """Take one stage back (any stage that has a form or is only ticked), without touching the others.

    Stages 1 to 3 cannot be undone: the first two happen with the win and the third is filled in by the system.
    """
    _require()
    doc = frappe.get_doc(BID_DOCTYPE, bid)
    _check_house(doc)
    stage = cint(stage)
    if doc.status != "Won":
        frappe.throw("Only won cars have shipping stages.")
    if stage <= 3 or stage > LAST_STAGE:
        frappe.throw("This stage cannot be undone.")
    if not any(cint(r.stage_no) == stage for r in doc.stage_log):
        frappe.throw("This stage is not completed.")

    doc.set("stage_log", [r for r in doc.stage_log if cint(r.stage_no) != stage])
    doc.shipping_stage = _highest(doc)
    doc.save(ignore_permissions=True)

    _tell(
        doc.user,
        "shipment_stage",
        "Shipment update",
        f"{_title(doc)} — {STAGES[stage - 1][0]} was taken back",
        "/auction/winning-bids",
        doc.name,
        category="Shipment Updates",
    )
    return {"stage": stage, "highest": cint(doc.shipping_stage)}


PAYMENT_STAGE = 3  # Payment Confirmed


def sync_payment_stage(bid):
    """Stage 3 (Payment Confirmed) follows the bid's sales invoices by itself: it is completed when the bid has submitted
    invoices (Main and Extra Charges) and every one of them is paid in full, and taken back if that stops being so
    (payment cancelled, invoice cancelled, an Extra Charges invoice issued later). Safe to call
    any number of times; it never raises, so a payment is never stopped by it."""
    try:
        if not bid or frappe.db.get_value(BID_DOCTYPE, bid, "status") != "Won":
            return
        invoices = frappe.get_all("Sales Invoice", filters={"custom_cos_auction_bid": bid, "docstatus": 1}, fields=["name", "outstanding_amount"], limit_page_length=0)
        paid = bool(invoices) and all(flt(i.outstanding_amount) <= 0.005 for i in invoices)
        doc = frappe.get_doc(BID_DOCTYPE, bid)
        has = any(cint(r.stage_no) == PAYMENT_STAGE for r in doc.stage_log)
        if paid and not has:
            _log(doc, PAYMENT_STAGE, now_datetime(), {"sales_invoices": ", ".join(i.name for i in invoices)})
            doc.shipping_stage = _highest(doc)
            doc.save(ignore_permissions=True)
            _tell(doc.user, "shipment_stage", "Shipment update", f"{_title(doc)} — {STAGES[PAYMENT_STAGE - 1][0]}", "/auction/winning-bids", doc.name, category="Shipment Updates")
        elif not paid and has:
            doc.set("stage_log", [r for r in doc.stage_log if cint(r.stage_no) != PAYMENT_STAGE])
            doc.shipping_stage = _highest(doc)
            doc.save(ignore_permissions=True)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Payment Confirmed stage")


def sync_all_payment_stages():
    """Checks every won car once: the hourly safety net (e.g. Payment Reconciliation fires no event) and the catch-up after migrate."""
    for name in frappe.get_all(BID_DOCTYPE, filters={"status": "Won"}, pluck="name", limit_page_length=0):
        sync_payment_stage(name)


def invoice_changed(doc, method=None):
    """Sales Invoice / Payment Entry / Journal Entry events: re-check the stage of every bid they touch, right away."""
    bids = set()
    invoices = []
    if doc.doctype == "Sales Invoice":
        bids.add(doc.get("custom_cos_auction_bid"))
        if doc.get("return_against"):  # a credit note changes what the original invoice owes
            invoices.append(doc.return_against)
    elif doc.doctype == "Journal Entry":
        invoices += [r.reference_name for r in doc.get("accounts") or [] if r.reference_type == "Sales Invoice"]
    else:
        invoices += [r.reference_name for r in doc.get("references") or [] if r.reference_doctype == "Sales Invoice"]
    for inv in invoices:
        bids.add(frappe.db.get_value("Sales Invoice", inv, "custom_cos_auction_bid"))
    for b in bids:
        sync_payment_stage(b)


def after_migrate():
    """Old cars moved through the stages in order, so the stage kept on the bid was 'the next one to do'. It now means the
    highest completed stage. Safe to run again."""
    try:
        for r in frappe.get_all(BID_DOCTYPE, filters={"status": "Won"}, fields=["name", "shipping_stage"], limit_page_length=0):
            logged = frappe.get_all("COS Auction Shipment Stage", filters={"parent": r.name, "parenttype": BID_DOCTYPE}, pluck="stage_no")
            highest = max([2] + [cint(n) for n in logged])
            if cint(r.shipping_stage) != highest:
                frappe.db.set_value(BID_DOCTYPE, r.name, "shipping_stage", highest, update_modified=False)
        frappe.db.commit()
        sync_all_payment_stages()  # cars whose invoices were already all paid get Payment Confirmed
        frappe.db.commit()
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Shipment stages")


# ── Auction houses ───────────────────────────────────────────────────────
def fill_auction_houses():
    """after_migrate: adds every auction house the Japanese auction API lists to COS Auction House (the list the
    assignments are picked from). Houses already there, or added by hand, are left alone. If the API cannot be reached
    nothing is added: add the houses by hand in Desk. Safe to run again."""
    try:
        from cars_on_ship import japan_auction

        added = 0
        for name in japan_auction.get_auction_houses():
            name = japan_auction._text(name)
            if name and not frappe.db.exists("COS Auction House", name):
                frappe.get_doc({"doctype": "COS Auction House", "house_name": name, "enabled": 1}).insert(ignore_permissions=True)
                added += 1
        frappe.db.commit()
        if added:
            print(f"Cars on Ship: {added} auction house(s) added to COS Auction House.")
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Auction houses list")


# ── My Profile ───────────────────────────────────────────────────────────
PROFILE_DOCTYPE = "Auctioneer Profile"

# Everything on the profile page can be changed by the Auctioneer, with the longest value kept for each.
PROFILE_EDITABLE = {
    "full_name": 80, "employee_code": 50, "designation": 100, "email": 254,
    "country": 60, "mobile_number": 30, "office_tel": 30, "office_fax": 30, "port": 60,
}
PROFILE_FIELDS = ("full_name", "image", "employee_code", "designation", "joining_date", "email", "country", "mobile_number", "office_tel", "office_fax", "port")


def _profile():
    """The logged-in Auctioneer's profile; it is created the first time it is needed."""
    user = frappe.session.user
    name = frappe.db.get_value(PROFILE_DOCTYPE, {"user": user})
    if name:
        return frappe.get_doc(PROFILE_DOCTYPE, name)
    account = frappe.db.get_value("User", user, ["full_name", "creation"], as_dict=True) or {}
    doc = frappe.get_doc(
        {
            "doctype": PROFILE_DOCTYPE,
            "user": user,
            "full_name": account.get("full_name") or "",
            "email": frappe.db.get_value("User", user, "email") or "",
            "joining_date": frappe.utils.getdate(account.get("creation")) if account.get("creation") else None,
        }
    )
    doc.insert(ignore_permissions=True)
    frappe.db.commit()  # this is read with a GET request, which does not save on its own
    return doc


def _last_logins(limit):
    return frappe.get_all(
        "Activity Log",
        filters={"user": frappe.session.user, "operation": "Login", "status": "Success"},
        fields=["ip_address", "creation"],
        order_by="creation desc",
        limit_page_length=limit,
    )


def _profile_data(doc):
    values = {k: (str(doc.get(k)) if k == "joining_date" and doc.get(k) else (doc.get(k) or "")) for k in PROFILE_FIELDS}

    # a profile made before the email was kept on it falls back to the account's email
    if not values["email"]:
        values["email"] = frappe.db.get_value("User", doc.user, "email") or ""
    filled = sum(1 for k in PROFILE_FIELDS if values[k])
    changed = None
    if frappe.get_meta("User").has_field("last_password_reset_date"):
        changed = frappe.db.get_value("User", doc.user, "last_password_reset_date")
    last = _last_logins(1)
    return {
        **values,
        "completion": round(filled * 100 / len(PROFILE_FIELDS)),
        "security": {
            "password_changed_on": str(changed) if changed else "",
            "last_login": {"ip": last[0].ip_address or "", "at": str(last[0].creation)} if last else None,
        },
    }


@frappe.whitelist()
def get_profile():
    _require()
    return _profile_data(_profile())


@frappe.whitelist()
def update_profile(
    full_name=None, employee_code=None, designation=None, email=None, joining_date=None,
    country=None, mobile_number=None, office_tel=None, office_fax=None, port=None, image=None,
):
    """Save what the Auctioneer changed. Anything left out stays as it is."""
    _require()
    doc = _profile()
    given = {
        "full_name": full_name, "employee_code": employee_code, "designation": designation, "email": email,
        "country": country, "mobile_number": mobile_number, "office_tel": office_tel, "office_fax": office_fax, "port": port,
    }
    for field, value in given.items():
        if value is None:
            continue
        value = str(value).strip()
        if field == "full_name" and not value:
            frappe.throw("Please enter your name.")
        if field == "email" and value and not frappe.utils.validate_email_address(value):
            frappe.throw("Enter a valid email address.")
        if len(value) > PROFILE_EDITABLE[field]:
            frappe.throw(f"That is too long (most {PROFILE_EDITABLE[field]} characters).")
        doc.set(field, value)
    if joining_date is not None:
        joining_date = str(joining_date).strip()
        doc.joining_date = _day(joining_date) if joining_date else None
    if image is not None:
        image = str(image).strip()
        if not image.startswith("/files/") or ".." in image:
            frappe.throw("That picture could not be used. Please upload it again.")
        doc.image = image
    doc.save(ignore_permissions=True)
    return _profile_data(doc)


@frappe.whitelist()
def get_login_history():
    """The last 20 times this account signed in."""
    _require()
    return [{"ip": r.ip_address or "", "at": str(r.creation)} for r in _last_logins(20)]
