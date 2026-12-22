"""Data of the ERP Admin Dashboard page (Desk > ERP Admin Dashboard).

One call, `get_dashboard`, returns every card. The three filters of the page work like this:
  * From / To date: cards about bids use the day the result was recorded (else the day the bid was placed), cards about
    ads, users and payments use their own creation / posting date. Account Receivable / Payable are balances, so only
    the To date applies to them (balance as of that day).
  * Search (car, lot id, chassis no, bidder): narrows the cards that are made of bids or ads. Cards that count people,
    payments or money are not about a car and ignore it.
Won Cars also shows how it compares with the previous period of the same length (today against yesterday when no dates
are picked).
"""

import frappe
from frappe.utils import add_days, date_diff, flt, getdate, nowdate

from cars_on_ship import invoicing

STAFF = ["System Manager", "Accounts Manager", "Accounts User"]
BID = "tabCOS Auction Bid"
# colours of the card titles (the design): cyan, red, green, orange, or plain
CYAN, RED, GREEN, ORANGE, PLAIN = "#1fb8d3", "#f23b4f", "#2fb34a", "#f0652e", "#212123"


def _day(value):
    return getdate(value) if value else None


class _Filters:
    def __init__(self, search, frm, to):
        self.q = (search or "").strip()
        self.frm = _day(frm)
        self.to = _day(to)

    # -- bids ---------------------------------------------------------
    def bid_where(self, extra="", won_date=True, frm=None, to=None):
        """WHERE of a COS Auction Bid query (alias b) and its values."""
        values = {}
        parts = ["b.status != 'Cancelled'"]
        if extra:
            parts.append(extra)
        date = "coalesce(b.result_recorded_on, b.creation)" if won_date else "b.creation"
        frm, to = frm or self.frm, to or self.to
        if frm:
            parts.append(f"date({date}) >= %(frm)s")
            values["frm"] = frm
        if to:
            parts.append(f"date({date}) <= %(to)s")
            values["to"] = to
        if self.q:
            parts.append(
                """(concat_ws(' ', b.make, b.model, b.year) like %(q)s or b.lot_number like %(q)s or b.lot_id like %(q)s
                or b.chassis_no like %(q)s or b.user like %(q)s
                or b.user in (select name from `tabUser` where full_name like %(q)s))"""
            )
            values["q"] = f"%{self.q}%"
        return " and ".join(parts), values

    # -- ads ----------------------------------------------------------
    def ad_where(self, extra=""):
        values = {}
        parts = ["a.docstatus < 2"]
        if extra:
            parts.append(extra)
        if self.frm:
            parts.append("date(a.creation) >= %(frm)s")
            values["frm"] = self.frm
        if self.to:
            parts.append("date(a.creation) <= %(to)s")
            values["to"] = self.to
        if self.q:
            parts.append(
                """(concat_ws(' ', a.make, a.model, a.year) like %(q)s or a.lot_number like %(q)s
                or a.chassis_number like %(q)s or a.vin like %(q)s or a.user like %(q)s
                or a.user in (select name from `tabUser` where full_name like %(q)s))"""
            )
            values["q"] = f"%{self.q}%"
        return " and ".join(parts), values

    # -- anything with one date column and no search --------------------
    def date_where(self, column, extra=""):
        values = {}
        parts = [extra] if extra else ["1=1"]
        if self.frm:
            parts.append(f"date({column}) >= %(frm)s")
            values["frm"] = self.frm
        if self.to:
            parts.append(f"date({column}) <= %(to)s")
            values["to"] = self.to
        return " and ".join(parts), values


def _scalar(sql, values=None):
    row = frappe.db.sql(sql, values or {})
    return row[0][0] if row and row[0][0] is not None else 0


