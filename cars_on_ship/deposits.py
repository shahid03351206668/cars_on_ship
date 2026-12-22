"""Wallet deposits: the online (card) payment and the manual deposit accounts.

- Online: the person pays on Stripe. When Stripe tells us the payment went through (the webhook in stripe.py), a
  Payment Entry is made for that person's Customer with Mode of Payment "Credit Card" (`record_online_deposit`).
  It is made once per Stripe payment (the Stripe payment id is the Payment Entry's reference), so Stripe sending the
  same message twice cannot credit anyone twice.
- Manual: the accounts people transfer to are the Modes of Payment ticked "custom_website". Their title, account
  number and IBAN are custom_title, custom_account and custom_iban (`payment_options`).
"""

import math

import frappe
from frappe.utils import flt, nowdate

from cars_on_ship.customers import ensure_customer, get_customer

ONLINE_MODE = "Credit Card"  # Mode of Payment used for every card payment
PURPOSE = "wallet_deposit"  # marks Stripe payments that are wallet deposits
# Stripe amounts are in the smallest unit; these currencies have no cents.
ZERO_DECIMAL = {"bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf"}


def _company():
    return (
        frappe.defaults.get_user_default("Company")
        or frappe.db.get_single_value("Global Defaults", "default_company")
        or frappe.db.get_value("Company", {}, "name")
    )


def company_currency():
    company = _company()
    return frappe.get_cached_value("Company", company, "default_currency") if company else None


# The currency of a user's wallet follows the country on their profile (see wallet_currency).
COUNTRY_CURRENCY = {"Pakistan": "PKR", "United Kingdom": "GBP", "United States": "USD", "Japan": "JPY"}
EURO_COUNTRIES = {
    "Austria", "Belgium", "Cyprus", "Germany", "Estonia", "Spain", "Finland", "France", "Greece", "Croatia", "Ireland",
    "Italy", "Lithuania", "Luxembourg", "Latvia", "Malta", "Netherlands", "Portugal", "Slovenia", "Slovakia",
}


def _profile_country(user):
    """The country on the user's profile (Auction User Profile for an Auction User, Saler Profile for a Seller, Buyer
    Profile for a Buyer only)."""
    for doctype in ("Auction User Profile", "Saler Profile", "Buyer Profile"):
        if frappe.get_meta(doctype).has_field("country"):
            country = frappe.db.get_value(doctype, {"user": user}, "country")
            if country:
                return country
    return None


def profile_currency(user):
    """The currency of the country on the user's profile (UK: GBP, USA: USD, Japan: JPY, euro countries: EUR,
    Pakistan: PKR), as long as a rate for it is known; otherwise the company currency."""
    base = company_currency()
    country = _profile_country(user)
    code = COUNTRY_CURRENCY.get(country) or ("EUR" if country in EURO_COUNTRIES else None)
    if not code or code == base or not _rate_to_company(code, base):
        return base
    return code


def wallet_currency(user):
    """The currency the user sees their wallet in: their profile currency (see profile_currency).

    The wallet itself keeps every currency the person paid in as it is (see _balances); this is the currency the
    total is shown and counted in, converted at the latest rate. Off until the site config key
    `cos_wallet_own_currency` is set to 1: then it is the company currency for everyone, as before."""
    if not frappe.conf.get("cos_wallet_own_currency"):
        return company_currency()
    return profile_currency(user)


def wallet_account(currency):
    """The receivable account that holds the wallet money paid in `currency` ("Debtors GBP" ...). The company
    currency uses the ordinary receivable account. A foreign one is created once, under the company's receivables."""
    company, base = _company(), company_currency()
    default = frappe.get_cached_value("Company", company, "default_receivable_account")
    if currency == base:
        return default
    account = frappe.db.get_value(
        "Account",
        {"company": company, "account_type": "Receivable", "account_currency": currency, "is_group": 0, "disabled": 0},
        "name",
    )
    if account:
        return account
    doc = frappe.get_doc(
        {
            "doctype": "Account",
            "account_name": f"Debtors {currency}",
            "parent_account": frappe.db.get_value("Account", default, "parent_account"),
            "company": company,
            "account_type": "Receivable",
            "account_currency": currency,
            "is_group": 0,
        }
    )
    doc.flags.ignore_permissions = True
    doc.insert()
    return doc.name


def _live_yen_rate(base):
    """1 yen in `base` from a free public rate service (nothing about our users is sent). The first service that answers
    is used. Returns 0 when none does."""
    try:
        import requests
    except ImportError:
        return 0

    code = base.lower()
    services = (
        ("https://open.er-api.com/v6/latest/JPY", lambda d: (d.get("rates") or {}).get(base)),
        ("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/jpy.json", lambda d: (d.get("jpy") or {}).get(code)),
    )
    for url, pick in services:
        try:
            res = requests.get(url, timeout=5)
            res.raise_for_status()
            rate = flt(pick(res.json()))
            if rate > 0:
                return rate
        except Exception:
            frappe.log_error(frappe.get_traceback(), "Yen exchange rate")
    return 0


