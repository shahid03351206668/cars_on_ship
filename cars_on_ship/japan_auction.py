"""
Live Japanese car-auction data (avto.jp / ajes.com SQL-over-HTTP API).

Rules from the client that this module follows:
  * Lots are NEVER downloaded in bulk or copied into our database. Every list or
    lot a user asks for is requested from the API at that moment.
  * Only lists (makes, models, auction houses), counters, statistics and lots a
    user has already opened are cached.

The API code lives in the "Japanese Auction Setting" single doctype (Password
field `api`; optional Data field `api_server`). It is never written to a log or
sent to the browser. The browser can only call the whitelisted functions below —
it never sends SQL; every value is cleaned before it goes into a query.
"""
import base64
import hashlib
import html
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from urllib.parse import quote
from zoneinfo import ZoneInfo

import frappe
import requests
from frappe.utils import get_datetime

SETTINGS_DOCTYPE = "Japanese Auction Setting"
DEFAULT_SERVER = "78.46.90.228"
TIMEOUT = (4, 15)  # connect, read (seconds)
JST = ZoneInfo("Asia/Tokyo")  # the API's auction dates are Japan time

PORTAL_URL = "http://auc.carsonship.com"  # the client's member site (hosted by the provider), where the Cars catalogue lives
CURRENCY_URL = "http://auc.carsonship.com/currency"  # the client's exchange-rate feed (updated hourly)

PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
FINISHED_RESULTS = ("Sold", "Not Sold", "Sold By Nego")
CANCELLED_RESULTS = ("Cancelled", "removed")

# cache lifetimes (seconds)
LIST_TTL = 60 * 60  # makes / models
OPTIONS_TTL = 30 * 60  # filter options for a make/model
COUNTER_TTL = 30 * 60
CURRENCY_TTL = 60 * 60
STATS_TTL = 6 * 60 * 60  # statistics only change once a day
LOT_TTL = 15 * 60  # a lot a user already opened
PICTURES_TTL = 6 * 60 * 60  # the car picture + auction sheet shown in the results lists
DEFAULT_BID_CLOSE_HOURS = 8  # our bidding closes this many hours before the auction itself (Japanese Auction Setting can change it)

LIST_COLUMNS = (
    "ID,LOT,AUCTION_TYPE,AUCTION_DATE,AUCTION,MARKA_ID,MODEL_ID,MARKA_NAME,MODEL_NAME,YEAR,ENG_V,PW,KUZOV,GRADE,"
    "COLOR,KPP,PRIV,MILEAGE,EQUIP,RATE,START,FINISH,STATUS,TIME,AVG_PRICE,LHDRIVE,IMAGES"
)

SORTS = {
    "date-asc": "auction_date asc,id asc",
    "price-asc": "avg_price asc,id asc",
    "price-desc": "avg_price desc,id asc",
    "year-desc": "year desc,id asc",
    "mileage-asc": "mileage asc,id asc",
}

FUEL = {
    "P": "Petrol",
    "D": "Diesel",
    "E": "Electric",
    "H": "Hybrid",
    "HE": "Hybrid",
    "L": "LPG",
    "C": "CNG",
    "O": "Other",
}

# Sales Statistics grid: the seven grades drawn on the page
STAT_GRADES = ["RA", "R", "6", "5", "4.5", "4", "3.5"]
BAND_LIMITS_KM = [25000, 50000, 75000, 100000, 125000, 150000]  # MIL_ST 1..7


# ─────────────────────────────────────────────────────────────
# Access + low-level API calls
# ─────────────────────────────────────────────────────────────
def _require_access():
    """Only Auction Users and Auctioneers (and the Administrator) may read auction data."""
    frappe.only_for(["Auction User", "Auctioneer"])


def _settings():
    try:
        from cars_on_ship import japan_demo

        demo = japan_demo.is_on()
    except ImportError:  # the testing-data file is optional: without it the real API is always used
        demo = False
    if demo:  # made-up data for testing (site config `japan_auction_demo`); no API code needed
        return {"code": "", "server": "demo", "ip": "127.0.0.1", "demo": True}
    doc = frappe.get_cached_doc(SETTINGS_DOCTYPE)
    code = doc.get_password("api", raise_exception=False)
    if not code:
        frappe.log_error(title="Japanese Auction API", message="Japanese Auction Setting has no API code")
        frappe.throw(_friendly_down())
    server = (doc.get("api_server") or DEFAULT_SERVER).strip()
    ip = frappe.local.request_ip or "127.0.0.1"
    return {"code": code, "server": server, "ip": ip}


def _friendly_down():
    return "The auction service isn't responding right now. Please try again in a minute."


def _http(sql, cfg):
    """One API request. Never logs the URL (it holds the API code)."""
    if cfg.get("demo"):
        from cars_on_ship import japan_demo

        data = japan_demo.query(sql)
        if isinstance(data, dict) and data.get("error"):
            raise _ApiRejected(sql)
        return data
    url ="http://{server}/api/?ip={ip}&json&code={code}&sql={sql}".format(
        server=cfg["server"],
        ip=quote(cfg["ip"], safe=""),
        code=quote(cfg["code"], safe=""),
        sql=quote(sql, safe=""),
    )
    last_error = None
    for _attempt in range(2):
        try:
            res = requests.get(url, timeout=TIMEOUT)
            res.raise_for_status()
            data = res.json()
        except (requests.RequestException, ValueError) as e:
            last_error = type(e).__name__
            continue
        if isinstance(data, dict) and data.get("error"):
            # The API's own message can echo the code, so it is cleaned of the code before it goes to the log.
            raise _ApiRejected(sql, _redact(data.get("error"), cfg["code"]))
        return data
    raise _ApiDown(sql, last_error)


