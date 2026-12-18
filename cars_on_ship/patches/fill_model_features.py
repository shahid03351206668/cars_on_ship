# apps/cars_on_ship/cars_on_ship/patches/fill_model_features.py
#
# Fills the Features child table of every Model from the client's sheet
# (Japan_to_Pakistan_Vehicle_Features.xlsx), cleaned into data/vehicle_features.json.
#
#   1. Every feature in the sheet that is not in the Features doctype yet is created.
#   2. Every model in the file is matched by name to the Models in ERPNext (the file already uses
#      ERPNext's spelling where a model exists, e.g. "Civic (Japan import)" -> "Civic"); a model that
#      does not exist yet is created under its Make.
#   3. The model's Features table is set to the sheet's features for it.
#
# Runs once on `bench migrate` (listed under [post_model_sync] in patches.txt, so the new Features
# table on Model already exists). Re-running is safe: features/models that exist are reused, and a
# model's Features table is replaced by the sheet's list. Re-run by hand with:
#   bench --site your-site-name execute cars_on_ship.patches.fill_model_features.execute

import json
import os

import frappe


def execute():
	path = os.path.join(os.path.dirname(__file__), "data", "vehicle_features.json")
	with open(path, encoding="utf-8") as f:
		models = json.load(f)["models"]

	features_made = 0
	for name in dict.fromkeys(feature for m in models for feature in m["features"]):
		if not frappe.db.exists("Features", name):
			frappe.get_doc({"doctype": "Features", "features": name}).insert(ignore_permissions=True)
			features_made += 1

	models_made = models_filled = 0
	skipped = []
	for m in models:
		if not frappe.db.exists("Make", m["make"]):
			skipped.append(f'{m["make"]} {m["model"]} (no Make "{m["make"]}")')
			continue
		if frappe.db.exists("Model", m["model"]):
			doc = frappe.get_doc("Model", m["model"])
		else:
			doc = frappe.get_doc({"doctype": "Model", "model": m["model"], "make": m["make"]})
			models_made += 1
		doc.set("features", [])
		for feature in m["features"]:
			doc.append("features", {"features": feature})
		doc.flags.ignore_permissions = True
		doc.save()
		models_filled += 1

	frappe.db.commit()
	print(
		f"Features: {features_made} created. Models: {models_made} created, {models_filled} filled."
		+ (f" Skipped: {', '.join(skipped)}" if skipped else "")
	)
