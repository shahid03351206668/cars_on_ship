# apps/cars_on_ship/cars_on_ship/patches/backfill_city_coordinates.py
#
# Upserts City records from the GeoNames cities15000.txt dataset.
#
# Only processes countries listed in ALLOWED_COUNTRY_CODES below. When you
# expand to a new country later, add its ISO code and re-run — already
# imported cities are matched by name and simply skipped/updated, so
# re-running is always safe.
#
# IMPORTANT — transaction handling: this script commits after EVERY
# successful row, not in batches. Batched commits (e.g. every 500 rows)
# are dangerous here: if any row in the batch fails and triggers a
# rollback, MySQL rolls back the ENTIRE uncommitted transaction — wiping
# out every successful update/insert since the last commit, not just the
# failed row. That's what silently erased lat/lng for Tokyo, Karachi, and
# Islamabad in an earlier run: they were updated successfully, but a later
# duplicate-name error in the same 500-row batch rolled the whole batch
# back before it reached the next commit point.
#
# IMPORTANT — naming: this City doctype's document name is generated from
# the 'city' field alone (not city+country), so city names must be
# globally unique across the whole table. Lookup for "does this city
# already exist" is therefore done by city name ONLY (case-insensitive,
# trimmed). If found -> update its lat/lng and leave everything else
# (including its existing country) untouched. If not found -> insert a
# new record; any failure there (duplicate name collision, or Frappe's
# naming validator rejecting the name) is logged and skipped.
#
# Run with:
#   bench --site your-site-name execute cars_on_ship.patches.backfill_city_coordinates.execute

import frappe
import csv

# Add ISO 2-letter country codes here as you expand to new markets.
ALLOWED_COUNTRY_CODES = {"PK", "JP", "GB"}


def execute():
    filepath = frappe.utils.get_bench_path() + "/cities15000.txt"

    # ISO code (e.g. "PK") -> Country doctype name (e.g. "Pakistan")
    country_code_map = {}
    for c in frappe.get_all("Country", fields=["name", "code"]):
        if c.code:
            country_code_map[c.code.upper()] = c.name

    # Preload existing City records: normalized city name -> docname.
    existing_cities = {}
    for row in frappe.get_all("City", fields=["name", "city"]):
        key = (row.city or "").strip().lower()
        if key:
            existing_cities[key] = row.name

    created, updated, skipped_no_country, skipped_wrong_country, skipped_error = 0, 0, 0, 0, 0
    error_log = []

    with open(filepath, encoding="utf-8") as f:
        reader = csv.reader(f, delimiter="\t")

        for i, row in enumerate(reader, start=1):
            if len(row) < 15:
                continue

            iso_code = row[8].strip().upper()
            if iso_code not in ALLOWED_COUNTRY_CODES:
                skipped_wrong_country += 1
                continue

            city_name = row[1].strip()
            if not city_name:
                skipped_error += 1
                continue

            lat = float(row[4])
            lng = float(row[5])

            country_name = country_code_map.get(iso_code)
            if not country_name:
                skipped_no_country += 1
                continue

            lookup_key = city_name.lower()
            existing_docname = existing_cities.get(lookup_key)

            if existing_docname:
                frappe.db.set_value(
                    "City",
                    existing_docname,
                    {"latitude": lat, "longitude": lng},
                    update_modified=False,
                )
                frappe.db.commit()  # commit immediately — never batch this
                updated += 1
            else:
                try:
                    doc = frappe.get_doc({
                        "doctype": "City",
                        "city": city_name,
                        "country": country_name,
                        "latitude": lat,
                        "longitude": lng,
                    })
                    doc.insert(ignore_permissions=True)
                    frappe.db.commit()  # commit immediately — never batch this
                    existing_cities[lookup_key] = doc.name
                    created += 1
                except Exception as e:
                    skipped_error += 1
                    error_log.append(f"{city_name} ({country_name}): {e}")
                    frappe.db.rollback()  # safe now — nothing uncommitted to lose
                    continue

            if i % 500 == 0:
                print(f"...processed {i} rows")

    print(f"Created: {created}")
    print(f"Updated: {updated}")
    print(f"Skipped (outside allowed countries): {skipped_wrong_country}")
    print(f"Skipped (country not found in your Country doctype): {skipped_no_country}")
    print(f"Skipped (error on insert): {skipped_error}")

    if error_log:
        print("\nErrors (review these manually if needed):")
        for entry in error_log[:50]:
            print(f"  - {entry}")
        if len(error_log) > 50:
            print(f"  ...and {len(error_log) - 50} more")