def _redact(message, code):
    """The API's error text without HTML and without the API code (or any start of it, as the API may echo only part)."""
    text = re.sub(r"<[^>]+>", "", str(message or ""))
    code = code or ""
    for n in range(len(code), 2, -1):
        text = re.sub(re.escape(code[:n]), "***", text, flags=re.IGNORECASE)
    return text[:300]


class _ApiRejected(Exception):
    pass


class _ApiDown(Exception):
    pass


def _run(sqls):
    """Runs one or several queries (several run at the same time)."""
    cfg = _settings()
    try:
        if len(sqls) == 1:
            return [_http(sqls[0], cfg)]
        with ThreadPoolExecutor(max_workers=min(len(sqls), 5)) as pool:
            return list(pool.map(lambda s: _http(s, cfg), sqls))
    except _ApiRejected as e:
        # (title first, message second: the title field holds only 140 characters)
        reply = e.args[1] if len(e.args) > 1 else ""
        frappe.log_error(title="Japanese Auction API", message=f"The API said: {reply}\nQuery: {e.args[0]}")
        frappe.throw("We couldn't load that from the auction service. Please try again.")
    except _ApiDown as e:
        frappe.log_error(title="Japanese Auction API", message=f"API unreachable ({e.args[1]}): {e.args[0]}")
        frappe.throw(_friendly_down())


def _cached(key, ttl, build):
    if frappe.conf.get("japan_auction_demo"):
        return build()  # made-up lots change every day (and keep their ids), so a copy kept earlier would show old dates
    cache = frappe.cache()
    key = f"japan_auction:{key}"
    hit = cache.get_value(key)
    if hit is not None:
        return hit
    value = build()
    cache.set_value(key, value, expires_in_sec=ttl)
    return value


# ─────────────────────────────────────────────────────────────
# Safe SQL pieces (values from the browser are cleaned, never trusted)
# ─────────────────────────────────────────────────────────────
_UNSAFE = re.compile(r"[^\w\s\-./()+&,#;]", re.UNICODE)


def _text(value):
    """Some API text (colours, grades…) holds encoded characters such as &#65408; — turn them into real characters."""
    return html.unescape(str(value if value is not None else "")).strip()


def _lit(value):
    return "'" + _UNSAFE.sub("", str(value if value is not None else "")).strip()[:64] + "'"


def _int(value, default=None):
    digits = re.sub(r"\D", "", str(value if value is not None else ""))
    return int(digits) if digits else default


def _in(column, values):
    values = [v for v in (values or []) if str(v).strip() != ""][:60]
    if not values:
        return None
    return f"{column} in ({','.join(_lit(v) for v in values)})"


def _now_jst():
    return datetime.now(JST).strftime("%Y-%m-%d %H:%M:%S")


def bid_close_hours():
    """How many hours before an auction starts our own bidding ends (field "Bidding closes (hours before the auction)" on the
    Japanese Auction Setting; 8 when it is empty)."""
    try:
        value = frappe.get_cached_doc(SETTINGS_DOCTYPE).get("bidding_closes_hours_before")
    except Exception:
        value = None
    return DEFAULT_BID_CLOSE_HOURS if value in (None, "") else max(int(value), 0)


def bidding_closes_at(auction_date):
    """The last moment a bid can be placed or changed on our site: `bid_close_hours()` before the auction starts (a naive Japan-time
    datetime), or None when the auction's date is not known."""
    if not auction_date:
        return None
    try:
        start = get_datetime(auction_date)
    except Exception:
        return None
    return start - timedelta(hours=bid_close_hours())


def bidding_closed(auction_date):
    """True once our bidding on a car is over (its time is known and has passed). An unknown date never blocks a bid."""
    closes = bidding_closes_at(auction_date)
    return bool(closes) and datetime.now(JST).replace(tzinfo=None) >= closes


def _parse_filters(raw):
    if isinstance(raw, str):
        try:
            raw = json.loads(raw or "{}")
        except ValueError:
            raw = {}
    return raw if isinstance(raw, dict) else {}


def _text_search(q, has_make=False):
    """The conditions for typed words such as "alto lapin 2008" or "land rover defender".

    - a make (also one of two words, e.g. "land rover") becomes marka_name=…
    - a 4-digit number becomes that year; a 3-digit one ("200") becomes the decade (2000-2009)
    - the other words become ONE pattern on the model name ("alto lapin" → %alto%lapin%), because the auction
      service is only known to accept a single condition per field
    A word that is none of these never removes the other words' results by itself."""
    clauses = []
    words = [x for x in re.split(r"\s+", _UNSAFE.sub(" ", q)) if x][:6]
    if not has_make:
        makes = sorted({m["name"].upper() for m in get_makes()}, key=lambda m: -len(m.split()))
        for make in makes:
            parts = make.split()
            for i in range(len(words) - len(parts) + 1):
                if [x.upper() for x in words[i : i + len(parts)]] == parts:
                    clauses.append(f"marka_name={_lit(make)}")
                    del words[i : i + len(parts)]
                    break
            if clauses:
                break

    rest = []
    for word in words:
        if word.isdigit() and len(word) == 4 and not any(c.startswith("year=") for c in clauses):
            clauses.append(f"year={int(word)}")
        elif word.isdigit() and len(word) == 3 and not any(c.startswith("year") for c in clauses):
            clauses.append(f"year>={int(word) * 10}")
            clauses.append(f"year<={int(word) * 10 + 9}")
        elif not word.isdigit():
            rest.append(_UNSAFE.sub("", word)[:30])
    rest = [x for x in rest if x]
    if rest:
        clauses.append(f"model_name like '%{'%'.join(rest)}%'")
    return clauses


