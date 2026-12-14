"""
Made-up Japanese auction data, for testing while the real API is not available.

Turn it on (and off) in the site config, no migrate needed:
    bench --site <your-site> set-config japan_auction_demo 1
    bench --site <your-site> set-config japan_auction_demo 0      (back to the real API)
    bench --site <your-site> clear-cache

When it is on, japan_auction._http() answers every query from a small in-memory SQLite database that has the same tables
(`main`, `stats`) and column names as the real API, so every page, filter, search and statistic works the same way.
The pictures are simple placeholders served by `image()` below. Nothing is written to the site's database.
The dates are always relative to today (Japan time), so there are lots on sale every day.
"""
import html
import random
import sqlite3
import threading
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import frappe

JST = ZoneInfo("Asia/Tokyo")
GRADES = ["RA", "R", "6", "5", "4.5", "4", "3.5", "3"]
GRADE_WEIGHTS = [1, 2, 3, 6, 9, 9, 6, 3]

# make: (make id, [(model, model id, chassis codes, engine sizes, fuel, new price in yen, first year)])
CATALOGUE = {
    "TOYOTA": (1, [("COROLLA", 11, ["ZRE182", "NRE210", "ZWE211"], [1500, 1800], "P", 2300000, 2008), ("PRIUS", 12, ["ZVW30", "ZVW50"], [1800], "H", 2800000, 2009),
                   ("LAND CRUISER", 13, ["URJ202", "GRJ200"], [4600, 4000], "P", 6800000, 2008), ("HIACE", 14, ["TRH200", "GDH201"], [2000, 2700], "P", 3200000, 2008),
                   ("VITZ", 15, ["NSP130", "KSP130"], [1000, 1300], "P", 1500000, 2008)]),
    "HONDA": (2, [("FIT", 21, ["GE6", "GK3", "GP5"], [1300, 1500], "P", 1700000, 2008), ("CIVIC", 22, ["FK7", "FC1"], [1500, 1800], "P", 2900000, 2010),
                  ("N-BOX", 23, ["JF1", "JF3"], [660], "P", 1500000, 2011), ("VEZEL", 24, ["RU1", "RU3"], [1500], "H", 2400000, 2013)]),
    "NISSAN": (3, [("NOTE", 31, ["E12", "E13"], [1200], "P", 1600000, 2012), ("SKYLINE", 32, ["V36", "ZV37"], [2500, 3500], "P", 4200000, 2008),
                   ("X-TRAIL", 33, ["T32", "NT31"], [2000, 2500], "P", 2800000, 2008), ("SERENA", 34, ["C26", "C27"], [2000], "P", 2700000, 2010)]),
    "SUZUKI": (4, [("SWIFT", 41, ["ZC72S", "ZC83S"], [1200], "P", 1500000, 2008), ("ALTO", 42, ["HA36S", "HA25S"], [660], "P", 1000000, 2009),
                   ("JIMNY", 43, ["JB23W", "JB64W"], [660], "P", 1600000, 2008), ("WAGON R", 44, ["MH34S", "MH55S"], [660], "P", 1300000, 2010)]),
    "MAZDA": (5, [("DEMIO", 51, ["DJ3FS", "DE3FS"], [1300, 1500], "P", 1500000, 2008), ("ROADSTER", 52, ["ND5RC", "NCEC"], [1500, 2000], "P", 2900000, 2008),
                  ("CX-5", 53, ["KF2P", "KE2FW"], [2000, 2200], "D", 3000000, 2012)]),
    "MITSUBISHI": (6, [("PAJERO", 61, ["V98W", "V83W"], [3200, 3800], "D", 4300000, 2008), ("OUTLANDER", 62, ["GF7W", "GG2W"], [2000, 2400], "P", 3000000, 2008),
                       ("EK WAGON", 63, ["B11W", "B33W"], [660], "P", 1200000, 2008)]),
    "SUBARU": (7, [("IMPREZA", 71, ["GP7", "GT7"], [1600, 2000], "P", 2200000, 2008), ("FORESTER", 72, ["SJ5", "SK9"], [2000, 2500], "P", 3000000, 2008),
                   ("LEGACY", 73, ["BM9", "BS9"], [2500], "P", 3300000, 2008)]),
    "LEXUS": (8, [("RX", 81, ["AGL10W", "GYL25W"], [2000, 3500], "H", 6000000, 2009), ("IS", 82, ["GSE31", "ASE30"], [2500, 3500], "P", 4500000, 2008)]),
    "BMW": (9, [("3 SERIES", 91, ["8A20", "3D20"], [2000], "P", 5200000, 2008), ("X5", 92, ["KR30", "CV30"], [3000], "D", 9000000, 2008)]),
    "MERCEDES BENZ": (10, [("C CLASS", 101, ["205042", "204049"], [1600, 2000], "P", 5800000, 2008), ("E CLASS", 102, ["213045", "212056"], [2000, 3000], "D", 8000000, 2008)]),
    "AUDI": (11, [("A4", 111, ["8WCVK", "8KCDN"], [2000], "P", 5000000, 2008), ("Q5", 112, ["FYDAXS", "8RCDN"], [2000], "P", 6000000, 2009)]),
    "DAIHATSU": (12, [("TANTO", 121, ["LA600S", "L375S"], [660], "P", 1400000, 2008), ("MIRA", 122, ["L275S", "LA300S"], [660], "P", 1000000, 2008)]),
    "VOLKSWAGEN": (13, [("GOLF", 131, ["AUCJZ", "1KBLG"], [1400, 1200], "P", 3300000, 2008), ("POLO", 132, ["6RCJZ", "AWDKL"], [1200], "P", 2500000, 2010)]),
    "MINI": (14, [("COOPER", 141, ["XM15", "XR15"], [1500, 2000], "P", 3600000, 2008)]),
}

