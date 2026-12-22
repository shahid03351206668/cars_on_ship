"""Every Auction User now keeps ALL their details in their "Auction User Profile".

For each account that holds the Auction User role: an Auction User Profile is made when they have none, and any detail
it is missing (name, phone, picture, company, port, addresses, city, country ...) is filled in from the Saler Profile
they used until now. What the Auction User Profile already holds is never overwritten. The old Saler Profile is left as
it is (it is simply no longer used). Safe to run again."""

import frappe

NEW, OLD = "Auction User Profile", "Saler Profile"
LAYOUT = {"Section Break", "Column Break", "Tab Break", "HTML", "Button", "Heading", "Fold", "Image"}
SKIP = {"user", "naming_series"}


def execute():
    if not frappe.db.exists("DocType", NEW):
        return
    new_meta = frappe.get_meta(NEW)
    shared = [
        f.fieldname
        for f in frappe.get_meta(OLD).fields
        if f.fieldtype not in LAYOUT and f.fieldname not in SKIP and new_meta.has_field(f.fieldname)
    ]
    users = frappe.get_all("Has Role", filters={"role": "Auction User", "parenttype": "User"}, pluck="parent")
    made = filled = 0
    for user in set(users):
        if user in ("Administrator", "Guest") or not frappe.db.exists("User", user):
            continue
        old = frappe.db.get_value(OLD, {"user": user}, shared, as_dict=True) or {}
        name = frappe.db.get_value(NEW, {"user": user}, "name")
        if not name:
            doc = frappe.new_doc(NEW)
            doc.user = user
            for k, v in old.items():
                if v not in (None, ""):
                    doc.set(k, v)
            account = frappe.db.get_value("User", user, ["full_name", "email", "mobile_no"], as_dict=True) or {}
            doc.full_name = doc.get("full_name") or account.get("full_name") or user
            doc.email = doc.get("email") or account.get("email") or user
            doc.phone = doc.get("phone") or account.get("mobile_no")
            doc.flags.ignore_permissions = True
            doc.flags.ignore_mandatory = True
            doc.insert()
            made += 1
            continue
        current = frappe.db.get_value(NEW, name, shared, as_dict=True) or {}
        missing = {k: v for k, v in old.items() if v not in (None, "") and current.get(k) in (None, "")}
        if missing:
            frappe.db.set_value(NEW, name, missing, update_modified=False)
            filled += 1
    frappe.db.commit()
    print(f"Auction User Profile: {made} made, {filled} filled in from the Saler Profile.")
