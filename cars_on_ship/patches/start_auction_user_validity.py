"""Gives every Auction User Profile that has no Valid Until two months from today, so nobody is locked out on the first day."""

import frappe
from frappe.utils import add_months, nowdate


def execute():
    until = add_months(nowdate(), 2)
    frappe.db.sql("update `tabAuction User Profile` set valid_until = %s where valid_until is null", until)
    frappe.db.sql("update `tabAuction User Profile` set enabled = 1 where enabled is null")