def yen_rate():
    """What 1 Japanese yen is worth in the company currency; None when no rate can be found.

    Taken live from a public rate service, kept for an hour so this public call never waits on a lookup. If the service
    cannot be reached, ERPNext's own rate (Currency Exchange) is used, then the last live rate we saw (kept for a week).
    Nothing is ever guessed."""
    base = company_currency()
    if not base:
        return None
    if base == "JPY":
        return 1
    key = f"cos_jpy_rate_{base}"
    cached = frappe.cache().get_value(key)
    if cached:
        return cached
    if frappe.cache().get_value(f"{key}_failed"):
        return None  # the lookup just failed: do not make every visitor wait for it again
    rate = _live_yen_rate(base)
    if rate:
        frappe.cache().set_value(f"{key}_last", rate, expires_in_sec=7 * 24 * 3600)
    else:
        try:
            from erpnext.setup.utils import get_exchange_rate

            rate = flt(get_exchange_rate("JPY", base, nowdate()))
        except Exception:
            rate = 0
        rate = rate or flt(frappe.cache().get_value(f"{key}_last"))
    if rate:
        frappe.cache().set_value(key, rate, expires_in_sec=3600)
    else:
        frappe.cache().set_value(f"{key}_failed", 1, expires_in_sec=60)
    return rate or None


COUNTRIES_FIELD = "custom_countries"  # on Mode of Payment: the countries it is shown to (made by setup below)


def setup():
    """after_migrate: the "Countries" field on Mode of Payment, so each account can be shown only to people of some
    countries (Bank USA to Americans, Easy Paisa to Pakistanis ...). Empty means every country."""
    if frappe.get_meta("Mode of Payment").has_field(COUNTRIES_FIELD):
        return
    from frappe.custom.doctype.custom_field.custom_field import create_custom_field

    meta = frappe.get_meta("Mode of Payment")
    create_custom_field(
        "Mode of Payment",
        {
            "fieldname": COUNTRIES_FIELD,
            "label": "Shown To Countries",
            "fieldtype": "Small Text",
            "insert_after": "custom_website" if meta.has_field("custom_website") else "enabled",
            "description": "One country per line, as named in the Country list. \"Eurozone\" adds all the euro countries. "
            "Leave empty to show this account to everyone.",
        },
    )
    frappe.clear_cache(doctype="Mode of Payment")


def _shown_to(countries, country):
    """True when a Mode of Payment with this "Shown To Countries" text is for someone of `country`. An empty list is for
    everyone; a person with no country on their profile only sees the accounts that are for everyone."""
    wanted = set()
    for line in (countries or "").replace(",", "\n").splitlines():
        name = line.strip()
        if not name:
            continue
        if name.lower() == "eurozone":
            wanted |= {c.lower() for c in EURO_COUNTRIES}
        else:
            wanted.add(name.lower())
    return not wanted or (country or "").strip().lower() in wanted


@frappe.whitelist(allow_guest=True)
def payment_options():
    """The currency money is booked in, and the accounts shown on the website (Mode of Payment ticked
    "custom_website"). Nothing else about a Mode of Payment is sent out."""
    meta = frappe.get_meta("Mode of Payment")
    fields = [f for f in ("custom_title", "custom_account", "custom_iban", COUNTRIES_FIELD) if meta.has_field(f)]
    country = _profile_country(frappe.session.user) if frappe.session.user != "Guest" else None
    modes = []
    if meta.has_field("custom_website"):
        rows = frappe.get_all(
            "Mode of Payment",
            filters={"enabled": 1, "custom_website": 1},
            fields=["name", *fields],
            order_by="creation asc",
        )
        for r in rows:
            if not _shown_to(r.get(COUNTRIES_FIELD), country):
                continue
            modes.append(
                {
                    "name": r.name,
                    "title": r.get("custom_title") or "",
                    "account": r.get("custom_account") or "",
                    "iban": r.get("custom_iban") or "",
                    # the currency the person enters for this account: the account's own (yen for Bank JPY ...); until
                    # cos_wallet_own_currency is on, the company currency, as the amount is still taken in it
                    "currency": _mode_currency(r.name) if frappe.conf.get("cos_wallet_own_currency") else (company_currency() or ""),
                    "account_currency": _mode_currency(r.name),  # the account's own currency, always
                }
            )
    # a signed-in user sees the wallet's currency and what a yen is worth in it; anyone else the company currency
    currency, jpy = company_currency() or "", yen_rate()
    if frappe.session.user != "Guest":
        currency = wallet_currency(frappe.session.user) or currency
        if currency != company_currency():
            per_unit = _rate_to_company(currency, company_currency())
            jpy = (flt(jpy) / per_unit) if jpy and per_unit else None
    return {"currency": currency, "jpy_rate": jpy, "modes": modes}


def _balances(customer):
    """What the Customer has paid in and not yet used, per currency, each in its own currency: {"GBP": 20, "JPY": 2082}.
    Sum of credit - debit of the Customer's GL Entries in the account currency, so a pound deposit stays pounds and
    a yen deposit stays yen. Only submitted Payment Entries count (drafts and cancelled entries have no ledger effect)."""
    if not customer:
        return {}
    rows = frappe.db.sql(
        """select account_currency as currency,
               coalesce(sum(credit_in_account_currency), 0) - coalesce(sum(debit_in_account_currency), 0) as amount
        from `tabGL Entry`
        where party_type = 'Customer' and party = %s and is_cancelled = 0 and company = %s
        group by account_currency""",
        (customer, _company()),
        as_dict=True,
    )
    return {r.currency: flt(r.amount) for r in rows if flt(r.amount)}