def _where(f, scope="all"):
    w = []
    make = (f.get("make") or "").strip()
    model = (f.get("model") or "").strip()
    if make and make.lower() != "any":
        w.append(f"marka_name={_lit(make)}")
    if model:
        w.append(f"model_name={_lit(model)}")

    lot = _int(f.get("lotNumber"))
    if lot is not None:
        w.append(f"lot={lot}")

    for column, low, high in (
        ("year", "yearFrom", "yearTo"),
        ("mileage", "mileageFrom", "mileageTo"),
        ("eng_v", "ccFrom", "ccTo"),
    ):
        lo, hi = _int(f.get(low)), _int(f.get(high))
        if lo is not None:
            w.append(f"{column}>={lo}")
        if hi is not None:
            w.append(f"{column}<={hi}")

    for column, key in (
        ("kuzov", "chassis"),
        ("rate", "condition"),
        ("auction", "auction"),
        ("color", "colours"),
        ("kpp", "gearbox"),
    ):
        clause = _in(column, f.get(key))
        if clause:
            w.append(clause)

    # "sold" / "not sold" checkboxes
    wanted = f.get("status") or []
    results = []
    if "sold" in wanted:
        results += ["Sold", "Sold By Nego"]
    if "not sold" in wanted:
        results += ["Not Sold"]
    clause = _in("status", results)
    if clause:
        w.append(clause)

    # one auction day picked on the calendar (YYYY-MM-DD, Japan time)
    day = (f.get("date") or "").strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        w.append(f"auction_date>='{day} 00:00:00'")
        w.append(f"auction_date<='{day} 23:59:59'")

    # free text from the header search box: lot number, or "make model words"
    q = (f.get("q") or "").strip()
    if q:
        if re.fullmatch(r"\d{1,9}", q):
            w.append(f"lot={int(q)}")
        else:
            w.extend(_text_search(q, has_make=any(c.startswith("marka_name=") for c in w)))

    now = _now_jst()
    if scope == "new":
        w.append(f"auction_date>'{now}'")
    elif scope == "finished":
        w.append(f"auction_date<='{now}'")
        w.append("status!='Cancelled'")
        w.append("status!='removed'")
    elif scope == "cancelled":
        clause = _in("status", list(CANCELLED_RESULTS))
        w.append(clause)

    return (" where " + " and ".join(w)) if w else ""


# ─────────────────────────────────────────────────────────────
# API row → the lot shape the frontend pages use
# ─────────────────────────────────────────────────────────────
def _resize(url, suffix):
    """Image links only ever change at the very end: `&h=50`, `&w=320` or nothing."""
    return re.sub(r"&(?:h|w)=\d+$", "", url) + suffix


def _photo(url):
    return {"medium": _resize(url, "&w=320"), "big": _resize(url, "")}


def _table(f):
    """Which table a search reads. Lots of earlier days are only in `stats`, so a day picked on the calendar that is before
    today (Japan time) is searched there; everything else is in `main`."""
    day = (f.get("date") or "").strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", day) and day < _now_jst()[:10]:
        return "stats"
    return "main"


def _status(row, now):
    """
    What we can say for sure: the auction's own result (Cancelled / Closed) or,
    without one, whether its start time is still ahead (Upcoming) or has passed
    with no result published yet (Pending).
    """
    result = row.get("STATUS") or ""
    if result in CANCELLED_RESULTS:
        return "Cancelled"
    if result in FINISHED_RESULTS:
        return "Closed"
    date = row.get("AUCTION_DATE") or ""
    if date > now:
        return "Upcoming"
    # a final price, or a day that is long over, means the auction is finished (old rows in `stats` carry no status text)
    if _int(row.get("FINISH"), 0) > 0 or date[:10] < (datetime.strptime(now[:10], "%Y-%m-%d") - timedelta(days=1)).strftime("%Y-%m-%d"):
        return "Closed"
    return "Pending"


