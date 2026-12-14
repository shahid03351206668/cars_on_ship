"""Exchange rates for showing ad prices in the visitor's own currency.

Ads are priced in PKR. The website converts that price for display only, so it needs
today's rates. They are read from a free rates service once every few hours, kept in the
cache, and sent to the website from here: visitors' browsers never call the service, and
nothing about a visitor is sent to it. Money is never moved or booked with these rates.
"""

import frappe
import requests

BASE = "PKR"
SHOWN = ["PKR", "USD", "GBP", "JPY", "EUR"]  # the currencies the website can show
SOURCE = "https://open.er-api.com/v6/latest/" + BASE
FRESH_FOR = 6 * 60 * 60  # fetch again after six hours
KEY = "cos_currency_rates"


def _fetch():
    """Today's rates from the service, or None when it cannot be reached or answers badly."""
    try:
        response = requests.get(SOURCE, timeout=10)
        data = response.json()
        rates = data.get("rates") or {}
        if response.status_code != 200 or data.get("result") != "success":
            return None
        picked = {code: float(rates[code]) for code in SHOWN if rates.get(code)}
        picked[BASE] = 1.0
        if len(picked) < len(SHOWN):
            return None
        return {"base": BASE, "rates": picked, "updated": frappe.utils.now()}
    except Exception as e:
        frappe.log_error(title="Currency rates", message=f"Rates not reachable ({type(e).__name__})")
        return None


@frappe.whitelist(allow_guest=True)
def get_rates():
    """{"base": "PKR", "rates": {"USD": 0.0036, ...}, "updated": ...}: how much of each currency one PKR is worth.

    An empty "rates" means none are known yet, and the website then keeps showing PKR.
    """
    cache = frappe.cache()
    fresh = cache.get_value(KEY)
    if fresh:
        return fresh

    got = _fetch()
    if got:
        cache.set_value(KEY, got, expires_in_sec=FRESH_FOR)
        cache.set_value(KEY + "_last", got)  # kept with no expiry, so a service outage still has rates to show
        return got

    # the service is down: use the last good rates, and look again in a few minutes
    last = cache.get_value(KEY + "_last")
    if last:
        cache.set_value(KEY, last, expires_in_sec=10 * 60)
        return last
    return {"base": BASE, "rates": {}, "updated": None}


def rate_between(from_currency, to_currency):
    """How much of to_currency one unit of from_currency is worth now; None when a rate is not known."""
    if from_currency == to_currency:
        return 1.0
    rates = get_rates().get("rates") or {}
    if not rates.get(from_currency) or not rates.get(to_currency):
        return None
    return rates[to_currency] / rates[from_currency]


def set_price_pkr(doc, method=None):
    """Ad validate: keep price_pkr (the price in PKR) in step, so ads in different currencies sort and filter together."""
    currency = doc.get("currency") or BASE
    price = frappe.utils.flt(doc.get("price"))
    if price < 0:
        frappe.throw("The price cannot be negative.")
    if currency == BASE or not price:
        doc.price_pkr = price
        return
    rate = rate_between(currency, BASE)
    if rate:
        doc.price_pkr = round(price * rate)
    # no rate right now: the old figure stays until the daily refresh below


def refresh_ad_prices():
    """Daily: bring price_pkr of ads listed in another currency up to today's rates."""
    for ad in frappe.get_all("Ad", filters={"currency": ["not in", ["", BASE]]}, fields=["name", "price", "currency"], limit_page_length=0):
        rate = rate_between(ad.currency, BASE)
        if rate:
            frappe.db.set_value("Ad", ad.name, "price_pkr", round(frappe.utils.flt(ad.price) * rate), update_modified=False)