def convert(amount, from_currency, to_currency):
    """`amount` of one currency in another at the latest rate (through the company currency); 0 when a rate is missing."""
    if from_currency == to_currency or not amount:
        return flt(amount)
    base = company_currency()
    a, b = _rate_to_company(from_currency, base), _rate_to_company(to_currency, base)
    return flt(amount) * a / b if a and b else 0


def _ledger_gl_currency(customer):
    """The currency of the Customer's existing ledger entries (ERPNext allows one currency per customer), or None."""
    return frappe.db.get_value(
        "GL Entry", {"party_type": "Customer", "party": customer, "is_cancelled": 0, "company": _company()}, "account_currency"
    )


def ledger_currency(customer):
    """The currency of the Customer's wallet ledger. ERPNext keeps ONE currency per customer, so a customer that already has
    entries keeps theirs. A new customer's wallet is in yen (bids and invoices are in yen); until cos_wallet_own_currency
    is on it is the company currency, as it always was."""
    return _ledger_gl_currency(customer) or ("JPY" if frappe.conf.get("cos_wallet_own_currency") else company_currency())


def ledger_account(customer):
    """The receivable account of the Customer's wallet ledger ("Debtors JPY" for a yen wallet)."""
    currency = ledger_currency(customer)
    if currency == company_currency():
        from erpnext.accounts.party import get_party_account

        return get_party_account("Customer", customer, _company())
    return wallet_account(currency)


def _places(code):
    return 0 if code.lower() in ZERO_DECIMAL else 2


def _rate_on(currency, base, date):
    """What 1 `currency` was worth in the company currency on `date` (the Currency Exchange rate of that day, kept by the
    daily update), or today's when that day has none."""
    if currency == base:
        return 1
    try:
        from erpnext.setup.utils import get_exchange_rate

        rate = flt(get_exchange_rate(currency, base, date))
    except Exception:
        rate = 0
    return rate or _rate_to_company(currency, base)


def _deposit_native(row, native, base):
    """A submitted deposit in the user's currency at the rate of the day it was made (so it never moves)."""
    to = (row.paid_to_account_currency or base).upper()
    if to == native:
        return flt(row.received_amount)
    rate_native = _rate_on(native, base, row.posting_date)
    return flt(row.received_amount) * _rate_on(to, base, row.posting_date) / rate_native if rate_native else 0


def _static_native(customer, native):
    """(wallet balance in `native`, yen balance) for a yen wallet, the pound / dollar ... figure being what the customer
    paid, not what the yen are worth today: every deposit keeps its own rate, and spent yen are taken from the oldest
    deposit first. None when this does not apply (a wallet in another currency, or the user's currency is yen)."""
    base = company_currency()
    if native == "JPY" or ledger_currency(customer) != "JPY":
        return None
    balance_yen = _balances(customer).get("JPY", 0)
    rows = frappe.get_all(
        "Payment Entry",
        filters={"party_type": "Customer", "party": customer, "payment_type": "Receive", "docstatus": 1},
        fields=["posting_date", "paid_amount", "received_amount", "paid_to_account_currency"],
        order_by="posting_date asc, creation asc",
        limit_page_length=0,
    )
    deposits, total_in = [], 0
    for r in rows:
        nat = _deposit_native(r, native, base)
        if not nat:
            return None  # a rate is missing: the caller falls back to today's rate
        deposits.append((flt(r.paid_amount), nat))
        total_in += flt(r.paid_amount)
    spent = max(total_in - balance_yen, 0)
    total, remaining = 0, 0
    for yen, nat in deposits:
        take = min(spent, yen)
        spent -= take
        left = yen - take
        if yen:
            total += nat * left / yen
            remaining += left
    total += convert(max(balance_yen - remaining, 0), "JPY", native)  # yen that came from somewhere else: today's rate
    return total, balance_yen


def _balance(customer, currency=None):
    """The wallet's total in `currency` (the company currency when not given): every currency held, converted at the
    latest rate, so it moves a little with the exchange rate (20 GBP plus 2,082 JPY is about 30 GBP today)."""
    currency = currency or company_currency()
    return sum(convert(amount, code, currency) for code, amount in _balances(customer).items())




BID_DOCTYPE = "COS Auction Bid"
HOLD_STATUSES = ("Pending", "Placed in Japan", "Won", "Negotiation")
COMPETING = ("Pending", "Placed in Japan", "Underbid")  # bids still fighting for the car


def hold_for(status, bid_amount, rate=0, fresh=False):
    """What a bid holds in the wallet, in YEN: (held amount, 0).

    A bid is in yen and so is its hold: MIN_BID_SHARE of the bid, whatever the exchange rates do afterwards. The wallet
    (which may be in pounds, rupees ...) counts that yen amount at the latest rate when it works out what is free. The
    second value and the two arguments after `bid_amount` are only kept so older callers still work."""
    if status not in HOLD_STATUSES:
        return 0, 0
    return math.ceil(flt(bid_amount) * MIN_BID_SHARE), 0


PRICE_CURRENCIES = ("PKR", "USD", "JPY")  # what the lot page can show a price in


