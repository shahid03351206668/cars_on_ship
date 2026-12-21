# notifications.py
#
# Place this file alongside your other custom API modules (chat.py,
# authentication.py, api.py) so that method paths like
# "cars_on_ship.notifications.get_recent" resolve to this file.
#
# Requires: Activity Log has a custom Check field named `custom_seen`
# (defaults to 0/unchecked).

import frappe


@frappe.whitelist()
def get_recent(hide_dismissed=0):
    """
    Return the current user's 20 most recent Activity Log entries,
    most-recent first, including the custom_seen flag.

    Used by the header notification bell dropdown + the Account & Security
    section on the Notifications page.
    """
    user = frappe.session.user

    # Guard against Guest / logged-out sessions calling this — return an
    # empty list instead of leaking or erroring.
    if not user or user == "Guest":
        return []

    filters = {"user": user}
    # the bell dropdown leaves out what the user cleared from it
    if frappe.utils.cint(hide_dismissed) and frappe.db.has_column("Activity Log", "custom_dismissed"):
        filters["custom_dismissed"] = 0

    logs = frappe.get_all(
        "Activity Log",
        filters=filters,
        fields=[
            "name",
            "user",
            "subject",
            "creation",
            "operation",
            "status",
            "reference_doctype",
            "reference_name",
            "ip_address",
            "custom_seen",
        ],
        order_by="creation desc",
        limit_page_length=20,
    )
    return logs


@frappe.whitelist()
def mark_all_seen():
    """
    Bulk-marks every currently-unseen Activity Log row belonging to the
    current user as seen (custom_seen = 1). No return payload needed —
    the frontend already updates its own cache optimistically.
    """
    user = frappe.session.user

    if not user or user == "Guest":
        frappe.throw("Not permitted", frappe.PermissionError)

    frappe.db.set_value(
        "Activity Log",
        {"user": user, "custom_seen": 0},
        "custom_seen",
        1,
        update_modified=False,
    )
    frappe.db.commit()

    return {"success": True}