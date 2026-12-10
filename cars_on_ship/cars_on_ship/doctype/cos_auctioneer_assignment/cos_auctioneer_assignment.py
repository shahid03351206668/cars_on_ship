# Copyright (c) 2026, Codes Soft and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document


class COSAuctioneerAssignment(Document):
	def validate(self):
		if "Auctioneer" not in frappe.get_roles(self.user):
			frappe.throw(f"{self.user} does not have the Auctioneer role. Give them the role first.")

		seen = set()
		for row in self.houses:
			if row.auction_house in seen:
				frappe.throw(f"Row {row.idx}: {row.auction_house} is already in the list.")
			seen.add(row.auction_house)