def _live_yen_rates():
    """{code: what 1 yen is worth} for PRICE_CURRENCIES from a free public rate service (nothing about our users is
    sent). The first service that answers is used; codes it lacks are simply missing."""
    try:
        import requests
    except ImportError:
        return {}
    services = (
        ("https://open.er-api.com/v6/latest/JPY", lambda d: d.get("rates") or {}),
        ("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/jpy.json", lambda d: {k.upper(): v for k, v in (d.get("jpy") or {}).items()}),
    )
    for url, pick in services:
        try:
            res = requests.get(url, timeout=5)
            res.raise_for_status()
            rates = pick(res.json())
            out = {c: flt(rates.get(c)) for c in PRICE_CURRENCIES if c != "JPY" and flt(rates.get(c)) > 0}
            if out:
                return out
        except Exception:
            frappe.log_error(frappe.get_traceback(), "Yen exchange rates")
    return {}


@frappe.whitelist()
def get_yen_rates():
    """What 1 yen is worth in PKR, USD and JPY, for the price switch on a lot's page. Kept for an hour (the last good
    set for a week, used if the service cannot be reached). Missing currencies are left out, so the page shows "-"."""
    if frappe.session.user == "Guest":
        frappe.throw("Please log in.", frappe.PermissionError)
    key = "cos_jpy_rates"
    rates = frappe.cache().get_value(key)
    if not rates and not frappe.cache().get_value(f"{key}_failed"):
        rates = _live_yen_rates()
        if rates:
            frappe.cache().set_value(key, rates, expires_in_sec=3600)
            frappe.cache().set_value(f"{key}_last", rates, expires_in_sec=7 * 24 * 3600)
        else:
            frappe.cache().set_value(f"{key}_failed", 1, expires_in_sec=60)
            rates = frappe.cache().get_value(f"{key}_last") or {}
    return {"rates": {"JPY": 1, **(rates or {})}}


def _need_rate():
    rate = flt(yen_rate())
    if not rate:
        frappe.throw("Bidding is not available right now because the yen exchange rate is not set. Please try again later.")
    return rate


def _hold(user, skip_lot=None):
    """Money held for the user's bids, as saved on the bids (the bids on `skip_lot` are left out, because that is
    the car being bid on or changed)."""
    filters = {"user": user, "held_amount": [">", 0]}
    if skip_lot:
        filters["lot_id"] = ["!=", skip_lot]
    rows = frappe.get_all(BID_DOCTYPE, filters=filters, fields=["name", "held_amount"], limit_page_length=0)
    # a bid that already has an invoice holds nothing any more: its share went into that invoice's Advances, and the
    # invoice is already taken out of the wallet balance (counting it again would take the money out twice)
    invoiced = set()
    if rows and frappe.get_meta("Sales Invoice").has_field("custom_cos_auction_bid"):
        invoiced = set(frappe.get_all("Sales Invoice", filters={"custom_cos_auction_bid": ["in", [r.name for r in rows]], "docstatus": ["<", 2]}, pluck="custom_cos_auction_bid", limit_page_length=0))
    from cars_on_ship import auction_verification  # the fee of an ad's auction sheet verification is held (and kept) the same way

    # the bids hold yen; everything else in the wallet is counted in the company currency
    yen = sum(flt(r.held_amount) for r in rows if r.name not in invoiced)
    return convert(yen, "JPY", company_currency()) + auction_verification.held_fees(user)


def _rank(row):
    return (-flt(row.bid_amount), str(row.creation))  # highest first; the earlier bid wins a tie


def bid_requirement(user, bid_amount, lot_id=None):
    """What a bid of `bid_amount` on this car needs from the wallet.

    Only the highest bid holds money, so a bid that would not be the highest needs nothing (it is Underbid until
    it is raised). A bid that would be the highest needs MIN_BID_SHARE of itself to be free: balance minus what
    the user's bids on other cars hold. `shortfall` is how much more must be deposited; `locked` means the top
    bid was already placed in Japan, so the car takes no new bids."""
    balance = _balance(get_customer(user))
    held = _hold(user, lot_id)
    available = balance - held
    top, locked = True, False
    if lot_id:
        rows = frappe.get_all(
            BID_DOCTYPE,
            filters={"lot_id": lot_id, "status": ["in", list(COMPETING)]},
            fields=["name", "user", "bid_amount", "status", "creation"],
            limit_page_length=0,
        )
        rows.sort(key=_rank)
        locked = bool(rows) and rows[0].status == "Placed in Japan"
        others = [r for r in rows if r.user != user]
        mine = next((r for r in rows if r.user == user), None)
        if others:
            best = others[0]
            amount = flt(bid_amount)
            top = amount > flt(best.bid_amount) or (
                amount == flt(best.bid_amount) and mine is not None and str(mine.creation) < str(best.creation)
            )
    rate = _need_rate()
    required = math.ceil(convert(math.ceil(flt(bid_amount) * MIN_BID_SHARE), "JPY", company_currency())) if top else 0  # 20% of the bid, in yen, at today's rate
    return {
        "rate": rate,
        "balance": balance,
        "held": held,
        "available": available,
        "required": required,
        "shortfall": max(0, math.ceil(required - available)) if required else 0,
        "top": top,
        "locked": locked,
    }


