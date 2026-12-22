"""Verified auction sheet on an Ad.

An Ad shows "Verified" when `verified_auction_sheet` is ticked. It gets ticked in one of two ways:

  * API: the seller found the car in Add Car by auction house + date + lot number and the auction service holds that
    lot's auction sheet. `claim_api_verification` checks that again on the server, then ticks it. Free.
  * Paid: the seller ticks the box on an ordinary ad. The verification fee (1500 by default) is HELD in their wallet the
    same way a bid's share is (see deposits._hold). If the free wallet money is short, the seller transfers the
    difference to one of our accounts and attaches the proof, which makes a Draft Payment Entry for the accounts team.
    The ad is then "Pending"; our team checks the auction report and ticks the box (Desk), which makes it "Verified".
    A fee on a Pending or Verified ad stays held; if the team sets the status to "Rejected" the fee is released.
    When the team approves it (Verified), a Sales Invoice for the Item "Auction Sheet Verification" is made and
    submitted for the fee (`invoice_verification`): the customer's wallet money goes into its Advances, so the fee
    really leaves the wallet, and it stops being "held" (the invoice has taken it).

Sellers can never tick the box themselves: the Ad validate hook (`protect_verified`) puts these fields back unless the
change comes from our own code or from staff (System Manager / Accounts Manager / Accounts User).

Ad fields used (cars_on_ship/doctype/ad/ad.json): verified_auction_sheet, verification_status, verification_source,
verification_fee, verification_payment_entry.
"""

import math

import frappe
from frappe.utils import cint, flt

from cars_on_ship import deposits, japan_auction
from cars_on_ship.customers import get_customer

DEFAULT_FEE = 1500  # in the company currency; site config `auction_sheet_verification_fee` changes it
STAFF_ROLES = {"System Manager", "Accounts Manager", "Accounts User"}
ITEM = "Auction Sheet Verification"  # the Item of the verification invoice (made by hand in ERPNext)
AD_FIELD = "custom_cos_verification_ad"  # field on the Sales Invoice: the Ad it was made for (added by invoicing.setup)
HOLDING = ("Pending", "Verified")  # statuses whose fee stays held in the wallet
PROTECTED = ("verified_auction_sheet", "verification_status", "verification_source", "verification_fee", "verification_payment_entry", "verification_invoice", "verification_receipt")


def fee():
    value = flt(frappe.conf.get("auction_sheet_verification_fee"))
    return value if value > 0 else DEFAULT_FEE


def _has_fields():
    return frappe.get_meta("Ad").has_field("verification_fee")


def held_fees(user):
    """What the user's ads hold in their wallet for auction sheet verification (0 until the Ad fields exist)."""
    if not user or not _has_fields():
        return 0
    # once the fee has been invoiced (a submitted Sales Invoice) the wallet balance already has it taken out
    invoiced = (
        "and not exists (select 1 from `tabSales Invoice` i where i.`%s` = a.name and i.docstatus = 1)" % AD_FIELD
        if frappe.get_meta("Sales Invoice").has_field(AD_FIELD)
        else ""
    )
    row = frappe.db.sql(
        f"""select coalesce(sum(a.verification_fee), 0) from `tabAd` a
        where a.user = %s and a.verification_status in ('Pending', 'Verified') and a.docstatus < 2 {invoiced}""",
        (user,),
    )
    return flt(row[0][0]) if row else 0


def _login():
    user = frappe.session.user
    if user == "Guest":
        frappe.throw("Please log in.", frappe.PermissionError)
    return user


def _own_ad(name):
    row = frappe.db.get_value(
        "Ad", name, ["name", "user", "verified_auction_sheet", "verification_status"], as_dict=True
    ) if name and _has_fields() else None
    if not row or row.user != frappe.session.user:
        frappe.throw("That ad could not be found.")
    return row


@frappe.whitelist()
def get_quote():
    """What the verification fee is and how the wallet stands, for the popup: `shortfall` is what must still be
    transferred (0 when the free wallet balance covers the fee)."""
    user = _login()
    balance = deposits._balance(get_customer(user))
    held = deposits._hold(user)
    available = balance - held
    amount = fee()
    return {
        "fee": amount,
        "currency": deposits.company_currency() or "",
        "balance": balance,
        "held": held,
        "available": available,
        "shortfall": max(0, math.ceil(amount - available)),
    }