COLOURS = ["WHITE", "BLACK", "SILVER", "GRAY", "RED", "BLUE", "PEARL", "DARK BLUE", "BEIGE", "GREEN"]
GEARBOXES = [("AT", 5), ("IAT", 6), ("FA", 3), ("MT", 1), ("CVT", 3), ("5MT", 1)]
EQUIPMENT = ["AC", "AAC", "PS PW", "AC AAC", "SR", "TV NAVI", "AW"]

# (auction house, auction type): type 1 = the low-quality-photo auctions, type 2 = big photos with an auction sheet
HOUSES = [("USS Tokyo", 1), ("USS HAA Kobe", 1), ("USS Kyushu", 1), ("USS Gunma", 1), ("TAA Yokohama", 2), ("TAA Kinki", 2),
          ("CAA Chubu", 2), ("CAA Tokyo", 2), ("JU Gifu", 2), ("JU Saitama", 2), ("MIRIVE Saitama", 2), ("ARAI Oyama VT", 2), ("AUCNET", 2)]

_lock = threading.Lock()
_db = None
_built_for = None

_COLUMNS = (
    "id TEXT, lot INTEGER, auction_type INTEGER, auction_date TEXT, auction TEXT, marka_id INTEGER, model_id INTEGER, marka_name TEXT, "
    "model_name TEXT, year INTEGER, town TEXT, eng_v INTEGER, pw TEXT, kuzov TEXT, grade TEXT, color TEXT, kpp TEXT, kpp_type INTEGER, "
    "priv TEXT, mileage INTEGER, equip TEXT, rate TEXT, start INTEGER, finish INTEGER, status TEXT, time TEXT, avg_price INTEGER, "
    "avg_string TEXT, lhdrive INTEGER, images TEXT, serial TEXT, info TEXT, mil_st INTEGER"
)
_FIELDS = [c.split()[0] for c in _COLUMNS.split(", ")]


def is_on():
    return bool(frappe.conf.get("japan_auction_demo"))


def _now():
    return datetime.now(JST).replace(tzinfo=None)


def _band(km):
    """The statistics table's mileage band: 0 = unknown, 1..7 = 0-25, 25-50, ... >150 thousand km."""
    if not km:
        return 0
    return 1 + sum(1 for limit in (25000, 50000, 75000, 100000, 125000, 150000) if km >= limit)


def _image(title, sub, kind):
    from urllib.parse import quote

    return f"/api/method/cars_on_ship.japan_demo.image?t={quote(title)}&s={quote(sub)}&k={kind}"


