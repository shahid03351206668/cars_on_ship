"""The "Importer Profile" doctype is now "Auction User Profile" (the profile of every Auction User).

Runs before the doctypes are synced, so the records, the table and every link to it move to the new name and the
synced doctype file then updates it in place. Safe to run again."""

import frappe


def execute():
    old, new = "Importer Profile", "Auction User Profile"
    if frappe.db.exists("DocType", old) and not frappe.db.exists("DocType", new):
        frappe.rename_doc("DocType", old, new, force=True)
    # whatever was set in the Role Permission Manager / Customize Form for the old name follows it (a no-op when the
    # rename above already moved it)
    for table, column in (("tabCustom DocPerm", "parent"), ("tabCustom Field", "dt"), ("tabProperty Setter", "doc_type")):
        frappe.db.sql(f"update `{table}` set `{column}` = %s where `{column}` = %s", (new, old))
    frappe.db.commit()