def _map_lot(row, detail=False):
    now = _now_jst()
    urls = []
    for u in (row.get("IMAGES") or "").split("#"):
        u = u.strip()
        if u and _resize(u, "") not in [_resize(x, "") for x in urls]:
            urls.append(u)

    auction_type = _int(row.get("AUCTION_TYPE"), 0)
    status = _status(row, now)
    closes = bidding_closes_at(row.get("AUCTION_DATE"))
    sheet = None
    # For non-USS auctions the first picture of a full lot is the auction sheet.
    if detail and auction_type != 1 and len(urls) > 1:
        sheet = _photo(urls[0])
        urls = urls[1:]

    info = row.get("INFO") or ""
    ext = re.search(r"Rate ext:\s*(\w+)", info)
    interior = re.search(r"Rate int:\s*(\w+)", info)
    fuel_code = (row.get("TIME") or "").strip().upper()

    return {
        "lot_id": row.get("ID"),
        "lot_number": _int(row.get("LOT"), 0),
        "auction_type": auction_type,
        "status": status,
        "bid_close": closes.strftime("%Y-%m-%d %H:%M:%S") if closes else "",  # when bidding on OUR site ends (Japan time)
        "bidding_open": status == "Upcoming" and not bidding_closed(row.get("AUCTION_DATE")),
        "result": row.get("STATUS") or "",
        "auction_house": _text(row.get("AUCTION")),
        "auction_town": _text(row.get("AUCTION")),
        "auction_date": row.get("AUCTION_DATE") or "",
        "make_id": _int(row.get("MARKA_ID"), 0),  # the same numbers the catalogue links use (mnf_id / mdl_id)
        "model_id": _int(row.get("MODEL_ID"), 0),
        "make": _text(row.get("MARKA_NAME")),
        "model": _text(row.get("MODEL_NAME")),
        "year": _int(row.get("YEAR"), 0),
        "grade": _text(row.get("GRADE")),
        "equipment": _text(row.get("EQUIP")),
        "rate": row.get("RATE") or "",
        "rate_ext": ext.group(1) if ext else "",
        "interior_rate": interior.group(1) if interior else "",
        "mileage": _int(row.get("MILEAGE"), 0),
        "color": _text(row.get("COLOR")),
        "body": _text(row.get("KUZOV")),
        "chassis_number": _text(row.get("SERIAL")),
        "transmission": _text(row.get("KPP")),
        "fuel": FUEL.get(fuel_code, fuel_code),
        "engine_cc": _int(row.get("ENG_V"), 0),
        "power_hp": row.get("PW") or "",
        "drive": row.get("PRIV") or "",
        "lhdrive": _int(row.get("LHDRIVE"), 0),
        "currency": "JPY",
        "start_price": _int(row.get("START"), 0),
        "estimated_price": _int(row.get("AVG_PRICE"), 0),
        "finish_price": _int(row.get("FINISH"), 0),
        "recent_prices": [_int(x, 0) * 1000 for x in (row.get("AVG_STRING") or "").split(",") if x.strip()],
        "notes": _text(info),
        "photos": [_photo(u) for u in urls],
        "auction_sheet": sheet,
    }


# ─────────────────────────────────────────────────────────────
# Whitelisted endpoints
# ─────────────────────────────────────────────────────────────
def _pictures_for(lot_ids):
    """{lot_id: {"photo": the car's first picture, "second": its second car picture, "sheet": its auction sheet}}, each part None when the lot has none.

    A results list only carries two small thumbnails and, depending on the auction house, they can be [sheet, car] or [car, car].
    The full lot always has the sheet first, so it is looked up (kept for a few hours; several lots are asked at the same time)."""
    cache = frappe.cache()
    out, todo = {}, []
    for i in lot_ids:
        hit = cache.get_value(f"japan_auction:pics2:{i}")
        if not isinstance(hit, dict) or "second" not in hit:  # nothing yet (or an entry of another shape)
            todo.append(i)
        else:
            out[i] = hit
    cfg = _settings()

    def ask(sql):
        # Never frappe.throw here (that would add a message to the reply and the website would show it as an error); a failed
        # lookup just means this lot keeps the thumbnails the list gave, and is tried again next time.
        try:
            return _http(sql, cfg)
        except Exception:
            return None

    for table in ("main", "stats"):  # earlier days live in the statistics table
        if not todo:
            break
        with ThreadPoolExecutor(max_workers=min(len(todo), 5)) as pool:
            results = list(pool.map(lambda i: ask(f"select * from {table} where id={_lit(i)}"), todo))
        still = []
        for i, rows in zip(todo, results):
            if rows is None:  # the lookup failed
                continue
            if not rows:
                still.append(i)
                continue
            lot = _map_lot(rows[0], detail=True)
            photos = lot["photos"]
            pics = {"photo": photos[0] if photos else None, "second": photos[1] if len(photos) > 1 else None, "sheet": lot["auction_sheet"]}
            cache.set_value(f"japan_auction:pics2:{i}", pics, expires_in_sec=PICTURES_TTL)
            out[i] = pics
        todo = still
    return out


def _with_pictures(lots):
    """Every row of a results list shows the car's first picture and next to it the auction sheet. A lot without a sheet shows its second
    car picture there instead (a lot with only one picture shows just that one)."""
    need = [l["lot_id"] for l in lots if l.get("auction_type") != 1 and l.get("lot_id")]
    if not need:
        return lots
    log = getattr(frappe.local, "message_log", None)
    messages = len(log) if log is not None else 0
    try:
        pics = _pictures_for(need[:60])
        for l in lots:
            p = pics.get(l.get("lot_id"))
            if p and p.get("photo"):
                l["photos"] = [p["photo"]] + ([p["second"]] if p.get("second") and not p.get("sheet") else [])
                l["auction_sheet"] = p.get("sheet")
    except Exception:
        # the pictures are an extra: a problem here must never stop the list itself
        frappe.log_error(title="Japanese Auction list pictures", message=frappe.get_traceback())
    if log is not None:
        del log[messages:]  # a message here would be shown to the person as an error
    return lots


@frappe.whitelist()
def get_makes():
    """Every make that has lots right now, with the number of lots."""
    _require_access()

    def build():
        rows = _run(["select marka_name,count(*) from main group by marka_name order by marka_name"])[0]
        return [
            {"name": r["MARKA_NAME"], "count": _int(r.get("TAG1"), 0)}
            for r in rows
            if (r.get("MARKA_NAME") or "").strip()
        ]

    return _cached("makes", LIST_TTL, build)