@frappe.whitelist()
def request_verification(ad=None, mode=None, receipt=None):
    """The seller asks for their ad's auction sheet to be verified. Holds the fee in their wallet; when the wallet is
    short, `mode` + `receipt` (the proof of the transfer) make a Draft Payment Entry for the shortfall."""
    user = _login()
    row = _own_ad(ad)
    if row.verified_auction_sheet or row.verification_status in HOLDING:
        frappe.throw("This ad is already verified or waiting to be verified.")

    quote = get_quote()
    entry = ""
    frappe.db.savepoint("cos_verification")
    try:
        if quote["shortfall"] > 0:
            entry = deposits.submit_manual_deposit(
                mode=mode,
                amount=quote["shortfall"],
                receipt=receipt,
                reference=f"ASV-{ad}-{frappe.generate_hash(length=6).upper()}",
                note=f"For the auction sheet verification of ad {ad}.",
                amount_currency=deposits.company_currency(),
            )["name"]
        values = {
            "verification_status": "Pending",
            "verification_source": "Paid",
            "verification_fee": quote["fee"],
            "verification_payment_entry": entry,
        }
        # the screenshot of the transfer (the first one; all of them are on the Payment Entry) is shown on the Ad too
        if frappe.get_meta("Ad").has_field("verification_receipt"):
            shots = frappe.parse_json(receipt) if isinstance(receipt, str) and receipt.strip().startswith("[") else (receipt if isinstance(receipt, list) else [receipt])
            # no transfer this time (the wallet covered the fee) means no proof, so an older request's screenshot is cleared
            values["verification_receipt"] = next((str(r).strip() for r in shots if r and str(r).strip()), None) if entry else None
        frappe.db.set_value("Ad", ad, values, update_modified=False)
    except frappe.ValidationError:
        frappe.db.rollback(save_point="cos_verification")
        raise
    except Exception:
        frappe.db.rollback(save_point="cos_verification")
        frappe.log_error(title="Auction sheet verification", message=frappe.get_traceback())
        frappe.throw("Your verification request could not be saved right now. Please try again in a little while.")
    return {"status": "Pending", "fee": quote["fee"], "payment_entry": entry}


@frappe.whitelist()
def claim_api_verification(ad=None, auction_house=None, auction_date=None, lot_number=None):
    """The seller found this car in Add Car. If the auction service really holds an auction sheet for that exact lot,
    the ad is verified at once (free)."""
    _login()
    japan_auction._require_seller_access()
    row = _own_ad(ad)
    if row.verified_auction_sheet:
        return {"status": "Verified"}
    lot = japan_auction.lookup_lot(auction_house, auction_date, lot_number)
    if not lot or not lot.get("auction_sheet"):
        frappe.throw("The auction service has no auction sheet for this car, so it could not be verified.")
    frappe.db.set_value(
        "Ad",
        ad,
        {"verified_auction_sheet": 1, "verification_status": "Verified", "verification_source": "API"},
        update_modified=False,
    )
    return {"status": "Verified"}


def protect_verified(doc, method=None):
    """Ad validate hook. Staff may tick the box / set the status; everyone else keeps what was saved before (a new ad
    starts unverified). Nothing a seller sends through /api/resource/Ad can verify an ad."""
    if not doc.meta.has_field("verified_auction_sheet"):
        return
    if STAFF_ROLES & set(frappe.get_roles()):
        # a decision is final: once an ad is Verified or Rejected its status and tick can no longer be changed
        before = None if doc.is_new() else doc.get_doc_before_save()
        if before and before.get("verification_status") in ("Verified", "Rejected"):
            if (doc.get("verification_status") or "") != before.get("verification_status") or bool(cint(doc.get("verified_auction_sheet"))) != bool(cint(before.get("verified_auction_sheet"))):
                frappe.throw(
                    f"The verification of this ad was already decided ({before.get('verification_status')}) and cannot be changed.",
                    title="Verification is final",
                )
            return
        # keep the tick and the status in step
        if doc.get("verification_status") == "Rejected":
            doc.verified_auction_sheet = 0
        elif doc.get("verified_auction_sheet"):
            doc.verification_status = "Verified"
            doc.verification_source = doc.get("verification_source") or "Paid"
        elif doc.get("verification_status") == "Verified":
            doc.verification_status = "Pending"
        return

    before = None if doc.is_new() else doc.get_doc_before_save()
    for field in PROTECTED:
        if doc.meta.has_field(field):
            doc.set(field, before.get(field) if before else None)

    # a verified (paid) ad whose auction report was replaced has to be looked at again
    if before and before.get("verification_source") == "Paid" and before.get("verification_status") == "Verified":
        if str(doc.get("auction_report") or "") != str(before.get("auction_report") or ""):
            doc.verified_auction_sheet = 0
            doc.verification_status = "Pending"


