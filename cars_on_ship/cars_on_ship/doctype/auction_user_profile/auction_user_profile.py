# Copyright (c) 2026, Codes Soft and contributors
# For license information, please see license.txt

from frappe.model.document import Document

from cars_on_ship.auction_access import set_valid_until


class AuctionUserProfile(Document):
	def validate(self):
		set_valid_until(self)