@frappe.whitelist()
def get_models(make):
    _require_access()

    def build():
        sql = f"select model_name,count(*) from main where marka_name={_lit(make)} group by model_name order by model_name"
        rows = _run([sql])[0]
        return [
            {"name": r["MODEL_NAME"], "count": _int(r.get("TAG1"), 0)}
            for r in rows
            if (r.get("MODEL_NAME") or "").strip()
        ]

    return _cached(f"models:{(make or '').upper()}", LIST_TTL, build)


@frappe.whitelist()
def get_search_options(make=None, model=None):
    """Values for the Requirements checkboxes, for the chosen make/model."""
    _require_access()
    make = (make or "").strip()
    model = (model or "").strip()
    if make.lower() == "any":
        make = ""

    def build():
        where = []
        if make:
            where.append(f"marka_name={_lit(make)}")
        if model:
            where.append(f"model_name={_lit(model)}")
        clause = (" where " + " and ".join(where)) if where else ""

        sqls = [
            f"select rate,count(*) from main{clause} group by rate",
            f"select color,count(*) from main{clause} group by color",
            f"select kpp,count(*) from main{clause} group by kpp",
            "select auction,count(*) from main group by auction order by auction",
        ]
        if make:  # without a make there would be thousands of chassis codes
            sqls.append(f"select kuzov,count(*) from main{clause} group by kuzov order by kuzov")
        results = _run(sqls)
        rates, colours, gearboxes, auctions = results[:4]
        chassis = results[4] if make else []

        def top(rows, key, limit):
            rows = [r for r in rows if (r.get(key) or "").strip()]
            rows.sort(key=lambda r: -_int(r.get("TAG1"), 0))
            return [r[key] for r in rows[:limit]]

        return {
            "chassis": [
                {"value": r["KUZOV"], "label": _text(r["KUZOV"]), "count": _int(r.get("TAG1"), 0)}
                for r in chassis
                if (r.get("KUZOV") or "").strip()
            ][:400],
            "conditions": sorted(top(rates, "RATE", 40), key=lambda v: (-(_float(v) or 0), v)),
            "colours": sorted(
                [{"value": c, "label": _text(c)} for c in top(colours, "COLOR", 60)],
                key=lambda c: c["label"].lower(),
            ),
            "gearboxes": sorted(
                [{"value": g, "label": _text(g)} for g in top(gearboxes, "KPP", 20)],
                key=lambda g: g["label"],
            ),
            "auctions": [r["AUCTION"] for r in auctions if (r.get("AUCTION") or "").strip()],
        }

    return _cached(f"options:{make.upper()}|{model.upper()}", OPTIONS_TTL, build)


def _float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


@frappe.whitelist()
def search_lots(filters=None, scope="all", sort="date-asc", page=1, page_size=PAGE_SIZE):
    """One page of lots for a search. Asked for fresh every time (never cached)."""
    _require_access()
    f = _parse_filters(filters)
    scope = scope if scope in ("all", "new", "finished", "cancelled") else "all"
    order = SORTS.get(sort, SORTS["date-asc"])
    size = min(max(_int(page_size, PAGE_SIZE) or PAGE_SIZE, 1), MAX_PAGE_SIZE)
    page = max(_int(page, 1) or 1, 1)
    where = _where(f, scope)
    table = _table(f)

    rows, count = _run(
        [
            f"select {LIST_COLUMNS} from {table}{where} order by {order} limit {(page - 1) * size},{size}",
            f"select count(*) from {table}{where}",
        ]
    )
    return {
        "lots": _with_pictures([_map_lot(r) for r in rows]),
        "total": _int((count[0] if count else {}).get("TAG0"), 0),
        "page": page,
        "page_size": size,
    }


@frappe.whitelist()
def search_sold_lots(page=1, page_size=PAGE_SIZE, make=None, model=None, year_from=None, year_to=None):
    """The Sales Statistics page: cars that were sold (with the price they sold at), the latest sales first. Read from the
    `stats` table, which holds the past sales. Optionally narrowed by make, model and a range of years."""
    _require_access()
    size = min(max(_int(page_size, PAGE_SIZE) or PAGE_SIZE, 1), MAX_PAGE_SIZE)
    page = max(_int(page, 1) or 1, 1)
    conditions = [_in("status", ["Sold", "Sold By Nego"]), "finish>0"]
    make = (make or "").strip()
    model = (model or "").strip()
    if make and make.lower() != "any":
        conditions.append(f"marka_name={_lit(make)}")
    if model:
        conditions.append(f"model_name={_lit(model)}")
    y_from, y_to = _int(year_from, 0), _int(year_to, 0)  # ints only, so they are safe to put in the query
    if y_from:
        conditions.append(f"year>={y_from}")
    if y_to:
        conditions.append(f"year<={y_to}")
    where = " where " + " and ".join(conditions)
    rows, count = _run(
        [
            f"select * from stats{where} order by auction_date desc,id asc limit {(page - 1) * size},{size}",
            f"select count(*) from stats{where}",
        ]
    )
    return {
        "lots": _with_pictures([_map_lot(r) for r in rows]),
        "total": _int((count[0] if count else {}).get("TAG0"), 0),
        "page": page,
        "page_size": size,
    }


