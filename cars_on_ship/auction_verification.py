"""Verified auction sheet on an Ad.

An Ad shows "Verified" when `verified_auction_sheet` is ticked. It gets ticked in one of two ways:

  * API: the seller found the car in Add Car by auction house + date + lot number and the auction service holds that
    lot's auction sheet. `claim_api_verification` checks that again on the server, then ticks it. Free.
  * Paid: the seller ticks the box on an ordinary ad. The verification fee (1500 by default) is HELD in their wallet the
    same way a bid's share is (see deposits._hold). If the free wallet money is short, the seller transfers the
    difference to one of our accounts and attaches the proof, which makes a Draft Payment Entry for the accounts team.
    The ad is then "Pending"; our team checks the auction report and ticks the box (Desk), which makes it "Verified".
    A fee on a Pending or Verified ad stays held; if the team sets the status to "Rejected" the fee is released.

Sellers can never tick the box themselves: the Ad validate hook (`protect_verified`) puts these fields back unless the
change comes from our own code or from staff (System Manager / Accounts Manager / Accounts User).

Ad fields used (cars_on_ship/doctype/ad/ad.json): verified_auction_sheet, verification_status, verification_source,
verification_fee, verification_payment_entry.
"""

import math

import frappe
from frappe.utils import flt

from cars_on_ship import deposits, japan_auction
from cars_on_ship.customers import get_customer

DEFAULT_FEE = 1500  # in the company currency; site config `auction_sheet_verification_fee` changes it
STAFF_ROLES = {"System Manager", "Accounts Manager", "Accounts User"}
HOLDING = ("Pending", "Verified")  # statuses whose fee stays held in the wallet
PROTECTED = ("verified_auction_sheet", "verification_status", "verification_source", "verification_fee", "verification_payment_entry")


def fee():
    value = flt(frappe.conf.get("auction_sheet_verification_fee"))
    return value if value > 0 else DEFAULT_FEE


def _has_fields():
    return frappe.get_meta("Ad").has_field("verification_fee")


def held_fees(user):
    """What the user's ads hold in their wallet for auction sheet verification (0 until the Ad fields exist)."""
    if not user or not _has_fields():
        return 0
    row = frappe.db.sql(
        """select coalesce(sum(verification_fee), 0) from `tabAd`
        where user = %s and verification_status in ('Pending', 'Verified') and docstatus < 2""",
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
        frappe.db.set_value(
            "Ad",
            ad,
            {
                "verification_status": "Pending",
                "verification_source": "Paid",
                "verification_fee": quote["fee"],
                "verification_payment_entry": entry,
            },
            update_modified=False,
        )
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