def _invoice_exists(main, state):
    """An EXISTS on the Sales Invoices of a bid (alias b). main: True = the Main invoice, False = Extra Charges.
    state: 'open' (still owes), 'partly' (some paid, some owed), 'paid' (nothing owed)."""
    kind = f"coalesce(si.{invoicing.TYPE_FIELD}, 'Main') {'!=' if main else '='} 'Extra Charges'"
    cond = {
        "open": "si.outstanding_amount > 0.005",
        "partly": "si.outstanding_amount > 0.005 and si.outstanding_amount < si.grand_total - 0.005",
        "paid": "si.outstanding_amount <= 0.005",
    }[state]
    return f"""exists (select 1 from `tabSales Invoice` si where si.{invoicing.FIELD} = b.name and si.docstatus = 1
        and {kind} and {cond})"""


def _no_invoice(main):
    kind = f"coalesce(si.{invoicing.TYPE_FIELD}, 'Main') {'!=' if main else '='} 'Extra Charges'"
    return f"""not exists (select 1 from `tabSales Invoice` si where si.{invoicing.FIELD} = b.name and si.docstatus < 2
        and {kind})"""


def _bids(f, extra="", won_date=True, distinct=None, frm=None, to=None):
    where, values = f.bid_where(extra, won_date, frm, to)
    what = f"count(distinct b.{distinct})" if distinct else "count(*)"
    return _scalar(f"select {what} from `{BID}` b where {where}", values)


def _ads(f, extra=""):
    where, values = f.ad_where(extra)
    return _scalar(f"select count(*) from `tabAd` a where {where}", values)


def _users_with_role(role, f):
    where, values = f.date_where("u.creation", "u.enabled = 1 and u.name not in ('Administrator', 'Guest')")
    return _scalar(
        f"""select count(distinct u.name) from `tabUser` u join `tabHas Role` hr on hr.parent = u.name
        and hr.parenttype = 'User' where hr.role = %(role)s and {where}""",
        {**values, "role": role},
    )


def _count_doctype(doctype, f, column="creation", extra=""):
    where, values = f.date_where(column, extra)
    return _scalar(f"select count(*) from `tab{doctype}` where {where}", values)


def _trend(f):
    """Won cars of the picked period against the previous period of the same length."""
    if f.frm and f.to:
        days = date_diff(f.to, f.frm) + 1
        prev_to, prev_frm = add_days(f.frm, -1), add_days(f.frm, -days)
        now = _bids(f, "b.status = 'Won'")
        before = _bids(f, "b.status = 'Won'", frm=prev_frm, to=prev_to)
        label = "vs previous period"
    else:
        today = getdate(nowdate())
        now = _bids(f, "b.status = 'Won'", frm=today, to=today)
        yesterday = add_days(today, -1)
        before = _bids(f, "b.status = 'Won'", frm=yesterday, to=yesterday)
        label = "vs previous date"
    diff = now - before
    return f"{'+' if diff >= 0 else '-'}{abs(diff)} {label}"


def _balance(doctype, f):
    """What is still to be received (Sales Invoice) or paid (Purchase Invoice), in the company currency."""
    values = {}
    cond = "docstatus = 1 and outstanding_amount > 0.005"
    if f.to:
        cond += " and posting_date <= %(to)s"
        values["to"] = f.to
    return flt(_scalar(f"select sum(outstanding_amount * coalesce(nullif(conversion_rate, 0), 1)) from `tab{doctype}` where {cond}", values))


