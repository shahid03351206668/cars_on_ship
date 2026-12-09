"""The provider's Cars catalogue, read on the server and shown in our own design.

The catalogue is a members-only web page of the provider's site (no API for it). Our
server signs in with the member account kept in the settings doctype and reads one page
only when a user opens a lot's catalogue tab; results are cached for a day.
"""

import re

import frappe
import requests

from cars_on_ship import japan_auction as ja
from cars_on_ship.catalogue_parse import parse_models, parse_spec

TTL = 24 * 60 * 60  # the catalogue changes rarely


def _get(path):
    """(HTTP status, page text, final address) of a page, read with the member account's sign-in.

    The provider's auto-login is the cookie "ajuser" plus one call to /login?ajuser=... that
    activates it (its own example does the same), so both are done in one session.
    Nothing secret is ever logged or returned.
    """
    value = ja.catalogue_cookie()
    host = ja.PORTAL_URL.split("//", 1)[-1]
    session = requests.Session()
    session.headers["User-Agent"] = "Mozilla/5.0"
    session.cookies.set("ajuser", value, domain=host)

    error = ""
    for _ in range(2):
        try:
            session.get(f"{ja.PORTAL_URL}/login", params={"ajuser": value}, timeout=20)
            response = session.get(f"{ja.PORTAL_URL}/{path}", timeout=20)
            return response.status_code, response.content.decode("cp1251", errors="replace"), response.url.split("?")[0]
        except requests.RequestException as e:
            error = type(e).__name__
    frappe.log_error(title="Cars catalogue", message=f"Catalogue page not reachable ({error}): {path}")
    frappe.throw("The catalogue can't be reached right now. Please try again later.")


def _readable(status, text):
    # the catalogue's own table headers: the login page has none (it always carries a hidden login form, so that is no sign)
    return status == 200 and "header_ca" in text


def _fetch(path):
    status, text, _ = _get(path)
    if not _readable(status, text):
        frappe.log_error(title="Cars catalogue", message=f"Catalogue page not readable (HTTP {status}, {len(text)} characters): {path}")
        frappe.throw("The catalogue can't be opened right now. Please try again later.")
    return text


def _number(value):
    value = str(value or "").strip()
    if not re.fullmatch(r"\d{1,10}", value):
        frappe.throw("That catalogue entry could not be found.")
    return value


def _photo(url):
    """Catalogue pictures are on the same public picture server as the auction photos."""
    return ja._photo(url) if url and re.match(r"https?://", url) else None


def _start(period):
    """'2024.11~' -> 2024.83 (the year and month a release starts)"""
    m = re.match(r"\s*(\d{4})\.(\d+)", period or "")
    return int(m.group(1)) + (int(m.group(2)) - 1) / 12 if m else None


def _drive_kinds(text):
    """{'FF', '4WD' ...} from 'FF,FULLTIME4WD', 'PARTTIME4WD', 'Full-time 4WD', 'FR' ... (a lot may name several)"""
    t = re.sub(r"[^A-Z0-9,]", "", str(text or "").upper())
    kinds = set()
    for part in t.split(","):
        if "4WD" in part or part in ("4X4", "AWD"):
            kinds.add("4WD")
        elif part in ("FF", "FR", "RR", "MR"):
            kinds.add(part)
    return kinds


def _drive_fits(lot_drive, catalogue_drive):
    a, b = _drive_kinds(lot_drive), _drive_kinds(catalogue_drive)
    return not a or not b or bool(a & b)


def _gear_kind(code):
    """'AT' (automatic, CVT included) or 'MT' (manual) from the auction's code (FAT, IAT, FA, 5F, MT ...) or the catalogue's (4AT, 5MT, CVT)."""
    c = re.sub(r"\s", "", str(code or "").upper())
    if not c:
        return None
    if "CVT" in c:
        return "AT"
    if "MT" in c or re.fullmatch(r"F?\d|\dF?", c):
        return "MT"
    if "AT" in c or c in ("FA", "IA", "CA", "A"):
        return "AT"
    return None


def _gear_fits(lot_code, catalogue_gearbox):
    a, b = _gear_kind(lot_code), _gear_kind(catalogue_gearbox)
    return a is None or b is None or a == b


