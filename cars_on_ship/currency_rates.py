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
