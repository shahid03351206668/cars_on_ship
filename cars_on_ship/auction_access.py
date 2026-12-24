"""How long an Auction User's account stays switched on.

Every Auction User Profile has an "Enabled" tick and a "Valid Until" date. A daily job unticks Enabled once the date has
passed and signs the person out. A disabled account cannot log in; the login page then offers "Renew", which (for now,
free) ticks Enabled again and moves Valid Until two months ahead. Renew needs the email and password again, so nobody can
renew somebody else's account.
"""

import frappe
from frappe.utils import add_months, cint, getdate, nowdate

PROFILE = "Auction User Profile"
MONTHS = 2
DISABLED_MESSAGE = "Your account has been disabled. Click Renew to renew it."


def next_valid_until():
    return add_months(nowdate(), MONTHS)


def is_disabled(user):
    """True when this user has an Auction User Profile that is switched off."""
    enabled = frappe.db.get_value(PROFILE, {"user": user}, "enabled")
    return enabled is not None and not cint(enabled)


def set_valid_until(doc):
    """A new profile starts with two months; switching a profile on whose date has passed (in the Desk) starts a new
    two months, otherwise the daily job would switch it straight off again."""
    if cint(doc.enabled) and (not doc.valid_until or getdate(doc.valid_until) < getdate(nowdate())):
        doc.valid_until = next_valid_until()


def disable_expired():
    """Daily: switch off every Auction User whose Valid Until has passed, and sign them out."""
    from frappe.sessions import clear_sessions

    rows = frappe.get_all(
        PROFILE,
        filters={"enabled": 1, "valid_until": ["<", nowdate()]},
        fields=["name", "user"],
        limit_page_length=0,
    )
    for r in rows:
        frappe.db.set_value(PROFILE, r.name, "enabled", 0, update_modified=False)
        try:
            if r.user:
                clear_sessions(r.user, force=True)
        except Exception:
            frappe.log_error(frappe.get_traceback(), "Auction User sign-out failed")


@frappe.whitelist(allow_guest=True)
def renew(usr=None, pwd=None):
    """Switch a disabled Auction User account back on for two more months (free for now). Needs the email and password."""
    user = (usr or "").strip().lower()
    try:
        frappe.auth.LoginManager().authenticate(user=user, pwd=pwd)
    except Exception:
        return {"success": False, "message": "We couldn't renew your account. Please check your email and password."}
    name = frappe.db.get_value(PROFILE, {"user": user}, "name")
    if not name:
        return {"success": False, "message": "This account does not need renewing."}
    frappe.db.set_value(PROFILE, name, {"enabled": 1, "valid_until": next_valid_until()})
    frappe.db.commit()
    return {"success": True, "message": "Your account has been renewed."}