def invoice_verification(doc, method=None):
    """Ad on_update: when a paid verification becomes Verified, make and submit the Sales Invoice for its fee (once per ad).

    The invoice is in the currency of the customer's wallet ledger and is billed to their wallet account; their unused
    deposits go into its Advances (oldest first), the same way the invoice of a won car is made. A problem is shown to
    the person saving the ad and logged, and never stops the approval: the invoice can then be made by hand."""
    if not _has_fields() or doc.get("verification_status") != "Verified" or doc.get("verification_source") != "Paid":
        return
    amount = flt(doc.get("verification_fee"))
    if amount <= 0 or not frappe.get_meta("Sales Invoice").has_field(AD_FIELD):
        return
    if frappe.db.exists("Sales Invoice", {AD_FIELD: doc.name}):
        return  # made already (even if it was cancelled later, it is not made again by itself)
    frappe.db.savepoint("cos_verification_invoice")
    try:
        name = _make_invoice(doc, amount)
        if doc.meta.has_field("verification_invoice"):
            doc.db_set("verification_invoice", name, update_modified=False)
        frappe.msgprint(f"Sales Invoice {name} was made for the auction sheet verification fee.", alert=True)
    except Exception as e:
        frappe.db.rollback(save_point="cos_verification_invoice")
        frappe.log_error(frappe.get_traceback(), "Auction sheet verification invoice")
        frappe.msgprint(
            f"The ad is verified, but its verification invoice could not be made: {e}. Please make the Sales Invoice by hand.",
            indicator="orange",
        )


def _make_invoice(doc, amount):
    if not frappe.db.exists("Item", ITEM):
        frappe.throw(f"The Item '{ITEM}' was not found.")
    customer = get_customer(doc.user)
    if not customer:
        frappe.throw(f"{doc.user} has no Customer, so there is nobody to invoice.")

    base = deposits.company_currency()
    currency = deposits.ledger_currency(customer)  # the currency of the customer's wallet ledger
    rate = deposits._rate_to_company(currency, base)
    if not rate:
        frappe.throw(f"There is no exchange rate from {currency} to {base}; add one in Currency Exchange.")
    price = round(deposits.convert(amount, base, currency), deposits._places(currency))
    if price <= 0:
        frappe.throw("The verification fee could not be worked out in the wallet currency.")

    def in_wallet_currency(inv):
        inv.currency = currency
        inv.conversion_rate = rate
        inv.price_list_currency = currency
        inv.plc_conversion_rate = rate
        inv.debit_to = deposits.ledger_account(customer)

    inv = frappe.new_doc("Sales Invoice")
    inv.customer = customer
    inv.company = deposits._company()
    inv.posting_date = frappe.utils.nowdate()
    inv.set_posting_time = 0
    in_wallet_currency(inv)
    inv.ignore_pricing_rule = 1
    inv.allocate_advances_automatically = 0  # filled in below, not by ERPNext
    inv.set(AD_FIELD, doc.name)
    inv.append(
        "items",
        {"item_code": ITEM, "qty": 1, "rate": price, "price_list_rate": price, "description": f"Auction sheet verification of ad {doc.name}"},
    )
    inv.set_missing_values()
    in_wallet_currency(inv)  # set_missing_values may put the defaults back
    inv.calculate_taxes_and_totals()

    # the fee comes out of the customer's unused deposits in that currency (oldest first)
    advances = []
    for pe in frappe.get_all(
        "Payment Entry",
        filters={"party_type": "Customer", "party": customer, "payment_type": "Receive", "docstatus": 1, "company": inv.company, "paid_from": inv.debit_to, "unallocated_amount": [">", 0]},
        fields=["name", "unallocated_amount", "remarks", "source_exchange_rate"],
        order_by="posting_date asc, creation asc",
        limit_page_length=0,
    ):
        take = min(flt(pe.unallocated_amount), flt(inv.grand_total) - sum(a["allocated_amount"] for a in advances))
        if take <= 0:
            break
        advances.append(
            {
                "reference_type": "Payment Entry", "reference_name": pe.name, "advance_amount": flt(pe.unallocated_amount),
                "allocated_amount": take, "remarks": pe.remarks or "", "ref_exchange_rate": flt(pe.source_exchange_rate) or 1,
            }
        )
    for a in advances:
        inv.append("advances", a)
    inv.calculate_taxes_and_totals()
    inv.flags.ignore_permissions = True
    inv.insert()
    inv.submit()
    return inv.name
