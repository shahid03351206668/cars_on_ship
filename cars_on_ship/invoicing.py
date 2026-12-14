"""Sales Invoices made by hand for a won car.

The accounts team makes a Sales Invoice for a Customer and picks the COS Auction Bid it is for in the invoice's
"COS Auction Bid" field. When the invoice is submitted it is added to that bid's "Sales Invoices" table (a bid can
have several invoices); when it is cancelled it is taken out again. Nothing else about the bid changes.
"""

import frappe
from frappe.utils import flt

BID = "COS Auction Bid"
CHILD = "COS Auction Bid Invoice"
PARENTFIELD = "invoices"
FIELD = "custom_cos_auction_bid"  # the field on the Sales Invoice
INVOICE = "Sales Invoice"
MAIN_ITEM = "Vehicle Purchase (Auction)"  # the Item of the Main (vehicle) invoice of a bid
EXTRA_ITEM = "Extra Charges"  # the Item (made by hand) of the second, Extra Charges invoice of a bid
TYPE_FIELD = "custom_cos_invoice_type"  # read-only Select on the Sales Invoice: which of the bid's two invoices this is
MAIN, EXTRA = "Main", "Extra Charges"
YEN = "JPY"  # every invoice of a bid is in yen
CURRENCY_FIELD = "custom_cos_customer_currency"  # read-only Link on the Sales Invoice: the currency of the customer's country


def setup():
    """after_migrate: adds the "COS Auction Bid" field to the Sales Invoice (once)."""
    if not frappe.db.exists("DocType", INVOICE):
        print("Cars on Ship: ERPNext's Sales Invoice doctype was not found, so no COS Auction Bid field was added.")
        return
    from frappe.custom.doctype.custom_field.custom_field import create_custom_field

    meta = frappe.get_meta(INVOICE)
    changed = False
    if not meta.has_field(FIELD):
        create_custom_field(
            INVOICE,
            {
                "fieldname": FIELD,
                "label": "COS Auction Bid",
                "fieldtype": "Link",
                "options": BID,
                "insert_after": "customer",
                "no_copy": 1,
                "search_index": 1,
                "in_standard_filter": 1,
                "description": "The won car this invoice is for. When the invoice is submitted it is added to that bid's Sales Invoices table.",
            },
        )
        changed = True
    if not meta.has_field(TYPE_FIELD):
        create_custom_field(
            INVOICE,
            {
                "fieldname": TYPE_FIELD,
                "label": "COS Invoice Type",
                "fieldtype": "Select",
                "options": f"\n{MAIN}\n{EXTRA}",
                "insert_after": FIELD,
                "read_only": 1,
                "no_copy": 1,
                "in_standard_filter": 1,
                "description": "Set by the system: Main is the vehicle invoice of the bid, Extra Charges is its second invoice.",
            },
        )
        changed = True
    if not meta.has_field(CURRENCY_FIELD):
        create_custom_field(
            INVOICE,
            {
                "fieldname": CURRENCY_FIELD,
                "label": "COS Customer Currency",
                "fieldtype": "Link",
                "options": "Currency",
                "insert_after": TYPE_FIELD,
                "read_only": 1,
                "no_copy": 1,
                "description": "Set by the system: the currency of the customer's country. The print format shows amounts in it as the secondary amount.",
            },
        )
        changed = True
    if changed:
        frappe.clear_cache(doctype=INVOICE)


def set_customer_currency(doc, method=None):
    """Sales Invoice validate: remember the currency of the customer's own country (from their profile), so the print
    format can show every amount a second time in it."""
    if not doc.meta.has_field(CURRENCY_FIELD) or doc.docstatus != 0:
        return
    from cars_on_ship import customers
    from cars_on_ship.deposits import profile_currency

    user = frappe.db.get_value("Customer", doc.customer, customers.LINK_FIELD) if doc.customer else None
    doc.set(CURRENCY_FIELD, (profile_currency(user) if user else None) or None)


def cos_secondary(doc, amount):
    """For print formats: `amount` of the invoice (in its own currency) as text in the customer's currency at the latest
    rate, e.g. "£14,241.00"; empty when that is the invoice's own currency or no rate is known.
    Use it under an amount:  {{ cos_secondary(doc, doc.grand_total) }}"""
    from frappe.utils import fmt_money

    from cars_on_ship.deposits import convert

    target = doc.get(CURRENCY_FIELD)
    if not target or target == doc.currency or not flt(amount):
        return ""
    value = convert(flt(amount), doc.currency, target)
    return fmt_money(value, currency=target) if value else ""