@frappe.whitelist()
def get_wallet(bid_amount=None, lot_id=None):
    """The logged-in user's wallet: balance (from the ledger), what live bids hold, their deposits, and, when
    `bid_amount` is given, what that bid needs."""
    user = frappe.session.user
    if user == "Guest":
        frappe.throw("Please log in.", frappe.PermissionError)
    customer = get_customer(user)
    base, shown = company_currency(), wallet_currency(user)
    # Everything is counted in the company currency (the wallet's currency converted at the latest rate) and shown in the
    # user's currency. A yen wallet is shown in the pounds / dollars ... that were paid in (see _static_native).
    balance = _balance(customer)
    on_hold = _hold(user)
    balance_yen = _balance(customer, "JPY")
    hold_yen = convert(on_hold, base, "JPY")
    static = _static_native(customer, shown) if customer and frappe.conf.get("cos_wallet_own_currency") else None

    def native(x):
        return round(convert(x, base, shown), 2)

    if static and static[1] > 0:
        nat_total = static[0]
        shown_balance = round(nat_total, 2)
        # the part of the hold the deposits cover is shown at their rates; any part they do not cover, at today's rate
        shown_hold = round(nat_total * min(hold_yen, static[1]) / static[1] + convert(max(hold_yen - static[1], 0), "JPY", shown), 2)
    else:
        shown_balance, shown_hold = native(balance), native(on_hold)

    payments = []
    total = 0
    total_yen = 0
    if customer:
        rows = frappe.get_all(
            "Payment Entry",
            filters={"party_type": "Customer", "party": customer, "payment_type": "Receive", "docstatus": ["in", [0, 1]]},
            fields=["name", "posting_date", "paid_amount", "received_amount", "paid_to_account_currency", "docstatus", "mode_of_payment"],
            order_by="posting_date desc, creation desc",
            limit_page_length=100,
        )
        for r in rows:
            code = r.paid_to_account_currency or base
            payments.append(
                {
                    "name": r.name,
                    "date": str(r.posting_date),
                    "amount": flt(r.received_amount),  # what the customer sent, in the currency of the account it went into
                    "currency": code,
                    "mode": r.mode_of_payment or "",
                    "status": "Received" if r.docstatus == 1 else "Pending",
                }
            )
            if r.docstatus == 1:
                total += _deposit_native(r, shown, base)
                total_yen += convert(flt(r.paid_amount), ledger_currency(customer), "JPY")
    out = {
        "currency": shown or "",
        "balance": shown_balance,
        "on_hold": shown_hold,
        "available": max(round(shown_balance - shown_hold, 2), 0),  # never below zero: a hold larger than the money is not a negative balance
        "total_deposits": round(total, 2),
        # the same in yen, exact: the wallet is a yen wallet and bids and invoices are in yen
        "balance_yen": round(balance_yen),
        "on_hold_yen": round(hold_yen),
        "available_yen": max(round(balance_yen - hold_yen), 0),
        "total_deposits_yen": round(total_yen),
        "jpy_rate": round(convert(1, "JPY", shown), 9) if shown else None,  # what 1 yen is worth in `currency` today
        "balances": [{"currency": c, "amount": a} for c, a in _balances(customer).items()],
        "payments": payments,
    }
    if flt(bid_amount) > 0:
        req = bid_requirement(user, bid_amount, lot_id)
        out["bid"] = {k: (native(v) if k in ("balance", "held", "available", "required", "shortfall") else v) for k, v in req.items()}
    return out


@frappe.whitelist()
def get_transactions(limit=100):
    """The logged-in user's wallet history (Seller, Buyer and Auction User share one Customer, so one wallet): every
    ledger entry of their Customer (deposits in, invoices out) plus deposits still waiting to be checked (Pending)."""
    user = frappe.session.user
    if user == "Guest":
        frappe.throw("Please log in.", frappe.PermissionError)
    customer = get_customer(user)
    if not customer:
        return []
    limit = max(1, min(int(limit or 100), 300))

    entries = frappe.db.sql(
        """select posting_date, creation, voucher_type, voucher_no, debit_in_account_currency as debit, credit_in_account_currency as credit, account_currency from `tabGL Entry`
        where party_type = 'Customer' and party = %s and is_cancelled = 0 and company = %s
        order by posting_date desc, creation desc limit %s""",
        (customer, _company(), limit),
        as_dict=True,
    )
    drafts = frappe.get_all(
        "Payment Entry",
        filters={"party_type": "Customer", "party": customer, "payment_type": "Receive", "docstatus": 0},
        fields=["name", "posting_date", "creation", "received_amount", "paid_to_account_currency", "mode_of_payment"],
        limit_page_length=limit,
    )

    sent = {
        r.name: r
        for r in frappe.get_all("Payment Entry", filters={"name": ["in", [e.voucher_no for e in entries if e.voucher_type == "Payment Entry"]]}, fields=["name", "mode_of_payment", "received_amount", "paid_to_account_currency"])
    } if entries else {}
    modes = {k: v.mode_of_payment for k, v in sent.items()}
    ships = {}
    invoice_names = [e.voucher_no for e in entries if e.voucher_type == "Sales Invoice"]
    if invoice_names and frappe.get_meta("Sales Invoice").has_field("custom_cos_auction_bid"):
        for inv in frappe.get_all("Sales Invoice", filters={"name": ["in", invoice_names]}, fields=["name", "custom_cos_auction_bid"]):
            if inv.custom_cos_auction_bid:
                ships[inv.name] = frappe.db.get_value(BID_DOCTYPE, inv.custom_cos_auction_bid, "lot_id") or ""

    out = []
    for e in entries:
        amount = flt(e.credit) - flt(e.debit)
        if e.voucher_type == "Payment Entry":
            text = f"Wallet deposit{' via ' + modes[e.voucher_no] if modes.get(e.voucher_no) else ''}"
        elif e.voucher_type == "Sales Invoice":
            text = f"Invoice {e.voucher_no}"
        else:
            text = e.voucher_type
        currency = e.account_currency or company_currency()
        if e.voucher_type == "Payment Entry" and e.voucher_no in sent:  # a deposit: what the customer actually sent
            amount, currency = flt(sent[e.voucher_no].received_amount), sent[e.voucher_no].paid_to_account_currency or currency
        out.append({
            "id": f"{e.voucher_no}-{e.creation}", "date": str(e.posting_date), "sort": str(e.creation), "transaction_id": e.voucher_no,
            "type": "Credit" if amount >= 0 else "Debit", "description": text, "ship_id": ships.get(e.voucher_no, ""),
            "amount": amount, "currency": currency, "status": "Completed",
        })
    for d in drafts:
        out.append({
            "id": f"{d.name}-draft", "date": str(d.posting_date), "sort": str(d.creation), "transaction_id": d.name, "type": "Credit",
            "description": f"Wallet deposit{' via ' + d.mode_of_payment if d.mode_of_payment else ''} (waiting to be checked)",
            "ship_id": "", "amount": flt(d.received_amount), "currency": d.paid_to_account_currency or company_currency(), "status": "Pending",
        })
    out.sort(key=lambda r: (r["date"], r["sort"]), reverse=True)
    for r in out:
        r.pop("sort")
    return out[:limit]


