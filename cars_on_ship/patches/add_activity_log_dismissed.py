# apps/cars_on_ship/cars_on_ship/patches/add_activity_log_dismissed.py
#
# The login / logout rows of the bell dropdown come from Frappe's Activity Log. Clearing one from the dropdown must
# keep it gone, so Activity Log gets a "Dismissed" checkbox next to the existing custom_seen one.
# Runs once on `bench migrate` (listed under [post_model_sync] in patches.txt); safe to re-run.

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_field


def execute():
	if frappe.db.exists("Custom Field", {"dt": "Activity Log", "fieldname": "custom_dismissed"}):
		return
	create_custom_field(
		"Activity Log",
		{
			"fieldname": "custom_dismissed",
			"label": "Dismissed",
			"fieldtype": "Check",
			"default": "0",
			"hidden": 1,
			"insert_after": "custom_seen",
		},
	)
	frappe.db.commit()