def _invoice_rows(bid_names, customer):
    """{bid: [invoice dict]} for the submitted Sales Invoices in the bids' Sales Invoices tables, oldest first.

    Only invoices made for the user's own Customer are returned, so an invoice attached to the wrong bid is never shown."""
    links = frappe.get_all(
        CHILD, filters={"parent": ["in", bid_names], "parenttype": BID, "parentfield": PARENTFIELD},
        fields=["parent", "sales_invoice", "idx"], order_by="idx asc", limit_page_length=0,
    ) if bid_names else []
    names = [l.sales_invoice for l in links if l.sales_invoice]
    docs = {
        d.name: d
        for d in frappe.get_all(
            INVOICE, filters={"name": ["in", names], "docstatus": 1},
            fields=["name", "customer", "posting_date", "grand_total", "outstanding_amount", "currency", "is_return"]
            + ([TYPE_FIELD] if frappe.get_meta(INVOICE).has_field(TYPE_FIELD) else []),
            limit_page_length=0,
        )
    } if names else {}
    items, paid_by = {}, {}
    if docs:
        for it in frappe.get_all(
            "Sales Invoice Item", filters={"parent": ["in", list(docs)], "parenttype": INVOICE},
            fields=["parent", "item_name", "description", "amount"], order_by="idx asc", limit_page_length=0,
        ):
            items.setdefault(it.parent, []).append(it)
        for p in frappe.db.sql(
            """select r.reference_name as invoice, r.allocated_amount as amount, e.posting_date as date, e.name as entry
               from `tabPayment Entry Reference` r join `tabPayment Entry` e on e.name = r.parent
               where e.docstatus = 1 and r.reference_doctype = %s and r.reference_name in %s order by e.posting_date, e.creation""",
            (INVOICE, tuple(docs)), as_dict=True,
        ):
            paid_by.setdefault(p.invoice, []).append(p)

    out = {}
    for l in links:
        d = docs.get(l.sales_invoice)
        if not d or (customer and d.customer != customer):
            continue
        total, owing = flt(d.grand_total), max(flt(d.outstanding_amount), 0)
        paid = max(total - owing, 0)
        payments = [{"name": p.entry, "date": str(p.date), "amount": flt(p.amount)} for p in paid_by.get(d.name, [])]
        other = paid - sum(p["amount"] for p in payments)  # credits that are not a Payment Entry (journal, credit note ...)
        if other > 0.5:
            payments.append({"name": "", "date": "", "amount": other})
        out.setdefault(l.parent, []).append({
            "name": d.name,
            "extra_charges": d.get(TYPE_FIELD) == EXTRA,  # the bid's Extra Charges invoice; every other one is its main invoice
            "date": str(d.posting_date or ""),
            "currency": d.currency or "",
            "total": total,
            "paid": paid,
            "outstanding": owing,
            "status": "Paid" if owing <= 0.005 else ("Partially Paid" if paid > 0.005 else "Unpaid"),
            "items": [{"description": i.item_name or i.description or "", "amount": flt(i.amount)} for i in items.get(d.name, [])],
            "payments": payments,
        })
    return out


def _split(invoices):
    """(the main invoice or None, the other invoices). The main invoice is the first one that is not marked Extra
    Charges, so an Extra Charges invoice is never shown as the main one, whatever order they were submitted in."""
    main = next((i for i in invoices if not i["extra_charges"]), None)
    return main, [i for i in invoices if i is not main]


def _my_cars():
    """(the user's won cars, newest win first; {bid: [invoices]})."""
    from cars_on_ship import bid_details, customers, japan_auction
    from cars_on_ship.auction_bids import DASHBOARD_FIELDS

    japan_auction._require_access()
    user = frappe.session.user
    fields = DASHBOARD_FIELDS + ["result_recorded_on"]
    mine = {r.name: r for r in frappe.get_all(BID, filters={"user": user, "status": "Won"}, fields=fields, limit_page_length=0)}
    # a car whose status moved on but that already has invoices stays on the pages
    extra = frappe.get_all(CHILD, filters={"parenttype": BID, "parentfield": PARENTFIELD}, pluck="parent", distinct=True, limit_page_length=0)
    if extra:
        for r in frappe.get_all(BID, filters={"user": user, "name": ["in", extra]}, fields=fields, limit_page_length=0):
            mine.setdefault(r.name, r)
    rows = sorted(mine.values(), key=lambda r: str(r.get("result_recorded_on") or r.creation), reverse=True)
    bid_details.fill(rows)
    return rows, _invoice_rows([r.name for r in rows], customers.get_customer(user))