def _mode_currency(mode):
    """The currency of the account a Mode of Payment pays into (the company currency when it has none)."""
    account = frappe.db.get_value("Mode of Payment Account", {"parent": mode, "company": _company()}, "default_account")
    return ((frappe.db.get_value("Account", account, "account_currency") if account else None) or company_currency() or "").upper()


def _mode_account(mode, company):
    account = frappe.db.get_value("Mode of Payment Account", {"parent": mode, "company": company}, "default_account")
    if not account:
        frappe.throw(
            f"Mode of Payment '{mode}' has no default account for {company}. "
            "Add it in Mode of Payment > Accounts, then the deposit can be recorded."
        )
    return account


def _rate_to_company(currency, base):
    """What 1 `currency` is worth in the company currency: ERPNext's Currency Exchange first (kept fresh by
    currency_rates.update_currency_exchange), then the live rate the website uses. 0 when none is known."""
    if currency == base:
        return 1
    try:
        from erpnext.setup.utils import get_exchange_rate

        rate = flt(get_exchange_rate(currency, base, nowdate()))
    except Exception:
        rate = 0
    if not rate:
        from cars_on_ship.currency_rates import rate_between

        rate = flt(rate_between(currency, base))
    return rate


def create_payment_entry(user, amount, currency, mode, reference, remarks="", submit=True, invoice=None):
    """A Payment Entry (Receive) from the Customer of `user` into the account of `mode`; submitted, or left as a
    Draft when `submit` is False. The money lands in the account of `mode` in that account's own currency (Bank UK in
    GBP, Bank JPY in yen ...) and `amount` is in that currency. The customer's wallet ledger is in one currency (yen
    for a new customer): the amount is converted into it at the rate of the day, and that rate is kept on the entry.
    Returns its name. Safe to call twice with the same `reference`: the first Payment Entry is returned."""
    existing = frappe.db.get_value("Payment Entry", {"reference_no": reference, "docstatus": ["<", 2]}, "name")
    if existing:
        return existing

    customer = get_customer(user) or ensure_customer(
        user, frappe.db.get_value("User", user, "full_name"), user, frappe.db.get_value("User", user, "mobile_no")
    )
    if not customer:
        frappe.throw(f"{user} has no Customer, so the deposit could not be recorded.")

    company = _company()
    base = company_currency()
    amount = flt(amount)
    if amount <= 0:
        frappe.throw("The deposit amount must be more than zero.")

    paid_to = _mode_account(mode, company)
    to_ccy = (frappe.db.get_value("Account", paid_to, "account_currency") or base).upper()
    currency = (currency or to_ccy).upper()
    if currency != to_ccy:
        frappe.throw(f"{mode} receives {to_ccy}; enter the amount in {to_ccy}.")
    # The customer's wallet is one ledger in one currency (yen for a new customer; ERPNext allows one currency per
    # customer). Money paid in another currency (pounds into Bank UK ...) is converted into it at the Currency Exchange
    # rate of the day and stays fixed in that currency from then on.
    paid_from = ledger_account(customer)
    led_ccy = (frappe.db.get_value("Account", paid_from, "account_currency") or base).upper()
    if invoice:  # an invoice is paid from the account it is billed to
        billed_to = frappe.db.get_value("Sales Invoice", invoice, "debit_to")
        if billed_to != paid_from:
            frappe.throw("This invoice is billed to a different wallet account than the one this deposit goes to.")
    rate_to, rate_led = _rate_to_company(to_ccy, base), _rate_to_company(led_ccy, base)
    for code, rate in ((to_ccy, rate_to), (led_ccy, rate_led)):
        if not rate:
            frappe.throw(f"There is no exchange rate from {code} to {base}; add one in Currency Exchange.")
    received = amount  # in the currency of the bank account
    value = flt(received * rate_to, 2)  # worth, in the company currency
    paid = received if led_ccy == to_ccy else flt(value / rate_led, _places(led_ccy))  # credited to the wallet
    if paid <= 0:
        frappe.throw("The deposit amount is too small.")
    note = remarks
    if led_ccy != to_ccy:
        note = f"{remarks} ({to_ccy} {received:,.2f} converted to {led_ccy} {paid:,.2f})".strip()
    amount = paid  # from here on `amount` is what the wallet is credited, in the wallet's currency

    pe = frappe.new_doc("Payment Entry")
    pe.payment_type = "Receive"
    pe.company = company
    pe.posting_date = nowdate()
    pe.mode_of_payment = mode
    pe.party_type = "Customer"
    pe.party = customer
    pe.paid_from = paid_from
    pe.paid_to = paid_to
    pe.paid_from_account_currency = led_ccy
    pe.paid_to_account_currency = to_ccy
    pe.paid_amount = paid
    pe.received_amount = received
    # both sides are worth the same in the company currency, to the cent
    pe.source_exchange_rate = 1 if led_ccy == base else flt(value / paid, 9)
    pe.target_exchange_rate = 1 if to_ccy == base else flt(value / received, 9)
    pe.reference_no = reference
    pe.reference_date = nowdate()
    pe.remarks = note or "Wallet deposit"
    if invoice:  # the money pays this Sales Invoice once the entry is submitted
        row = frappe.db.get_value("Sales Invoice", invoice, ["grand_total", "outstanding_amount"], as_dict=True)
        pe.append(
            "references",
            {"reference_doctype": "Sales Invoice", "reference_name": invoice, "total_amount": row.grand_total, "outstanding_amount": row.outstanding_amount, "allocated_amount": min(amount, flt(row.outstanding_amount))},
        )
    pe.flags.ignore_permissions = True
    pe.insert()
    if submit:
        pe.submit()
    return pe.name


