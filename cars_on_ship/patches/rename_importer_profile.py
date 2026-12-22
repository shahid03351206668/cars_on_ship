"""The "Importer Profile" doctype is now "Auction User Profile" (the profile of every Auction User).

Runs before the doctypes are synced, so the records, the table and every link to it move to the new name and the
synced doctype file then updates it in place. Safe to run again."""

import frappe


def execute():
    old, new = "Importer Profile", "Auction User Profile"
    if frappe.db.exists("DocType", old) and not frappe.db.exists("DocType", new):
        frappe.rename_doc("DocType", old, new, force=True)
        frappe.db.commit()