def _shipping(names):
    """{bid: shipping facts} from the stages the Auctioneer filled in (booking 8, port 10, departure 13)."""
    import json

    out = {n: {} for n in names}
    if not names:
        return out
    for s in frappe.db.sql(
        """select parent, stage_no, details from `tabCOS Auction Shipment Stage`
           where parenttype = %s and parent in %s and stage_no in (8, 9, 10, 12, 13)""",
        (BID, tuple(names)), as_dict=True,
    ):
        try:
            d = json.loads(s.details) if s.details else {}
        except ValueError:
            d = {}
        out[s.parent][int(s.stage_no)] = d
    res = {}
    for n, st in out.items():
        dep, book, port = st.get(13, {}), st.get(8, {}), st.get(10, {}) or st.get(9, {})
        res[n] = {
            "departed": 13 in st,
            "vessel": dep.get("vessel") or st.get(12, {}).get("vessel") or book.get("vessel") or "",
            "booking_no": book.get("booking_no") or "",
            "etd": dep.get("departure_date") or "",
            "eta": dep.get("eta") or "",
            "bl_no": dep.get("bl_no") or "",
            "has_bl": bool(dep.get("documents")),
            "location": port.get("port") or "",
        }
    return res


@frappe.whitelist()
def get_general_purchase():
    """The General Purchase page: every won car with its invoices, payments and shipping facts. The page builds the
    Pending Invoice, Purchase History and Arriving Vehicles tables from it."""
    rows, invoices = _my_cars()
    ship = _shipping([r.name for r in rows])
    cars = []
    for r in rows:
        main, others = _split(invoices.get(r.name, []))
        cars.append({
            "name": r.name,
            "lot_number": r.lot_number or "",
            "make": (r.make or "").title(),
            "model": r.model or "",
            "year": r.year or "",
            "chassis": r.chassis_no or "",
            "photo": r.photo or "",
            "auction_date": str(r.auction_date or "")[:10],
            "auction_house": r.auction_house or "",
            "won_on": str(r.get("result_recorded_on") or r.creation or "")[:10],
            "main": main,
            "extra": others,
            **ship.get(r.name, {}),
        })
    return {"cars": cars}


@frappe.whitelist()
def download_bill_of_lading(bid=None):
    """Sends the first shipping document the Auctioneer attached to the user's own departed car."""
    import json

    from cars_on_ship import japan_auction

    japan_auction._require_access()
    if not bid or frappe.db.get_value(BID, bid, "user") != frappe.session.user:
        frappe.throw("This document was not found.", frappe.DoesNotExistError)
    details = frappe.db.get_value("COS Auction Shipment Stage", {"parent": bid, "parenttype": BID, "stage_no": 13}, "details")
    try:
        files = (json.loads(details) if details else {}).get("documents") or []
    except ValueError:
        files = []
    file_name = frappe.db.get_value("File", {"file_url": files[0]}, "name") if files else None
    if not file_name:
        frappe.throw("This document was not found.", frappe.DoesNotExistError)
    doc = frappe.get_doc("File", file_name)
    frappe.local.response.filename = doc.file_name or "bill-of-lading"
    frappe.local.response.filecontent = doc.get_content()
    frappe.local.response.type = "download"


@frappe.whitelist()
def get_payments_invoices():
    """The Payments & Invoice page: every car the user won with its Sales Invoices and what has been paid on them.

    The first invoice of a car is its main (vehicle) invoice; the others are additional charges."""
    from cars_on_ship.auction_bids import _car_title

    rows, invoices = _my_cars()
    cars = []
    for r in rows:
        inv = invoices.get(r.name, [])
        total, paid = sum(i["total"] for i in inv), sum(i["paid"] for i in inv)
        cars.append({
            "name": r.name,
            "lot_number": r.lot_number or "",
            "year": r.year or "",
            "title": _car_title(r),
            "chassis": r.chassis_no or "",
            "photo": r.photo or "",
            "status": "No invoice" if not inv else ("Paid" if total - paid <= 0.005 else ("Partially Paid" if paid > 0.005 else "Unpaid")),
            "date": str(r.get("result_recorded_on") or r.creation or "")[:10],
            "main": _split(inv)[0],
            "extra": _split(inv)[1],
        })
    return {"cars": cars}