@frappe.whitelist()
def get_lots_by_ids(lot_ids=None):
    """The lots (as in a results list) a user already holds: their bids and favourites. Asked live, in the given order."""
    _require_access()
    if isinstance(lot_ids, str):
        try:
            lot_ids = json.loads(lot_ids or "[]")
        except ValueError:
            lot_ids = []
    return _with_pictures(lots_by_ids(lot_ids))


def lots_by_ids(lot_ids):
    """The same lookup without the access check, for server code that is already allowed (e.g. the Auctioneer's lists)."""
    ids = []
    for i in lot_ids or []:
        i = str(i).strip()
        if re.fullmatch(r"[A-Za-z0-9]{6,24}", i) and i not in ids:
            ids.append(i)
    ids = ids[:60]
    if not ids:
        return []

    # one lookup per lot, the same way a lot page finds it (an "id in (...)" list finds nothing)
    lots = {}
    for table, columns in (("main", LIST_COLUMNS), ("stats", "*")):  # earlier days live in the statistics table
        todo = [i for i in ids if i not in lots]
        if not todo:
            break
        for rows in _run([f"select {columns} from {table} where id={_lit(i)}" for i in todo]):
            for r in rows:
                lot = _map_lot(r)
                lots[lot["lot_id"]] = lot
    return [lots[i] for i in ids if i in lots]


@frappe.whitelist()
def get_tab_counts(filters=None):
    """How many lots each tab of the results would hold for the current search."""
    _require_access()
    f = _parse_filters(filters)
    scopes = ["all", "new", "finished", "cancelled"]
    table = _table(f)
    results = _run([f"select count(*) from {table}{_where(f, s)}" for s in scopes])
    return {s: _int((r[0] if r else {}).get("TAG0"), 0) for s, r in zip(scopes, results)}


@frappe.whitelist()
def get_lot(lot_id):
    """Full details of one lot (every picture, the auction sheet). Cached once opened."""
    _require_access()
    lot_id = (lot_id or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{6,24}", lot_id):
        frappe.throw("That lot could not be found.")

    def build():
        rows = _run([f"select * from main where id={_lit(lot_id)}"])[0]
        if not rows:  # lots from earlier days live in the statistics table
            rows = _run([f"select * from stats where id={_lit(lot_id)}"])[0]
        if not rows:
            frappe.throw("That lot could not be found. It may no longer be on sale.")
        return _map_lot(rows[0], detail=True)

    lot = _cached(f"lot:{lot_id}", LOT_TTL, build)
    # The status depends on the time, so work it out again each time it's opened.
    lot["status"] = _status({"STATUS": lot["result"], "AUCTION_DATE": lot["auction_date"]}, _now_jst())
    lot["bidding_open"] = lot["status"] == "Upcoming" and not bidding_closed(lot["auction_date"])
    return lot


@frappe.whitelist()
def get_lot_image(lot_id, which="sheet"):
    """One picture of a lot as a file ("sheet" = the auction sheet, 0, 1, 2... = the photos, original size).

    The pictures live on the auction service's servers, which do not let a web page read them directly, so the
    Post Car page fetches them through here. Only a link that belongs to the lot itself is ever fetched."""
    lot = get_lot(lot_id)
    if str(which) == "sheet":
        photo = lot.get("auction_sheet")
    else:
        photos = lot.get("photos") or []
        index = _int(which, -1)
        photo = photos[index] if 0 <= index < len(photos) else None
    if not photo:
        frappe.throw("That picture could not be found.")

    url = photo["big"]
    if url.startswith("/api/method/cars_on_ship.japan_demo.image"):  # a made-up lot: build the picture here
        from urllib.parse import parse_qs, urlparse

        from cars_on_ship import japan_demo

        q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
        return japan_demo.image(q.get("t", ""), q.get("s", ""), q.get("k", "1"))
    try:
        res = requests.get(url, timeout=TIMEOUT)
        res.raise_for_status()
    except requests.RequestException:
        frappe.throw("That picture could not be loaded.")
    content_type = (res.headers.get("Content-Type") or "image/jpeg").split(";")[0].strip()
    if not content_type.startswith("image/"):
        frappe.throw("That picture could not be loaded.")
    frappe.response["type"] = "binary"
    frappe.response["filename"] = "lot-" + str(which) + "." + (content_type.split("/")[-1].replace("jpeg", "jpg"))
    frappe.response["filecontent"] = res.content
    frappe.response["content_type"] = content_type


@frappe.whitelist()
def get_previous_listings(lot_id):
    """Earlier listings of the same car (it was offered before and not sold, or sold on).

    The auction service has no vehicle number we can rely on (the chassis number is mostly empty), so a car is
    recognised by its chassis number when the lot has one, else by make, model, chassis code, year, engine size and
    exactly the same mileage. Lots from earlier days live in the statistics table.
    """
    _require_access()
    lot = get_lot(lot_id)
    date = lot["auction_date"]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}", date or ""):
        return []

    if lot["chassis_number"]:
        same = [f"serial={_lit(lot['chassis_number'])}"]
    elif lot["mileage"] and lot["body"] and lot["make_id"] and lot["model_id"] and lot["year"]:
        same = [
            f"marka_id={_int(lot['make_id'], 0)}",
            f"model_id={_int(lot['model_id'], 0)}",
            f"kuzov={_lit(lot['body'])}",
            f"year={_int(lot['year'], 0)}",
            f"eng_v={_int(lot['engine_cc'], 0)}",
            f"mileage={_int(lot['mileage'], 0)}",
        ]
    else:
        return []  # not enough to tell this car from the others of its kind

    where = " where " + " and ".join(same + [f"id!={_lit(lot['lot_id'])}", f"auction_date<'{date}'"])
    found = {}
    for rows in _run([f"select * from {table}{where} order by auction_date desc limit 0,20" for table in ("main", "stats")]):
        for r in rows:
            found.setdefault(r.get("ID"), _map_lot(r))
    return sorted(found.values(), key=lambda l: l["auction_date"], reverse=True)[:20]