def record_online_deposit(intent):
    """Called by the Stripe webhook when a payment succeeded. `intent` is Stripe's PaymentIntent. Payments that
    are not wallet deposits are ignored. Returns the Payment Entry name, or None."""
    meta = intent.get("metadata") or {}
    if meta.get("purpose") != PURPOSE or not meta.get("user_email"):
        return None
    currency = (intent.get("currency") or "").lower()
    cents = intent.get("amount_received") or intent.get("amount") or 0
    amount = flt(cents) if currency in ZERO_DECIMAL else flt(cents) / 100
    return create_payment_entry(
        meta["user_email"], amount, currency, ONLINE_MODE, intent["id"], f"Online deposit via Stripe ({intent['id']})"
    )


MIN_BID_SHARE = 0.2  # a bid needs a deposit of at least this share of the bid
MAX_IMAGES = 5  # receipt images per deposit
MAX_OPEN_DRAFTS = 5 # unsubmitted manual deposits one person can have waiting at the same time


@frappe.whitelist()
def submit_manual_deposit(mode=None, amount=None, receipt=None, bid_amount=None, lot_id=None, reference=None, invoice=None, note=None, amount_currency=None):
    """A manual deposit: the person transferred money to one of our accounts. A DRAFT Payment Entry is made for
    their Customer, with the receipt images attached (at least one). Accounts check the account and submit the entry
    themselves; until then nothing is credited. When the deposit is for a bid (`bid_amount`), it must cover what that
    bid still needs in the wallet (see bid_requirement).

    When the deposit is to pay a Sales Invoice (`invoice`), the amount is fixed: what the invoice still needs after the
    wallet money that can be used. The Draft Payment Entry is made against that invoice, and the wallet part is applied to
    the invoice now (see invoicing.apply_wallet). The money has to go to an account in the invoice's currency.

    `amount_currency` says what currency `amount` is in when the caller knows (the verification fee is in the company
    currency); otherwise it is the currency of the account paid into."""
    user = frappe.session.user
    if user == "Guest":
        frappe.throw("Please log in to deposit.", frappe.PermissionError)

    if not mode or mode not in {m["name"] for m in payment_options()["modes"]}:
        frappe.throw("Choose one of the accounts you paid into.")
    # With cos_wallet_own_currency on, the amount is in the currency of the account paid into (yen for Bank JPY, pounds
    # for Bank UK ...). Until then it is in the company currency, as the website still asks.
    base = company_currency()
    mode_currency = (frappe.db.get_value("Account", _mode_account(mode, _company()), "account_currency") or base).upper()
    typed_in = (amount_currency or "").upper() or (mode_currency if frappe.conf.get("cos_wallet_own_currency") else base)

    amount = flt(amount)
    info = None
    if invoice:
        from cars_on_ship import invoicing

        info = invoicing.payable(invoice)
        if mode_currency != info["currency"]:
            frappe.throw(f"This invoice is in {info['currency']}. Please pay it into a {info['currency']} account.")
        typed_in = info["currency"]
        if info["extra"] <= 0:
            frappe.throw("Your wallet already covers this invoice. Use your wallet to pay it.")
        if abs(amount - info["extra"]) > 0.005:
            frappe.throw(f"The amount to pay for this invoice is {info['extra']:,}.")
        amount = info["extra"]
    # the payment's proof is the images; the reference is only a unique tag for the entry unless one is given
    reference = (reference or "").strip()[:140] or f"WEB-{frappe.generate_hash(length=10).upper()}"
    if amount <= 0:
        frappe.throw("Enter the amount you transferred.")
    if flt(bid_amount) > 0:
        needed = bid_requirement(user, bid_amount, lot_id)["shortfall"]  # in the company currency
        if convert(amount, typed_in, base) < needed:
            frappe.throw(f"The deposit must be at least {math.ceil(convert(needed, base, typed_in)):,} {typed_in} for this bid.")
    if isinstance(receipt, str):
        receipt = frappe.parse_json(receipt) if receipt.strip().startswith("[") else [receipt]
    receipts = [str(r).strip() for r in (receipt or []) if str(r).strip()]
    if not receipts:
        frappe.throw("Attach a screenshot or photo of your payment.")
    if len(receipts) > MAX_IMAGES:
        frappe.throw(f"You can attach up to {MAX_IMAGES} images.")
    if any(not r.startswith(("/files/", "/private/files/")) for r in receipts):
        frappe.throw("A receipt image is not valid. Please attach it again.")
    if frappe.db.exists("Payment Entry", {"reference_no": reference, "docstatus": ["<", 2]}):
        frappe.throw("This transaction reference has already been submitted.")

    customer = get_customer(user)
    if customer and frappe.db.count("Payment Entry", {"party": customer, "docstatus": 0}) >= MAX_OPEN_DRAFTS:
        frappe.throw("You already have several deposits waiting to be checked. Please wait until they are confirmed.")

    frappe.db.savepoint("cos_manual_deposit")
    try:
        if typed_in != mode_currency:  # typed in the company currency: the same money in the account's currency
            amount = round(convert(amount, typed_in, mode_currency), 0 if mode_currency.lower() in ZERO_DECIMAL else 2)
        name = create_payment_entry(
            user,
            amount,
            mode_currency,  # booked in the currency of the account paid into
            mode,
            reference,
            f"Manual deposit via {mode}. Check the attached screenshots against the account, then submit."
            + (f" Pays Sales Invoice {invoice}." if invoice else "")
            + (f" {str(note)[:200]}" if note else ""),
            submit=False,
            invoice=invoice,
        )
        for url in receipts:
            _attach(url, name, user)
        if info and info["wallet"] > 0:
            invoicing.apply_wallet(invoice, info["wallet"])
    except Exception:
        frappe.db.rollback(save_point="cos_manual_deposit")
        frappe.log_error(frappe.get_traceback(), "Manual deposit")
        frappe.throw("Your deposit could not be saved right now. Please try again in a little while.")
    return {"name": name}