@frappe.whitelist()
def download_invoice(name=None):
    """Sends the PDF of one of the user's own submitted invoices."""
    from cars_on_ship import customers, japan_auction

    japan_auction._require_access()
    user = frappe.session.user
    bids = frappe.get_all(BID, filters={"user": user}, pluck="name", limit_page_length=0)
    mine = _invoice_rows(bids, customers.get_customer(user))
    if not name or not any(i["name"] == name for rows in mine.values() for i in rows):
        frappe.throw("This invoice was not found.", frappe.DoesNotExistError)
    frappe.local.response.filename = f"{name}.pdf"
    frappe.local.response.filecontent = _pdf(name)
    frappe.local.response.type = "pdf"


def _pdf(name):
    # the person was checked above; the invoice itself belongs to the company, so it is printed as the system user
    user = frappe.session.user
    frappe.set_user("Administrator")
    try:
        return frappe.get_print(INVOICE, name, as_pdf=True)
    finally:
        frappe.set_user(user)


@frappe.whitelist()
def invoice_defaults(bid):
    """What the Create Invoice dialog starts with: the car's price (the bid, in yen) and the 20% the bid already holds
    (in yen). Invoices of a bid are always in yen."""
    doc = frappe.get_doc(BID, bid)
    return {"rate": flt(doc.bid_amount), "held": flt(doc.held_amount), "currency": YEN}


def _in_yen(inv):
    """Makes the invoice a yen one, billed to the customer's yen account ("Debtors JPY"), where their yen deposits are, so
    the advances and payments in yen apply to it. Call it after set_missing_values (which may put the defaults back)."""
    from cars_on_ship.deposits import _rate_to_company, wallet_account

    rate = _rate_to_company(YEN, _currency())
    if not rate:
        frappe.throw("There is no exchange rate from JPY to " + (_currency() or "the company currency") + "; add one in Currency Exchange.")
    inv.currency = YEN
    inv.conversion_rate = rate
    inv.price_list_currency = YEN
    inv.plc_conversion_rate = rate
    inv.debit_to = wallet_account(YEN)


def _currency():
    from cars_on_ship.deposits import company_currency

    return company_currency() or ""


def _car_description(doc):
    """The car's important details, laid out for an invoice line (the line's description is rich text)."""
    from frappe.utils import escape_html, formatdate

    car = " ".join(p for p in (str(doc.year or ""), (doc.make or "").title(), (doc.model or "").title()) if p) or "Vehicle"
    rows = [
        ("Make", (doc.make or "").title()),
        ("Model", doc.model),
        ("Year", doc.year),
        ("Chassis No", doc.chassis_no),
        ("Lot No", doc.lot_number),
        ("Auction House", doc.auction_house),
        ("Auction Date", formatdate(doc.auction_date) if doc.auction_date else ""),
        ("Bid", doc.name),
    ]
    lines = "".join(f"<div>{escape_html(k)}: <b>{escape_html(str(v))}</b></div>" for k, v in rows if v)
    return f"<div><b>Extra Charges - {escape_html(car)}</b></div>{lines}"