def _engine_fits(lot_cc, catalogue_litres):
    try:
        return abs(float(lot_cc) - float(catalogue_litres) * 1000) <= 60
    except (TypeError, ValueError):
        return True  # one of them is unknown


def _models(make_id, model_id):
    return ja._cached(
        f"catalogue:models:{make_id}:{model_id}",
        TTL,
        lambda: parse_models(_fetch(f"catalog?mnf_id={make_id}&mdl_id={model_id}")),
    )


@frappe.whitelist()
def get_catalogue_models(make_id, model_id, kuzov="", year=0, grade="", drive="", cc=0, transmission=""):
    """All modifications of the lot's make and model, with the ones that fit the lot marked and one picked."""
    ja._require_access()
    make_id, model_id = _number(make_id), _number(model_id)
    data = _models(make_id, model_id)

    code = re.sub(r"[^A-Z0-9]", "", str(kuzov or "").upper())
    year = ja._int(year, 0)
    words = set(re.findall(r"[A-Z0-9]+", str(grade or "").upper()))

    # a release only gives its start (2012.6~); it lasts until the next newer release starts
    starts = sorted({s for s in (_start(r["period"]) for r in data["releases"]) if s is not None})

    options = []
    for release in data["releases"]:
        start = _start(release["period"])
        newer = next((s for s in starts if start is not None and s > start), None)
        in_period = (
            not year
            or start is None
            or (int(start) <= year and (newer is None or year <= int(newer)))
        )
        for row in release["rows"]:
            options.append(
                {
                    **row,
                    "period": release["period"],
                    "photo": _photo(release["photo"]),
                    "in_period": in_period,
                    "matched": bool(code and row["chassis_code"] == code),
                }
            )

    # the chassis code decides; then narrow step by step with what the auction says about the car,
    # but never down to nothing (a registration year can differ a little from the release)
    def narrow(rows, keep):
        return [o for o in rows if keep(o)] or rows

    matched = [o for o in options if o["matched"]]
    matched = narrow(matched, lambda o: o["in_period"])
    matched = narrow(matched, lambda o: _drive_fits(drive, o["drive"]))
    matched = narrow(matched, lambda o: _engine_fits(cc, o["volume"]))
    matched = narrow(matched, lambda o: o["modification"].upper() in words)  # the trim named in the grade (JC, RS, X ...)
    matched = narrow(matched, lambda o: _gear_fits(transmission, o["gearbox"]))  # automatic or manual
    keep = {o["id"] for o in matched}
    for o in options:
        o["matched"] = o["id"] in keep
        del o["in_period"]
    selected = matched[0]["id"] if matched else None
    return {"make": data["make"], "model": data["model"], "options": options, "selected": selected}


@frappe.whitelist()
def get_catalogue_spec(catalog_id):
    """The specification tables of one modification."""
    ja._require_access()
    catalog_id = _number(catalog_id)
    spec = ja._cached(f"catalogue:spec:{catalog_id}", TTL, lambda: parse_spec(_fetch(f"catalog-{catalog_id}")))
    return {
        **spec,
        "id": catalog_id,
        "photos": [p for p in (_photo(u) for u in spec["photos"]) if p],
    }


def selftest():
    """bench --site <site> execute cars_on_ship.catalogue.selftest  (sign-in + both page types)"""
    status, text, final = _get("catalog?mnf_id=9&mdl_id=785")
    if not _readable(status, text):
        visible = re.sub(r"\s+", " ", re.sub(r"<script.*?</script>|<style.*?</style>|<[^>]*>", " ", text, flags=re.S)).strip()
        return {
            "result": "NOT SIGNED IN / NOT READABLE",
            "http status": status,
            "final address": final,
            "member login form shown": "Member login" in text,
            "page size": len(text),
            "page starts with": visible[:200],
        }
    models = parse_models(text)
    rows = [r for rel in models["releases"] for r in rel["rows"]]
    spec = parse_spec(_fetch(f"catalog-{rows[0]['id']}"))
    return {
        "models page": f"{models['make']} {models['model']}: {len(models['releases'])} releases, {len(rows)} modifications",
        "spec page": f"{spec['modification']}: sections {[s['title'] for s in spec['sections']]}",
        "photos": len(spec["photos"]),
        "colours": len(spec["colours"]),
    }