def _attach(file_url, doc_name, user):
    """Links the image the person uploaded to the Payment Entry (it shows under Attachments)."""
    row = frappe.db.get_value(
        "File", {"file_url": file_url, "owner": user, "attached_to_doctype": ["is", "not set"]}, "name"
    )
    if row:
        frappe.db.set_value(
            "File", row, {"attached_to_doctype": "Payment Entry", "attached_to_name": doc_name}, update_modified=False
        )
        return
    frappe.get_doc(
        {
            "doctype": "File",
            "file_url": file_url,
            "is_private": 1 if file_url.startswith("/private/") else 0,
            "attached_to_doctype": "Payment Entry",
            "attached_to_name": doc_name,
        }
    ).insert(ignore_permissions=True)


@frappe.whitelist()
def create_deposit_session(amount=None, return_path="/auction/wallet/deposit"):
    """Stripe Checkout for a wallet deposit in the company currency. Returns {"url"} to send the person to."""
    import stripe

    user = frappe.session.user
    if user == "Guest":
        frappe.throw("Please log in to deposit.", frappe.PermissionError)
    amount = flt(amount)
    if amount <= 0:
        frappe.throw("Enter an amount to deposit.")
    currency = (company_currency() or "").lower()  # card payments are booked in the company currency
    if not currency:
        frappe.throw("The company currency is not set up.")
    # only come back to a page of this site
    if not str(return_path).startswith("/") or str(return_path).startswith("//"):
        return_path = "/auction/wallet/deposit"

    stripe.api_key = frappe.get_single("Custom Stripe Settings").get_password("secret_key")
    unit = int(round(amount)) if currency in ZERO_DECIMAL else int(round(amount * 100))
    tags = {"purpose": PURPOSE, "user_email": user}
    try:
        session = stripe.checkout.Session.create(
            payment_method_types=["card"],
            line_items=[
                {
                    "price_data": {
                        "currency": currency,
                        "product_data": {"name": "Wallet Top-up"},
                        "unit_amount": unit,
                    },
                    "quantity": 1,
                }
            ],
            mode="payment",
            metadata=tags,
            payment_intent_data={"metadata": tags},  # the webhook receives the payment, so it needs the tags too
            success_url=f"{frappe.utils.get_url()}{return_path}?paid=1",
            cancel_url=f"{frappe.utils.get_url()}{return_path}",
        )
    except Exception as e:
        frappe.log_error(title="Stripe Error", message=str(e))
        frappe.throw("The payment page could not be opened. Please try again.")
    return {"url": session.url}