@frappe.whitelist()
def make_extra_charges_invoice(source_name, target_doc=None):
    """Frappe's "Create > Sales Invoice" mapping for the Extra Charges invoice of a won car: an unsaved Sales Invoice is
    opened with the customer, the bid link and one "Extra Charges" line (the car's details in its description) filled in.
    The rate is left for the person to enter. Nothing is saved until they save it themselves."""
    from frappe.model.mapper import get_mapped_doc

    from cars_on_ship import customers
    from cars_on_ship.deposits import _company

    frappe.has_permission(INVOICE, "create", throw=True)
    if not frappe.db.exists("Item", EXTRA_ITEM):
        frappe.throw(f"The Item '{EXTRA_ITEM}' was not found. Create it (or rename your item to exactly that) and try again.")

    existing = frappe.db.get_value(INVOICE, {FIELD: source_name, "docstatus": ["<", 2], TYPE_FIELD: EXTRA}, "name")
    if existing:
        frappe.throw(f"This bid already has the Extra Charges invoice {existing}. Cancel or delete it first to make a new one.")

    def fill(source, target):
        customer = customers.get_customer(source.user)
        if not customer:
            frappe.throw(f"{source.user} has no Customer yet, so there is nobody to invoice.")
        target.customer = customer
        target.company = _company()
        target.set(FIELD, source.name)
        target.set(TYPE_FIELD, EXTRA)
        _in_yen(target)
        target.ignore_pricing_rule = 1
        target.allocate_advances_automatically = 0
        description = _car_description(source)
        target.append("items", {"item_code": EXTRA_ITEM, "qty": 1, "description": description})
        target.run_method("set_missing_values")
        for row in target.items:  # ERPNext may put the Item's own text back; the car's details are what we want here
            row.description = description
        _in_yen(target)
        target.run_method("calculate_taxes_and_totals")

    return get_mapped_doc(BID, source_name, {BID: {"doctype": INVOICE}}, target_doc, fill)


@frappe.whitelist()
def create_invoice(bid, item, rate):
    """Makes the (draft) Sales Invoice of a won car from its COS Auction Bid and puts the 20% the bid holds into the
    invoice's Advances table, taken from the Customer's unused deposits (oldest first).

    The invoice is left as a Draft so the accounts team can check it and submit it; submitting adds it to the bid's
    Sales Invoices table (link_invoice). Only one vehicle invoice is made this way; other charges are invoiced by hand."""
    from cars_on_ship import customers
    from cars_on_ship.deposits import _company

    frappe.has_permission(INVOICE, "create", throw=True)
    doc = frappe.get_doc(BID, bid)
    if doc.status != "Won":
        frappe.throw("An invoice can only be created for a car that has been won.")
    rate = flt(rate)
    if rate <= 0:
        frappe.throw("Enter the price of the car in yen.")
    item = MAIN_ITEM  # always this Item, whatever the browser sent
    if not frappe.db.exists("Item", item):
        frappe.throw(f"The Item '{item}' was not found. Create it (or rename your item to exactly that) and try again.")
    # only the Main invoice counts here: the Extra Charges invoice of the same bid is a second, separate invoice
    existing = frappe.db.get_value(INVOICE, {FIELD: bid, "docstatus": ["<", 2], TYPE_FIELD: ["!=", EXTRA]}, "name")
    if existing:
        frappe.throw(f"This bid already has the invoice {existing}. Cancel or delete it first to create a new one.")
    customer = customers.get_customer(doc.user)
    if not customer:
        frappe.throw(f"{doc.user} has no Customer yet, so there is nobody to invoice.")

    company, base = _company(), _currency()
    car = " ".join(p for p in (str(doc.year or ""), (doc.make or "").title(), (doc.model or "").title()) if p)
    description = " | ".join(p for p in (car, f"Chassis: {doc.chassis_no}" if doc.chassis_no else "", f"Lot: {doc.lot_number}" if doc.lot_number else "") if p)

    inv = frappe.new_doc(INVOICE)
    inv.customer = customer
    inv.company = company
    inv.posting_date = frappe.utils.nowdate()
    inv.set_posting_time = 0
    _in_yen(inv)
    inv.ignore_pricing_rule = 1
    inv.allocate_advances_automatically = 0  # the advances are filled in below, not by ERPNext
    inv.set(FIELD, bid)
    inv.set(TYPE_FIELD, MAIN)
    inv.append("items", {"item_code": item, "qty": 1, "rate": rate, "price_list_rate": rate, "description": description})
    inv.set_missing_values()
    _in_yen(inv)
    inv.calculate_taxes_and_totals()

    # the bid's 20% (in yen), from the yen deposits the Customer has not used yet. Money that is in another currency
    # is not touched here: it has to be converted to yen first.
    left, advances = flt(doc.held_amount), []
    for pe in frappe.get_all(
        "Payment Entry",
        filters={"party_type": "Customer", "party": customer, "payment_type": "Receive", "docstatus": 1, "company": company, "paid_from": inv.debit_to, "unallocated_amount": [">", 0]},
        fields=["name", "unallocated_amount", "remarks", "source_exchange_rate"], order_by="posting_date asc, creation asc", limit_page_length=0,
    ):
        take = min(flt(pe.unallocated_amount), left, flt(inv.grand_total) - sum(a["allocated_amount"] for a in advances))
        if take <= 0:
            break
        advances.append({
            "reference_type": "Payment Entry", "reference_name": pe.name, "advance_amount": flt(pe.unallocated_amount),
            "allocated_amount": take, "remarks": pe.remarks or "",
            # the rate of the advance itself: a yen invoice needs it to work out any exchange difference (ERPNext fills it
            # in when it picks advances, but not when they are added by hand)
            "ref_exchange_rate": flt(pe.source_exchange_rate) or 1,
        })
        left -= take
    # what the yen deposits could not cover: convert it from the customer's other currencies (pounds, PKR ...)
    if left > 0.005:
        from cars_on_ship import deposits

        other = _held_by_other_bids(doc.user, YEN, skip_bid=bid)
        for got in deposits.convert_to_yen(customer, doc.user, left, other):
            take = min(flt(got["amount"]), left, flt(inv.grand_total) - sum(a["allocated_amount"] for a in advances))
            if take <= 0:
                break
            advances.append({
                "reference_type": "Journal Entry", "reference_name": got["je"], "reference_row": got["row"],
                "advance_amount": flt(got["amount"]), "allocated_amount": take, "remarks": got["remark"], "ref_exchange_rate": got["rate"],
            })
            left -= take
    for a in advances:
        inv.append("advances", a)
    inv.calculate_taxes_and_totals()
    inv.insert()

    inv.reload()
    return {"name": inv.name, "allocated": sum(flt(a.allocated_amount) for a in inv.advances), "held": flt(doc.held_amount), "currency": YEN}