# ─────────────────────────────────────────────────────────────
# Seller's Add Car lookup: one car found by auction house + auction date + lot number
# ─────────────────────────────────────────────────────────────
# The chassis number is mostly empty in the API, and a lot number alone repeats at every auction house on every day, so
# the three together are what point to exactly one car.
SELLER_ROLES = ["Sales User", "Auction User", "Auctioneer"]


def _require_seller_access():
    frappe.only_for(SELLER_ROLES)


@frappe.whitelist()
def get_auction_houses():
    """The auction houses a seller can pick in Add Car (cached; the same list the Auction User's filter uses)."""
    _require_seller_access()

    def build():
        rows = _run(["select auction,count(*) from main group by auction order by auction"])[0]
        return [r["AUCTION"] for r in rows if (r.get("AUCTION") or "").strip()]

    return _cached("auction_houses", LIST_TTL, build)


def lookup_lot(auction_house, auction_date, lot_number):
    """The one lot (full details, as `_map_lot`) with this auction house, auction day (YYYY-MM-DD, Japan time) and lot
    number, or None when there is none. Earlier days are searched in the statistics table."""
    house = (auction_house or "").strip()
    day = (auction_date or "").strip()[:10]
    lot = _int(lot_number)
    if not house or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day) or lot is None:
        frappe.throw("Enter the auction house, the auction date and the lot number.")
    where = f"auction={_lit(house)} and lot={lot} and auction_date>='{day} 00:00:00' and auction_date<='{day} 23:59:59'"
    for rows in _run([f"select * from {table} where {where}" for table in ("main", "stats")]):
        if rows:
            return _map_lot(rows[0], detail=True)
    return None


@frappe.whitelist()
def find_car(auction_house=None, auction_date=None, lot_number=None):
    """Add Car: the car that matches exactly this auction house, date and lot number, shaped for filling the form.
    `has_auction_sheet` says whether the API holds this lot's auction sheet (USS lots never carry one)."""
    _require_seller_access()
    lot = lookup_lot(auction_house, auction_date, lot_number)
    if not lot:
        frappe.throw("No car matches that auction house, date and lot number. Please check them and try again.")
    sheet = lot.get("auction_sheet") or {}
    return {
        "lot_id": lot["lot_id"],
        "auction_house": lot["auction_house"],
        "auction_date": lot["auction_date"],
        "lot_number": lot["lot_number"],
        "make": lot["make"],
        "model": lot["model"],
        "year": lot["year"],
        "grade": lot["grade"],
        "mileage": lot["mileage"],
        "colour": lot["color"],
        "body": lot["body"],
        "chassis_number": lot["chassis_number"],
        "transmission": lot["transmission"],
        "fuel": lot["fuel"],
        "engine_cc": lot["engine_cc"],
        "drive": lot["drive"],
        "has_auction_sheet": bool(sheet),
        "auction_sheet": sheet.get("medium") or "",
    }


@frappe.whitelist()
def get_counters():
    """The three numbers on the Auction dashboard cards."""
    _require_access()

    def build():
        live, past = _run(["select count(*) from main", "select count(*) from stats"])
        try:
            latest = _run(["select max(auction_date) from stats"])[0][0].get("TAG0") or ""
        except Exception:  # noqa: BLE001 — the date is only a caption
            frappe.clear_messages()
            latest = ""
        past_date = latest[:10] or (datetime.now(JST) - timedelta(days=1)).strftime("%Y-%m-%d")
        y, m, d = past_date.split("-")
        return {
            "japaneseAuctionVehicles": _int(live[0].get("TAG0"), 0),
            "pastAuctionVehicles": _int(past[0].get("TAG0"), 0),
            "pastAuctionsDate": f"{d}.{m}.{y}",
        }

    return _cached("counters", COUNTER_TTL, build)


def catalogue_cookie():
    """The provider's auto-login cookie value for the member account kept in the settings doctype.

    Only the server ever uses it (it contains a hash of the password), it never goes to the browser.
    The account (catalogue_user, catalogue_password, catalogue_user_id) is a member account, not the admin.
    """
    doc = frappe.get_cached_doc(SETTINGS_DOCTYPE)
    user = (doc.get("catalogue_user") or "").strip()
    password = doc.get_password("catalogue_password", raise_exception=False)
    user_id = str(doc.get("catalogue_user_id") or "").strip()
    if not (user and password and re.fullmatch(r"\d{1,12}", user_id)):
        frappe.throw("The catalogue is not set up yet.")
    token = f"{user}:{hashlib.md5(password.encode('utf-8')).hexdigest()}:{user_id}::"
    return base64.b64encode(token.encode("utf-8")).decode("ascii")


