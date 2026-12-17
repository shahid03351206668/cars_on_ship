# apps/cars_on_ship/cars_on_ship/patches/number_terms_sort_order.py
#
# Gives every Terms record that has no Sort Order yet a number (10, 20, 30 ...) in the order the
# records were created, so the left-hand links keep their current order. The gaps of 10 leave room
# to slot a new section in between without renumbering the others.
#
# Runs once on `bench migrate` (listed under [post_model_sync] in patches.txt).

import frappe


def execute():
	rows = frappe.get_all("Terms", fields=["name", "sort_order"], order_by="creation asc")
	step = 0
	for row in rows:
		step += 10
		if not row.sort_order:
			frappe.db.set_value("Terms", row.name, "sort_order", step, update_modified=False)
	frappe.db.commit()