# ── Paying an invoice from the website ───────────────────────────────────
# The customer pays what an invoice still needs: first with money already in their wallet, then with a new deposit.
#  - the wallet part is applied with ERPNext's Payment Reconciliation (the money is already in the books as deposit
#    Payment Entries, so no new entry is made and nothing is counted twice);
#  - the rest is a Draft Payment Entry made against the invoice (deposits.submit_manual_deposit), which the accounts team
#    checks and submits.
# Wallet money that can be used = the customer's unused deposits minus what their other live bids hold. A bid that
# already has an invoice no longer holds anything: its 20% went into that invoice's Advances table.


def _own_invoice(name):
    from cars_on_ship import customers, japan_auction

    japan_auction._require_access()
    user = frappe.session.user
    customer = customers.get_customer(user)
    bids = frappe.get_all(BID, filters={"user": user}, pluck="name", limit_page_length=0)
    for rows in _invoice_rows(bids, customer).values():
        for i in rows:
            if i["name"] == name:
                return i, customer
    frappe.throw("This invoice was not found.", frappe.DoesNotExistError)


def _waiting_for_check(invoice):
    """Money already sent for this invoice that the accounts team has not confirmed yet (Draft Payment Entries)."""
    row = frappe.db.sql(
        """select coalesce(sum(r.allocated_amount), 0) from `tabPayment Entry Reference` r
           join `tabPayment Entry` e on e.name = r.parent
           where e.docstatus = 0 and r.reference_doctype = %s and r.reference_name = %s""",
        (INVOICE, invoice),
    )
    return flt(row[0][0]) if row else 0


def _reconciliation(customer, invoice):
    """The customer's unused deposits and the invoice, in the account the invoice is billed to (Debtors JPY for a yen
    invoice), so only money in the invoice's currency is offered for it."""
    from cars_on_ship.deposits import _company

    company = _company()
    pr = frappe.get_doc({
        "doctype": "Payment Reconciliation", "company": company, "party_type": "Customer", "party": customer,
        "receivable_payable_account": frappe.db.get_value(INVOICE, invoice, "debit_to"),
    })
    pr.get_unreconciled_entries()
    return pr


def _held_by_other_bids(user, currency, skip_bid=None):
    """What the user's other live bids and verification fees hold, counted in `currency`: bids hold yen, the
    verification fee is in the company currency."""
    from cars_on_ship.deposits import HOLD_STATUSES, convert, company_currency

    invoiced = set(frappe.get_all(INVOICE, filters={FIELD: ["is", "set"], "docstatus": ["<", 2]}, pluck=FIELD, limit_page_length=0))
    bids = frappe.get_all(BID, filters={"user": user, "status": ["in", list(HOLD_STATUSES)]}, fields=["name", "held_amount"], limit_page_length=0)
    bids = [b for b in bids if b.name != skip_bid]
    from cars_on_ship import auction_verification

    yen = sum(flt(b.held_amount) for b in bids if b.name not in invoiced)
    return convert(yen, YEN, currency) + convert(auction_verification.held_fees(user), company_currency(), currency)