def update_currency_exchange():
    """Daily: today's rate into ERPNext's Currency Exchange, for every currency we hold an account in (Bank UK, Bank
    USA, Bank JPY ...) and for yen (bids are in yen), each against the company currency. Payment Entries and invoices
    in those currencies use these rates. A rate that is already there for today is updated, not doubled."""
    from cars_on_ship.deposits import company_currency

    base = company_currency()
    if not base:
        return
    wanted = set(
        frappe.get_all("Account", filters={"is_group": 0, "disabled": 0, "account_currency": ["not in", ["", base]]}, pluck="account_currency")
    )
    wanted.add("JPY")
    wanted.discard(base)

    frappe.cache().delete_value(KEY)  # a fresh look, not the six-hour copy
    today = frappe.utils.nowdate()
    for code in sorted(wanted):
        rate = rate_between(code, base)
        if not rate:
            frappe.log_error(title="Currency Exchange", message=f"No rate known for {code} to {base}, so it was not updated.")
            continue
        try:
            rate = round(rate, 9)
            filters = {"date": today, "from_currency": code, "to_currency": base}
            name = frappe.db.get_value("Currency Exchange", filters, "name")
            if name:
                frappe.db.set_value("Currency Exchange", name, "exchange_rate", rate)
            else:
                frappe.get_doc({"doctype": "Currency Exchange", **filters, "exchange_rate": rate, "for_buying": 1, "for_selling": 1}).insert(ignore_permissions=True)
        except Exception:
            frappe.log_error(frappe.get_traceback(), f"Currency Exchange {code}")
    frappe.db.commit()


def offer_in_ad_currency(amount, offer_currency, ad_currency, stored=None):
    """An offer, made in the buyer's currency, as it stands in the ad's currency at the latest rate. The amount the
    buyer typed never changes; this figure moves with the exchange rate. `stored` (the last figure saved) is used only
    when no rate is known right now."""
    amount = frappe.utils.flt(amount)
    offer_currency, ad_currency = offer_currency or BASE, ad_currency or BASE
    if offer_currency == ad_currency:
        return amount
    rate = rate_between(offer_currency, ad_currency)
    return round(amount * rate) if rate else (frappe.utils.flt(stored) or amount)


def refresh_offer_amounts():
    """Daily: keep the saved "Amount in Ad Currency" of live offers at the latest rate (the website works it out fresh
    every time it shows one; this keeps the saved figure and its rate in step for reports and the desk)."""
    rows = frappe.db.sql(
        """select o.name, o.amount, o.currency, a.currency as ad_currency
        from `tabOffer` o join `tabAd` a on a.name = o.ad
        where o.status in ('Active', 'On Hold') and IFNULL(o.currency, %(b)s) != IFNULL(a.currency, %(b)s)""",
        {"b": BASE},
        as_dict=True,
    )
    for r in rows:
        rate = rate_between(r.currency or BASE, r.ad_currency or BASE)
        if rate:
            frappe.db.set_value(
                "Offer", r.name, {"rate_to_ad_currency": round(rate, 9), "amount_in_ad_currency": round(frappe.utils.flt(r.amount) * rate)},
                update_modified=False,
            )


def after_migrate():
    """Ads made before currencies existed are PKR: give them a currency and a PKR price."""
    if not frappe.db.has_column("Ad", "currency"):
        return
    frappe.db.sql("update `tabAd` set currency = %s where currency is null or currency = ''", BASE)
    frappe.db.sql("update `tabAd` set price_pkr = price where currency = %s and (price_pkr is null or price_pkr = 0)", BASE)
    if frappe.db.has_column("Offer", "currency"):
        frappe.db.sql("update `tabOffer` set currency = %s where currency is null or currency = ''", BASE)
        frappe.db.sql(
            "update `tabOffer` set amount_in_ad_currency = amount, rate_to_ad_currency = 1 "
            "where (amount_in_ad_currency is null or amount_in_ad_currency = 0)"
        )
    frappe.db.commit()
    try:
        update_currency_exchange()  # so the rates exist at once, not only after the first night
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Currency Exchange after migrate")