def _make_lot(rng, ids, number, when, finished, auction, auction_type):
    make = rng.choice(list(CATALOGUE))
    make_id, models = CATALOGUE[make]
    model, model_id, codes, ccs, fuel, new_price, first_year = rng.choice(models)
    year = rng.randint(first_year, 2025)
    age = max(_now().year - year, 0)
    mileage = max(int(rng.gauss(age * 9000 + 6000, 14000)), 500)
    if rng.random() < 0.04:
        mileage = 0
    grade = rng.choices(GRADES, GRADE_WEIGHTS)[0]
    grade_factor = {"RA": 0.55, "R": 0.6, "6": 1.12, "5": 1.06, "4.5": 1.0, "4": 0.94, "3.5": 0.86, "3": 0.78}[grade]
    price = new_price * (0.86**age) * (1 - min(mileage, 200000) / 450000) * grade_factor * rng.uniform(0.85, 1.15)
    price = max(int(round(price, -3)), 80000)

    lot_id = "".join(rng.choices("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", k=15))
    while lot_id in ids:
        lot_id = "".join(rng.choices("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", k=15))
    ids.add(lot_id)

    gearbox = rng.choices([g for g, _ in GEARBOXES], [w for _, w in GEARBOXES])[0]
    status, start, finish = "", 0, 0
    if finished:
        roll = rng.random()
        status = "Sold" if roll < 0.6 else "Sold By Nego" if roll < 0.66 else "Not Sold" if roll < 0.97 else "Cancelled"
        start = int(round(price * rng.uniform(0.45, 0.7), -4))
        finish = int(round(price * rng.uniform(0.9, 1.1), -3)) if status in ("Sold", "Sold By Nego") else 0
    elif rng.random() < 0.015:
        status = "Cancelled"

    title = f"{make} {model}"
    sub = f"{year} - {mileage:,} km"
    if auction_type == 1:
        images = _image(title, sub, 1) + "&h=50"
    else:
        images = "#".join([_image(title, f"{auction} lot {number}|Grade {grade}", 0), _image(title, sub, 1), _image(title, sub, 2)])
    recent = ",".join(str(max(int(price * rng.uniform(0.85, 1.15) / 1000), 1)) for _ in range(rng.randint(0, 5)))

    return (
        lot_id, number, auction_type, when.strftime("%Y-%m-%d %H:%M:%S"), auction, make_id, model_id, make, model, year, "",
        rng.choice(ccs), "", rng.choice(codes), rng.choice(["G", "X", "S", "L", "RS", "HYBRID G", "20X"]), rng.choice(COLOURS), gearbox, 1,
        rng.choice(["FF", "FR", "4WD"]), mileage, rng.choice(EQUIPMENT), grade, start, finish, status, fuel,
        int(round(price * 1.02, -3)), recent, 0, images, "", f"Rate ext: {rng.choice('ABB')}, Rate int: {rng.choice('ABC')}", _band(mileage),
    )


def _build():
    """A fresh database: lots on sale from 3 to 8 days from now (`main`), and about 90 days of past sales (`stats`).

    The lots are always far enough ahead that our bidding on them is still open (it closes some hours before the auction,
    8 by default), so bids and changes to bids can be tested without a "Bidding is closed" error at any time of the day."""
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.execute(f"create table main ({_COLUMNS})")
    db.execute(f"create table stats ({_COLUMNS})")
    rng = random.Random(20261201)  # always the same cars, only the dates move with the calendar
    now = _now()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    ids = set()
    marks = ",".join("?" * len(_FIELDS))

    main_rows = []
    for day in range(3, 9):
        for _ in range(250):
            auction, auction_type = rng.choice(HOUSES)
            when = today + timedelta(days=day, hours=rng.randint(9, 15), minutes=rng.choice([0, 10, 20, 30, 40, 50]))
            main_rows.append(_make_lot(rng, ids, rng.randint(1, 4000), when, False, auction, auction_type))
    db.executemany(f"insert into main values ({marks})", main_rows)

    stats_rows = []
    for day in range(1, 91):
        for _ in range(220):
            auction, auction_type = rng.choice(HOUSES)
            when = today - timedelta(days=day) + timedelta(hours=rng.randint(9, 15), minutes=rng.choice([0, 10, 20, 30, 40, 50]))
            stats_rows.append(_make_lot(rng, ids, rng.randint(1, 4000), when, True, auction, auction_type))
    db.executemany(f"insert into stats values ({marks})", stats_rows)

    db.execute("create index i_main_make on main (marka_name, model_name)")
    db.execute("create index i_stats_make on stats (marka_name, model_name, year)")
    db.execute("pragma query_only = on")
    return db