def payable(invoice):
    """What the customer can pay on one invoice and how: {due, wallet (from the wallet), extra (to deposit now), ...}."""
    inv, customer = _own_invoice(invoice)
    waiting = _waiting_for_check(invoice)
    due = max(round(inv["outstanding"] - waiting, 2), 0)
    if due <= 0:
        frappe.throw("Nothing is left to pay on this invoice" + (" (a payment you sent is waiting to be confirmed)." if waiting else "."))
    unused = sum(flt(p.amount) for p in _reconciliation(customer, invoice).payments)
    # money in other currencies can be converted to yen for a yen invoice, so it counts too
    from cars_on_ship import deposits

    other_money = deposits.nonyen_total_yen(customer) if inv["currency"] == YEN else 0
    usable = max(unused + other_money - _held_by_other_bids(frappe.session.user, inv["currency"]), 0)
    wallet = round(min(due, usable), 2)
    return {
        "invoice": invoice, "currency": inv["currency"], "outstanding": inv["outstanding"], "waiting": waiting,
        "due": due, "usable": round(usable, 2), "wallet": wallet, "extra": round(due - wallet, 2),
    }


@frappe.whitelist()
def invoice_payment_info(invoice=None):
    """What the Pay dialog shows: what the invoice still needs, what the wallet can cover and what is left to deposit."""
    return payable(invoice)


def apply_wallet(invoice, amount):
    """Applies `amount` of the customer's unused deposits to the invoice (Payment Reconciliation), oldest deposit first."""
    amount = flt(amount, 2)
    inv, customer = _own_invoice(invoice)
    pr = _reconciliation(customer, invoice)
    unused = sum(flt(p.amount) for p in pr.payments)
    if inv["currency"] == YEN and amount > unused + 0.005:
        # the yen in the wallet are not enough: convert the rest from the other currencies first, then reconcile
        from cars_on_ship import deposits

        deposits.convert_to_yen(customer, frappe.session.user, amount - unused)
        pr = _reconciliation(customer, invoice)
    left, payments = amount, []
    for p in sorted(pr.payments, key=lambda p: str(p.posting_date)):
        take = min(flt(p.amount), left)
        if take <= 0:
            break
        # the deposit goes in with its full unused amount: ERPNext checks it against the Payment Entry's own
        # "unallocated amount" and refuses ("has been modified after you pulled it") if they differ. How much is
        # used is limited by the invoice side below (only `amount` of it is outstanding).
        payments.append(p.as_dict())
        left -= take
    row = next((i for i in pr.invoices if i.invoice_number == invoice), None)
    if left > 0.005 or not row:
        frappe.throw("The wallet money could not be applied to this invoice. Please try again or contact us.")
    invoice_row = row.as_dict()
    invoice_row["outstanding_amount"] = amount  # only this much is paid from the wallet
    pr.allocate_entries({"payments": payments, "invoices": [invoice_row]})
    if abs(sum(flt(a.allocated_amount) for a in pr.allocation) - amount) > 0.005:
        frappe.throw("The wallet money could not be applied to this invoice. Please try again or contact us.")
    pr.reconcile()
    # ERPNext tells the user "Successfully Reconciled" with a message; the website reads any message as an error,
    # so a payment that went through looked like it failed. The website shows its own confirmation instead.
    frappe.local.message_log = []


@frappe.whitelist()
def pay_invoice_from_wallet(invoice=None):
    """The wallet covers the whole invoice: apply it now. Nothing is deposited and no Payment Entry is made."""
    info = payable(invoice)
    if info["extra"] > 0:
        frappe.throw("Your wallet does not cover this invoice. Please deposit the rest.")
    frappe.db.savepoint("cos_wallet_pay")
    try:
        apply_wallet(invoice, info["wallet"])
    except Exception:
        frappe.db.rollback(save_point="cos_wallet_pay")
        frappe.log_error(frappe.get_traceback(), "Pay invoice from wallet")
        raise
    _invoice_paid_notice(invoice)
    try:
        from cars_on_ship import auctioneer

        auctioneer.sync_payment_stage(frappe.db.get_value(INVOICE, invoice, FIELD))
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Payment Confirmed stage")
    return {"paid": info["wallet"], "currency": info["currency"]}


