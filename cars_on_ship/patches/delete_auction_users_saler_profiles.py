"""Deletes the old Saler Profile of every Auction User (they now keep everything in their Auction User Profile).

NOT run by migrate: deleting cannot be undone, so it is started by hand, after checking the Auction User Profiles.
A Saler Profile is only deleted when its user holds the Auction User role AND already has an Auction User Profile.

  Preview (deletes nothing, lists who would lose their Saler Profile):
    bench --site carsonship.com execute cars_on_ship.patches.delete_auction_users_saler_profiles.run

  Delete them:
    bench --site carsonship.com execute cars_on_ship.patches.delete_auction_users_saler_profiles.run --kwargs "{'dry_run': 0}"
"""

import frappe


def run(dry_run=1):
    dry_run = int(dry_run)
    users = set(frappe.get_all("Has Role", filters={"role": "Auction User", "parenttype": "User"}, pluck="parent"))
    rows = frappe.get_all("Saler Profile", filters={"user": ["in", list(users)]}, fields=["name", "user"]) if users else []
    todo = [r for r in rows if frappe.db.exists("Auction User Profile", {"user": r.user})]
    skipped = [r for r in rows if r not in todo]

    for r in todo:
        print(("would delete" if dry_run else "deleting") + f" Saler Profile {r.name} ({r.user})")
        if not dry_run:
            frappe.delete_doc("Saler Profile", r.name, force=True, ignore_permissions=True)
    for r in skipped:
        print(f"kept Saler Profile {r.name} ({r.user}): no Auction User Profile yet")
    if not dry_run:
        frappe.db.commit()
    print(f"{len(todo)} {'would be ' if dry_run else ''}deleted, {len(skipped)} kept.")
