# Copyright (c) 2026, Codes Soft and contributors
# For license information, please see license.txt

from frappe.model.document import Document

from cars_on_ship.deposits import HOLD_STATUSES, hold_for


class COSAuctionBid(Document):
	def validate(self):
		# what the bid holds in the wallet follows its status and amount (see deposits.py); the yen rate is taken again
		# only when the bid starts holding or its amount changes
		before = self.get_doc_before_save()
		fresh = before is None or before.status not in HOLD_STATUSES or self.has_value_changed("bid_amount")
		self.held_amount, self.held_rate = hold_for(self.status, self.bid_amount, self.held_rate, fresh)

	def on_update(self):
		# a car can be won only once: when a bid becomes Won (e.g. edited here in Desk), every other bid on the same
		# car is Lost. The Auctioneer's "record result" already does this itself and sets the flag to skip it.
		before = self.get_doc_before_save()
		if self.status != "Won" or (before and before.status == "Won") or self.flags.get("skip_lose_others"):
			return
		if not self.lot_id:
			return

		import frappe

		from cars_on_ship.auctioneer import _tell, _title

		others = frappe.get_all(
			"COS Auction Bid",
			filters={
				"lot_id": self.lot_id,
				"name": ["!=", self.name],
				"status": ["in", ["Pending", "Placed in Japan", "Underbid", "Negotiation"]],
			},
			pluck="name",
		)
		for name in others:
			bid = frappe.get_doc("COS Auction Bid", name)
			bid.status = "Lost"
			bid.save(ignore_permissions=True)  # validate takes its wallet hold off
			_tell(bid.user, "auction_result", "Auction result", f"{_title(self)} — Result: Lost", "/auction/bids", bid.name)