@frappe.whitelist()
def get_dashboard(search=None, from_date=None, to_date=None):
    frappe.only_for(STAFF)
    f = _Filters(search, from_date, to_date)
    won = "b.status = 'Won'"
    won_paid = f"{won} and b.shipping_stage >= 3"
    won_unpaid = f"{won} and b.shipping_stage < 3"
    sheet_where, sheet_values = f.date_where("creation")
    from cars_on_ship import deposits

    currency = deposits.company_currency() or ""
    na = None  # nothing records this yet

    def card(title, sub, value, color=PLAIN, money=False):
        return {"title": title, "sub": sub, "value": value, "color": color, "money": money}

    cards = [
        card("Won Cars", _trend(f), _bids(f, won), CYAN),
        card("Pending Payments", "Awaiting payment confirmation", _bids(f, won_unpaid), RED),
        card("Completed Payments", "Total successfully received payments", _bids(f, won_paid), GREEN),
        card("Partial Payments", "Payments partially received", _bids(f, f"{won} and ({_invoice_exists(True, 'partly')} or {_invoice_exists(False, 'partly')})"), ORANGE),
        card("Pending First Invoice by Client", "Awaiting first invoice payment", _bids(f, f"{won} and {_invoice_exists(True, 'open')}"), ORANGE),
        card("Pending 2nd Invoice by Client", "Awaiting second invoice payment", _bids(f, f"{won} and {_invoice_exists(False, 'open')}"), ORANGE),
        card("Importers Completed Bids", "Importers with completed bids", _bids(f, won, distinct="user"), GREEN),
        card("Completed Bids", "Total successful bids", _bids(f, won), GREEN),
        card("Lost Bids", "Total unsuccessful bids", _bids(f, "b.status in ('Lost', 'Unsold')"), RED),
        card("Cars On Sea", "Currently in transit", _ads(f, "locate('sea', lower(a.vehicle_status)) > 0")),
        card("Landed Cars", "Cars arrived at destination", _ads(f, "locate('land', lower(a.vehicle_status)) > 0")),
        card("Total Registered Importers", "Total registered importers", _count_doctype("Auction User Profile", f)),
        card("All Auction Users", "Total registered auction users", _users_with_role("Auction User", f)),
        card("All Auction Admins", "Total registered auction admins", _users_with_role("Auctioneer", f)),
        card("Number of Showrooms", "Total registered showrooms", _showrooms(f)),
        card("All Customers", "Total registered customers", _count_doctype("Customer", f, extra="disabled = 0")),
        card("Cars Under Auction", "Currently active in auctions", _bids(f, "b.status in ('Pending', 'Underbid', 'Placed in Japan', 'Negotiation')", won_date=False, distinct="lot_id")),
        card("Search by ETA", "Not recorded yet", na),
        card("List of Verified Cars", "Successfully verified cars", _ads(f, "a.verified_auction_sheet = 1"), CYAN),
        card("Deposit List", "Total deposit transactions", _deposits(f)),
        card("List of Unverified Cars", "Awaiting verification", _ads(f, "a.verification_status = 'Pending'"), RED),
        card("Tracked By Importer", "Not recorded yet", na),
        card("Tracked By Visitors", "Not recorded yet", na),
        card("Track By Auction Users", "Not recorded yet", na),
        card("Auction Sheet verification Request", "Total verification requests", _scalar(f"select count(*) from `tabAuction Sheet Verification Request` where {sheet_where}", sheet_values)),
        card("Account Receivable", "Amount yet to be received", _balance("Sales Invoice", f), money=True),
        card("Account Payable", "Outstanding amount to be paid", _balance("Purchase Invoice", f), money=True),
        card("Pending First Invoice to Create", "First invoices awaiting creation", _bids(f, f"{won} and {_no_invoice(True)}"), ORANGE),
        card("Pending 2nd Invoice to Create", "Second invoices awaiting creation", _bids(f, f"{won} and {_invoice_exists(True, 'paid')} and {_no_invoice(False)}"), ORANGE),
    ]
    return {"cards": cards, "currency": currency}


def _showrooms(f):
    """Sellers whose ads are listed under a showroom seller type."""
    where, values = f.ad_where("locate('showroom', lower(a.seller_type)) > 0")
    return _scalar(f"select count(distinct a.user) from `tabAd` a where {where}", values)


def _deposits(f):
    where, values = f.date_where("posting_date", "docstatus < 2 and payment_type = 'Receive' and party_type = 'Customer'")
    return _scalar(f"select count(*) from `tabPayment Entry` where {where}", values)
