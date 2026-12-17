"""Ad lifetime: every new Ad is Active for 30 days, then a daily job
deactivates it. Ad.status (Active / Deactive) and Ad.expiry_date drive this.

Wired up in hooks.py:
  doc_events["Ad"]["before_insert"]  -> set_ad_defaults
  doc_events["Ad"]["validate"]       -> protect_ad_lifecycle_fields
  scheduler_events["daily"]          -> deactivate_expired_ads
"""

import frappe
from frappe.utils import add_days, nowdate

AD_ACTIVE = "Active"
AD_DEACTIVE = "Deactive"
AD_LIFETIME_DAYS = 30


def set_ad_defaults(doc, method=None):
    """New ads start Active with an expiry 30 days out. Ordinary users can't
    pick their own status/expiry through the REST API; a System Manager
    creating an ad in the Desk may set them, and gets the defaults when
    they're left empty."""
    if "System Manager" in frappe.get_roles():
        if not doc.get("status"):
            doc.status = AD_ACTIVE
        if not doc.get("expiry_date"):
            doc.expiry_date = add_days(nowdate(), AD_LIFETIME_DAYS)
        return

    doc.status = AD_ACTIVE
    doc.expiry_date = add_days(nowdate(), AD_LIFETIME_DAYS)


def protect_ad_lifecycle_fields(doc, method=None):
    """Sellers edit their ads through /api/resource/Ad — make sure that can't
    be used to flip an expired ad back to Active or push its expiry out. The
    renewal flow sets doc.flags.allow_lifecycle_change = True to get past this."""
    if doc.is_new() or doc.flags.get("allow_lifecycle_change"):
        return
    if "System Manager" in frappe.get_roles():
        return

    before = doc.get_doc_before_save()
    if not before:
        return

    for field in ("status", "expiry_date"):
        if str(doc.get(field) or "") != str(before.get(field) or ""):
            doc.set(field, before.get(field))


def deactivate_expired_ads():
    """Daily: Active ads whose expiry_date has been reached become Deactive.
    Ads with no status/expiry (created before this existed) are left alone."""
    today = nowdate()

    frappe.db.sql(
        """
        UPDATE `tabAd`
        SET status = %(deactive)s
        WHERE IFNULL(status, '') = %(active)s
          AND expiry_date IS NOT NULL
          AND expiry_date <= %(today)s
        """,
        {"deactive": AD_DEACTIVE, "active": AD_ACTIVE, "today": today},
    )
    frappe.db.commit()


RENEW_DAYS = 30
RENEW_WINDOW_DAYS = 3


@frappe.whitelist()
def renew_ad():
    """Seller renews (or relists) one of their own ads: +30 days on the
    previous expiry — or on today, if that has already passed — and the ad is
    Active again. Only allowed once the ad has expired or is within 3 days of
    expiring, so it can't be used to bank extra time on a fresh listing."""
    import json
    from frappe.utils import add_days, date_diff, getdate

    try:
        req = frappe._dict(json.loads(frappe.request.data))
    except Exception:
        req = frappe._dict()
    ad_name = req.get("ad_name") or frappe.form_dict.get("ad_name")
    if not ad_name:
        frappe.throw("ad_name is required")

    ad = frappe.db.get_value("Ad", ad_name, ["user", "status", "expiry_date"], as_dict=True)
    if not ad:
        frappe.throw("Ad not found", frappe.DoesNotExistError)
    if ad.user != frappe.session.user:
        frappe.throw("You can only renew your own ads", frappe.PermissionError)

    today = getdate(nowdate())
    expiry = getdate(ad.expiry_date) if ad.expiry_date else today

    if ad.status != AD_DEACTIVE and date_diff(expiry, today) > RENEW_WINDOW_DAYS:
        frappe.throw(
            f"This ad can be renewed in the last {RENEW_WINDOW_DAYS} days before it expires",
            frappe.ValidationError,
        )

    new_expiry = add_days(expiry if expiry > today else today, RENEW_DAYS)
    frappe.db.set_value("Ad", ad_name, {"status": AD_ACTIVE, "expiry_date": new_expiry})
    frappe.db.commit()

    return {"status": AD_ACTIVE, "expiry_date": str(new_expiry)}


MIN_MONTHS_BEFORE_MANUAL_EXPIRE = 6


@frappe.whitelist()
def expire_ad():
    """Seller expires one of their own ads by hand (the "Expire this car" switch on the Seller Car Detail page). Only
    allowed once the ad was posted more than 6 months ago. The ad becomes Deactive and its expiry date is today, so it
    can be relisted later with the normal renew flow."""
    import json
    from frappe.utils import add_months, getdate

    try:
        req = frappe._dict(json.loads(frappe.request.data))
    except Exception:
        req = frappe._dict()
    ad_name = req.get("ad_name") or frappe.form_dict.get("ad_name")
    if not ad_name:
        frappe.throw("ad_name is required")

    ad = frappe.db.get_value("Ad", ad_name, ["user", "status", "creation"], as_dict=True)
    if not ad:
        frappe.throw("Ad not found", frappe.DoesNotExistError)
    if ad.user != frappe.session.user:
        frappe.throw("You can only expire your own ads", frappe.PermissionError)
    if ad.status == AD_DEACTIVE:
        frappe.throw("This ad is already expired", frappe.ValidationError)

    today = getdate(nowdate())
    if getdate(ad.creation) > add_months(today, -MIN_MONTHS_BEFORE_MANUAL_EXPIRE):
        frappe.throw(
            f"An ad can be expired by hand only after it has been listed for {MIN_MONTHS_BEFORE_MANUAL_EXPIRE} months",
            frappe.ValidationError,
        )

    frappe.db.set_value("Ad", ad_name, {"status": AD_DEACTIVE, "expiry_date": today})
    frappe.db.commit()

    return {"status": AD_DEACTIVE, "expiry_date": str(today)}