def query(sql):
    """Runs one query the way the real API answers: a list of rows, upper-case column names, every value a string,
    and unnamed columns such as count(*) named TAG<position>. A bad query returns an {"error": ...} like the real one."""
    global _db, _built_for
    with _lock:
        today = _now().strftime("%Y-%m-%d")
        if _db is None or _built_for != today:
            _db, _built_for = _build(), today
        try:
            cursor = _db.execute(sql)
        except sqlite3.Error as e:
            return {"error": f"sql not correct: {e}"}
        names = [("TAG%d" % i if "(" in d[0] else d[0].upper()) for i, d in enumerate(cursor.description or [])]
        out = []
        for row in cursor.fetchall():
            item = {}
            for name, value in zip(names, row):
                item[name] = "" if value is None else ("%.4f" % value if isinstance(value, float) else str(value))
            out.append(item)
        return out


# ── placeholder pictures ─────────────────────────────────────────────────
@frappe.whitelist(allow_guest=True)
def image(t="", s="", k="1"):
    """A simple picture for a made-up lot: a car shape (k = 1, 2) or an auction-sheet page (k = 0)."""
    title = html.escape((t or "")[:40])
    sub = html.escape((s or "")[:60])
    hue = sum(ord(c) for c in (t or "x")) % 360
    if str(k) == "0":
        lines = "".join(f'<rect x="40" y="{150 + i * 36}" width="{520 - (i % 3) * 70}" height="8" rx="4" fill="#d9dde3"/>' for i in range(8))
        body = (
            '<rect width="640" height="480" fill="#fff"/><rect x="14" y="14" width="612" height="452" fill="none" stroke="#9aa1ab"/>'
            f'<text x="40" y="70" font-size="26" font-family="Arial" font-weight="bold" fill="#222">AUCTION SHEET (DEMO)</text>'
            f'<text x="40" y="108" font-size="20" font-family="Arial" fill="#444">{title}</text>'
            f'<text x="40" y="136" font-size="16" font-family="Arial" fill="#777">{sub.replace("|", " - ")}</text>{lines}'
        )
    else:
        shift = 30 if str(k) == "2" else 0
        body = (
            f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl({hue},45%,86%)"/>'
            f'<stop offset="1" stop-color="hsl({hue},35%,70%)"/></linearGradient></defs><rect width="640" height="480" fill="url(#g)"/>'
            f'<rect y="360" width="640" height="120" fill="hsl({hue},15%,55%)"/>'
            f'<g transform="translate({shift} 0)"><path d="M120 330 L160 250 Q175 225 205 225 L420 225 Q450 225 468 250 L520 330 Z" fill="hsl({hue},60%,38%)"/>'
            f'<path d="M185 322 L212 252 L300 252 L300 322 Z M318 322 L318 252 L410 252 L445 322 Z" fill="#dff1fb"/>'
            f'<rect x="100" y="318" width="440" height="50" rx="18" fill="hsl({hue},60%,32%)"/>'
            '<circle cx="190" cy="370" r="38" fill="#222"/><circle cx="190" cy="370" r="16" fill="#bbb"/>'
            '<circle cx="450" cy="370" r="38" fill="#222"/><circle cx="450" cy="370" r="16" fill="#bbb"/></g>'
            f'<text x="24" y="52" font-size="28" font-family="Arial" font-weight="bold" fill="#222">{title}</text>'
            f'<text x="24" y="86" font-size="20" font-family="Arial" fill="#333">{sub}</text>'
            '<text x="616" y="460" font-size="16" font-family="Arial" text-anchor="end" fill="#fff">DEMO PHOTO</text>'
        )
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">{body}</svg>'
    frappe.response["type"] = "binary"
    frappe.response["filename"] = "demo.svg"
    frappe.response["filecontent"] = svg.encode("utf-8")
    frappe.response["content_type"] = "image/svg+xml"
