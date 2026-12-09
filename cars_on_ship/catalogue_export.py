"""Builds import-ready files of models and variants for the makes already on the site.

Run it on the server (it signs in to the provider's catalogue with the stored member account):

    bench --site <site> execute cars_on_ship.catalogue_export.export
    bench --site <site> execute cars_on_ship.catalogue_export.export --kwargs "{'makes': 'Suzuki,Toyota'}"

For each Make in the site, the models come from the auction service (every model that has lots) and the
variants from the provider's catalogue (one per modification). Nothing is written to the Make, Model or Variant
doctypes: the result is five CSV files, saved as private Files (Desk > File list) and listed in the output.
Anything that already exists on the site is left out, so the files only hold new records.

Import them in this order with Data Import (Insert New Records): Year, Engine Power, Model, Variant.
"""

import csv
import io
import re
import time

import frappe
from frappe.utils.file_manager import save_file

from cars_on_ship import catalogue as cat
from cars_on_ship import japan_auction as ja

PAUSE = 0.25  # seconds between catalogue pages, to be gentle with the provider's site


def _name(value):
    """'LAND CRUISER' -> 'Land Cruiser'; words with a digit or a dash (RAV4, CR-V, GT-R) stay as they are."""
    words = re.sub(r"\s+", " ", str(value or "")).strip().split(" ")
    return " ".join(w if re.search(r"[\d-]", w) else w.capitalize() for w in words)


def _year(period):
    start = cat._start(period)
    return str(int(start)) if start else ""


def _variant(row):
    """A label that tells the modifications of one model apart: trim, chassis code, drive and gearbox."""
    extra = ", ".join(x for x in (row["chassis"], row["drive"], row["gearbox"]) if x)
    return f"{row['modification']} ({extra})" if row["modification"] and extra else (row["modification"] or extra)


def _models_of(make):
    """(make id, model id, model name) for every model of this make that has lots in the auction service."""
    rows = ja._run(
        [f"select marka_id,model_id,model_name from main where marka_name={ja._lit(make)} group by model_name order by model_name"]
    )[0]
    return [(r["MARKA_ID"], r["MODEL_ID"], (r.get("MODEL_NAME") or "").strip()) for r in rows if (r.get("MODEL_NAME") or "").strip()]


def _csv(header, rows):
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return out.getvalue()


def export(makes=None, max_models=0):
    """makes: comma-separated Make names to export (default: every Make on the site); max_models: stop after n models (a test)."""
    wanted = {m.strip().upper() for m in str(makes or "").split(",") if m.strip()}
    site_makes = [m for m in frappe.get_all("Make", pluck="name", order_by="name") if not wanted or m.upper() in wanted]
    api_makes = {m["name"].upper() for m in ja.get_makes()}

    model_rows, variant_rows, skipped = [], [], []
    years, powers, taken = set(), set(), set()
    done = 0

    for make in site_makes:
        if make.upper() not in api_makes:
            skipped.append([make, "", "The auction service has no make with this name"])
            continue
        for make_id, model_id, raw in _models_of(make.upper()):
            if max_models and done >= max_models:
                break
            done += 1
            model = _name(raw)
            if model.upper() in taken or frappe.db.exists("Model", model):
                skipped.append([make, model, "A model with this name already exists (model names are unique across makes)"])
                continue
            try:
                data = cat._models(make_id, model_id)
            except Exception as e:  # the catalogue has no page for it, or it can't be opened right now
                skipped.append([make, model, f"Catalogue: {str(e)[:80]}"])
                continue
            time.sleep(PAUSE)

            found = {}
            for release in data["releases"]:
                year = _year(release["period"])
                for row in release["rows"]:
                    power = f"{row['power']} HP" if row["power"] else ""
                    found[(_variant(row), year, power)] = None
            if not found:
                skipped.append([make, model, "The catalogue lists no variants"])
                continue

            taken.add(model.upper())
            newest = max((y for _, y, _ in found if y), default="")
            model_rows.append([model, make, newest])
            for variant, year, power in sorted(found):
                if frappe.db.exists("Variant", {"model": model, "variant": variant, "year": year}):
                    continue
                variant_rows.append([model, variant, year, power])
                years.add(year)
                powers.add(power)
            if newest:
                years.add(newest)
            print(f"{make} {model}: {len(found)} variants")

    years = sorted(y for y in years if y and not frappe.db.exists("Year", y))
    powers = sorted(p for p in powers if p and not frappe.db.exists("Engine Power", p))

    files = {
        "Year_import.csv": _csv(["Year"], [[y] for y in years]),
        "Engine_Power_import.csv": _csv(["Engine Power"], [[p] for p in powers]),
        "Model_import.csv": _csv(["Model", "Make", "Year"], model_rows),
        "Variant_import.csv": _csv(["Model", "Variant", "Year", "Engine Power"], variant_rows),
        "Skipped_report.csv": _csv(["Make", "Model", "Reason"], skipped),
    }
    for filename, content in files.items():
        doc = save_file(filename, content, None, None, is_private=1)
        print(f"{filename}: {doc.file_url}")
    frappe.db.commit()
    return {
        "years": len(years),
        "engine powers": len(powers),
        "models": len(model_rows),
        "variants": len(variant_rows),
        "skipped": len(skipped),
    }