def _car_of(bid):
    d = frappe.db.get_value(BID, bid, ["user", "year", "make", "model"], as_dict=True)
    if not d:
        return None, "the car"
    car = " ".join(p for p in (str(d.year or ""), (d.make or "").title(), (d.model or "").title()) if p) or "the car"
    return d.user, car


def _invoice_paid_notice(invoice):
    """When an invoice of a won car is paid in full, tell the Auctioneers: the car can move on. Never stops the payment."""
    try:
        from cars_on_ship.auctioneer import auctioneers_for
        from cars_on_ship.cos_notify import notify

        row = frappe.db.get_value(INVOICE, invoice, ["outstanding_amount", FIELD, "docstatus"], as_dict=True)
        if not row or row.docstatus != 1 or not row.get(FIELD) or flt(row.outstanding_amount) > 0.005:
            return
        _, car = _car_of(row.get(FIELD))
        notify(auctioneers_for(frappe.db.get_value(BID, row.get(FIELD), "auction_house")), "invoice_paid", "Invoice paid", f"{car} - invoice {invoice} was paid in full",
               link="/auctioneer/winning-cars", category="Wallet & Payments", reference_doctype=INVOICE, reference_name=invoice)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Invoice paid notification")


def payment_confirmed(doc, method=None):
    """Payment Entry on_submit: tells the customer their payment was confirmed (and which invoice it went to), and the
    Auctioneers when it settled the invoice of a won car. A problem here is logged and never stops the entry."""
    if doc.payment_type != "Receive" or doc.party_type != "Customer":
        return
    try:
        from cars_on_ship import customers
        from cars_on_ship.cos_notify import notify

        user = frappe.db.get_value("Customer", doc.party, customers.LINK_FIELD)
        if not user:
            return
        invoices = [r.reference_name for r in doc.get("references") or [] if r.reference_doctype == INVOICE]
        text = f"Your payment of {flt(doc.paid_amount):,.0f} {doc.paid_from_account_currency or ''} was confirmed".replace("  ", " ")
        text += f" and counted against invoice {', '.join(invoices)}." if invoices else " and added to your wallet."
        notify(user, "payment_confirmed", "Payment confirmed", text, link="/auction/payments" if invoices else "/auction/wallet",
               category="Wallet & Payments", actor=frappe.session.user, reference_doctype="Payment Entry", reference_name=doc.name)
        for inv in invoices:
            _invoice_paid_notice(inv)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Payment confirmed notification")


def link_invoice(doc, method=None):
    """Sales Invoice on_submit: adds the invoice to its bid. A problem here is logged and never stops the invoice."""
    bid = doc.get(FIELD)
    if not bid or not frappe.db.exists(BID, bid):
        return
    try:
        user, car = _car_of(bid)
        if user:
            from cars_on_ship.cos_notify import notify

            notify(user, "invoice_issued", "Invoice issued", f"{car} - invoice {doc.name} for {flt(doc.grand_total):,.0f} {doc.currency or ''}".strip(),
                   link="/auction/payments", category="Wallet & Payments", actor=frappe.session.user, reference_doctype=INVOICE, reference_name=doc.name)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Invoice issued notification")
    try:
        if frappe.db.exists(CHILD, {"parent": bid, "parenttype": BID, "parentfield": PARENTFIELD, "sales_invoice": doc.name}):
            return  # already there
        frappe.get_doc(
            {
                "doctype": CHILD,
                "parent": bid,
                "parenttype": BID,
                "parentfield": PARENTFIELD,
                "idx": frappe.db.count(CHILD, {"parent": bid, "parenttype": BID, "parentfield": PARENTFIELD}) + 1,
                "sales_invoice": doc.name,
                "posting_date": doc.posting_date,
                "grand_total": doc.grand_total,
            }
        ).insert(ignore_permissions=True)
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Bid sales invoice link")


def unlink_invoice(doc, method=None):
    """Sales Invoice on_cancel: takes the invoice out of its bid again."""
    bid = doc.get(FIELD)
    if not bid:
        return
    try:
        frappe.db.delete(CHILD, {"parent": bid, "parenttype": BID, "parentfield": PARENTFIELD, "sales_invoice": doc.name})
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Bid sales invoice unlink")