@frappe.whitelist()
def get_currency():
    """
    The client's exchange-rate feed, passed through as numbers. Its `jpy2usd` is
    how many yen make one US dollar. Anything the feed doesn't have (for example
    the Pakistani rupee) is simply absent, and the pages show "-" for it.
    """
    _require_access()
    cache = frappe.cache()
    key = "japan_auction:currency"
    hit = cache.get_value(key)
    if hit:
        return hit

    url = (frappe.get_cached_doc(SETTINGS_DOCTYPE).get("currency_url") or CURRENCY_URL).strip()
    try:
        res = requests.get(url, timeout=TIMEOUT)
        res.raise_for_status()
        raw = res.json()
    except (requests.RequestException, ValueError):
        frappe.log_error(title="Japanese Auction API", message=f"Currency feed not reachable: {url}")
        return {}  # not cached, so the next request tries again
    if not isinstance(raw, dict):
        return {}
    data = {k: (v if k == "date" else _float(v)) for k, v in raw.items() if v is not None}
    cache.set_value(key, data, expires_in_sec=CURRENCY_TTL)
    return data


@frappe.whitelist()
def get_sales_stats(make, model, year=None, rate=None, mileage=None):
    """
    Average sold prices for a make + model: one row per year (left table) and,
    for the chosen year, a grade × mileage-band grid (the Sales Statistics tab).
    """
    _require_access()
    base = f"marka_name={_lit(make)} and model_name={_lit(model)} and finish>0"
    year = _int(year)

    def build():
        years_rows = _run([f"select year,count(*),avg(finish) from stats where {base} group by year order by year desc"])[0]
        years = [
            {"year": str(_int(r.get("YEAR"), 0)), "count": _int(r.get("TAG1"), 0), "avg": round(_float(r.get("TAG2")) or 0)}
            for r in years_rows
        ]
        years.sort(key=lambda y: -int(y["year"]))

        known = [int(y["year"]) for y in years if int(y["year"]) > 0]
        chosen = year if year in known else (known[0] if known else None)

        grid = []
        if chosen is not None:
            grid = _run(
                [
                    f"select rate,mil_st,count(*),avg(finish) from stats where {base} and year={chosen} group by rate,mil_st"
                ]
            )[0]
        return {"years": years, "chosen": chosen, "grid": grid}

    raw = _cached(f"stats:{(make or '').upper()}|{(model or '').upper()}|{year or ''}", STATS_TTL, build)

    # build the 7 grade rows × 7 mileage bands
    cells = {}
    for r in raw["grid"]:
        grade, band = (r.get("RATE") or "").strip(), _int(r.get("MIL_ST"), 0)
        if grade in STAT_GRADES and 1 <= band <= 7:
            cells[(grade, band)] = (_int(r.get("TAG2"), 0), _float(r.get("TAG3")) or 0)
    most = max([n for n, _ in cells.values()] or [1])

    def bar(n):
        return max(3, round(n / most * 70))

    conditions = []
    for grade in STAT_GRADES:
        row, total_n, total_sum = [], 0, 0.0
        for band in range(1, 8):
            n, avg = cells.get((grade, band), (0, 0))
            row.append([round(avg), bar(n)] if n else None)
            total_n += n
            total_sum += n * avg
        conditions.append(
            {
                "grade": grade,
                "cells": row,
                "avg": [round(total_sum / total_n), bar(total_n // 3 or 1)] if total_n else None,
            }
        )

    km = _int(mileage)
    band = None
    if km is not None:
        band = 1 + sum(1 for limit in BAND_LIMITS_KM if km >= limit)

    return {
        "selectedYear": str(raw["chosen"]) if raw["chosen"] is not None else "",
        "selectedCondition": rate if rate in STAT_GRADES else "",
        "selectedBand": band,
        "ranges": ["0-25", "25-50", "50-75", "75-100", "100-125", "125-150", ">150"],
        "years": [[y["year"], y["avg"], y["count"]] for y in raw["years"]],
        "conditions": conditions,
    }


# ─────────────────────────────────────────────────────────────
# Run on the server to check every kind of query this module sends:
#   bench --site <your-site> execute cars_on_ship.japan_auction.selftest
# ─────────────────────────────────────────────────────────────
def selftest():
    cfg = _settings()
    probes = {
        "count main": "select count(*) from main",
        "makes": "select marka_name,count(*) from main group by marka_name order by marka_name",
        "search + in + order + limit": (
            f"select {LIST_COLUMNS} from main where marka_name='TOYOTA' and year>=2018 "
            "and kpp in ('FA','AT') order by auction_date asc,id asc limit 0,3"
        ),
        "like": "select model_name from main where model_name like '%COR%' group by model_name",
        "not equal": "select count(*) from main where status!='Cancelled' and status!='removed'",
        "date compare": f"select count(*) from main where auction_date>'{_now_jst()}'",
        "stats by year": "select year,count(*),avg(finish) from stats where marka_name='SUZUKI' and model_name='SWIFT' and finish>0 group by year order by year desc",
        "stats max date": "select max(auction_date) from stats",
        "lot by id (stats fallback)": "select id from stats limit 1",
    }
    for name, sql in probes.items():
        try:
            data = _http(sql, cfg)
            print(f"OK    {name}: {str(data)[:110]}")
        except (_ApiRejected, _ApiDown) as e:
            print(f"FAIL  {name}: {type(e).__name__}  ::  {sql[:120]}")

    try:
        rates = requests.get(CURRENCY_URL, timeout=TIMEOUT).json()
        print(f"OK    currency feed: {str(rates)[:110]}")
    except (requests.RequestException, ValueError) as e:
        print(f"FAIL  currency feed: {type(e).__name__}")
