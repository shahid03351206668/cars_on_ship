# apps/cars_on_ship/cars_on_ship/patches/seed_terms_headings.py
#
# Creates the 21 section headings of the Terms page as empty Terms records, in the order the
# links appear on the website. Fill in each record's Content afterwards.
#
# Runs once on `bench migrate` (it is listed under [post_model_sync] in patches.txt, so the Terms
# doctype already exists by then). A heading that already exists is left alone, so re-running is
# safe:
#   bench --site your-site-name execute cars_on_ship.patches.seed_terms_headings.execute

import frappe

HEADINGS = [
	"Terms of Use",
	"Eligibility & User Accounts",
	"Buyer Responsibilities",
	"Importer (Seller) Responsibilities",
	"Vehicle Listings",
	"Auction Reports & Vehicle Information",
	"Pricing & Payments",
	"Communication Between Buyers & Sellers",
	"Vehicle Reservations & Purchases",
	"Shipping & Delivery",
	"Inspection & Vehicle Condition",
	"Ownership Transfer & Documentation",
	"Fees & Charges",
	"Prohibited Activities",
	"User Content & Reviews",
	"Privacy & Data Protection",
	"Third-Party Links & Services",
	"Platform Availability",
	"Suspension & Account Termination",
	"Governing Law & Jurisdiction",
	"Contact Information",
]


def execute():
	made = 0
	for heading in HEADINGS:
		if frappe.db.exists("Terms", heading):
			continue
		frappe.get_doc({"doctype": "Terms", "heading": heading}).insert(ignore_permissions=True)
		made += 1
	frappe.db.commit()
	print(f"Terms: {made} heading(s) created, {len(HEADINGS) - made} already there.")
