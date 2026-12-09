"""
Paddle Integration - Server-Side API (ERPNext / Frappe)
=============================================================================
File location:
    /home/frappe/frappe-bench/apps/test_app/test_app/paddle_integration/api.py

Dotted path (used in script.js CONFIG and Paddle's webhook URL):
    test_app.paddle_integration.api.create_transaction
    test_app.paddle_integration.api.paddle_webhook

WHAT THIS DOES
-----------------------------------------------------------------------------
No Product/Price is ever created inside Paddle. Instead:

1. create_transaction()
   Whitelisted method called from the frontend. Reads the Item + Item Price
   docs straight out of ERPNext (item name, description, custom_monthly_rate
   / custom_yearly_rate) and sends them to Paddle as an inline "non-catalog"
   ONE-TIME price on a draft Transaction, for the quantity the customer
   picked on our page. Paddle hands back a transaction_id, which the
   frontend passes to Paddle.js to open checkout.

   IMPORTANT - one-time, not a subscription: the Paddle price object sent
   here deliberately has no "billing_cycle". Including billing_cycle is
   what turns a Paddle price into a recurring subscription (Paddle creates
   a Subscription object and keeps charging the customer on that cadence).
   Omitting it means Paddle treats this purely as a single transaction -
   nothing is scheduled to charge again, ever. "Monthly" / "Yearly" here
   are just two one-time price tiers (e.g. "1 month of access" vs "1 year
   of access"), not billing intervals.
   Docs: https://developer.paddle.com/build/transactions/bill-create-custom-items-prices-products/

2. paddle_webhook()
   Receives Paddle's webhook events. Verifies the HMAC signature, and on
   `transaction.completed` creates (or reuses) a User for the customer and
   inserts the Item Order record, ignoring permissions since this is an
   unauthenticated, signature-verified server-to-server call.

   Quantity and price are read back off Paddle's own completed transaction
   payload, not off the values we originally sent in create_transaction() -
   Paddle Checkout's overlay shows its own Qty stepper by default, so the
   customer can change the quantity after we created the draft transaction
   and before they paid.

   Every stage of this flow is logged (see LOGGING below) specifically so
   that if an Item Order silently fails to appear, it's possible to see
   exactly which stage it died at without guessing.
   Docs: https://developer.paddle.com/webhooks/overview

LOGGING
-----------------------------------------------------------------------------
Two logging channels are used, deliberately overlapping:

  - frappe.logger("paddle_integration") writes to
    logs/paddle_integration.log on disk. This captures the full blow-by-
    blow trace of every webhook (received -> signature check -> event type
    -> validation -> user resolution -> pricing extraction -> insert
    result) even for things that aren't exceptions (e.g. "skipped, this
    transaction was already processed").

  - frappe.log_error(...) writes to the Error Log doctype (visible in the
    desk UI) and is used specifically for things a human needs to notice
    and act on: signature failures, missing custom_data, and full
    tracebacks from a failed Item Order insert.

If an Item Order isn't showing up, check bench's paddle_integration.log
first for the transaction_id in question, then cross-reference the Error
Log if the trace shows an exception.

SETUP REQUIRED
-----------------------------------------------------------------------------
1. Place this file at the path above, plus an empty __init__.py alongside it.
2. Fill in the "Paddle Settings" single doctype:
     - Environment (Sandbox / Live)
     - Client-side Token   (safe to expose in frontend JS)
     - API Key             (SECRET - server only, never expose to frontend)
     - Webhook Secret       (SECRET - used to verify incoming webhooks)
3. In Paddle > Developer Tools > Notifications, add a webhook destination
   pointing to:
     https://<your-site>/api/method/test_app.paddle_integration.api.paddle_webhook
   and subscribe to at least the `transaction.completed` event. You do NOT
   need to subscribe to any subscription.* events - there are no
   subscriptions in this integration.
4. On the "Item Order" DocType, add these custom fields (see
   fixtures/item_order_custom_fields.json alongside this file):
     - quantity               (Int)
     - unit_price             (Currency)
     - paddle_transaction_id  (Data, Unique)  <- required for idempotency
     - phone, company, country, state, city, address  (Data)
   `price` is assumed to already exist on Item Order and is used to store
   the TOTAL amount paid (unit_price * quantity).
"""

import hashlib
import hmac
import json

import frappe
import requests
from frappe import _

logger = frappe.logger("paddle_integration", allow_site=True, file_count=10)

# ---------------------------------------------------------------------------
# CONFIG - adjust these to match your setup
# ---------------------------------------------------------------------------
ITEM_GROUP = "Digital Item"

# Two one-time price tiers on the Item Price doc. Despite the "Monthly" /
# "Yearly" naming (kept for continuity with the existing Item Price
# fields), NEITHER of these results in recurring billing - see the
# create_transaction() docstring above.
PRICE_FIELDS = {
    "Monthly": "custom_monthly_rate",
    "Yearly": "custom_yearly_rate",
}

# DocType where the purchase record is created. This MUST match the
# DocType that actually exists in your site (this was previously set to
# "Digital Item Subscription", which silently created records nobody was
# looking at - Item Order was never populated).
PURCHASE_DOCTYPE = "Item Order"

# Link field on the Purchase DocType pointing to the User.
USER_LINK_FIELD = "user"

MAX_QUANTITY = 99

# Paddle only settles in these currencies - notably, this does NOT include
# PKR (or many other local currencies). If your ERPNext Item Price is in a
# currency Paddle doesn't support, we fall back to DEFAULT_CURRENCY below.
# Paddle still localizes what the buyer actually sees/pays at checkout
# regardless of this setting - this only controls your settlement currency.
PADDLE_SUPPORTED_CURRENCIES = {
    "ARS", "AUD", "BRL", "CAD", "CHF", "CLP", "CNY", "COP", "CZK", "DKK",
    "EUR", "GBP", "HKD", "HUF", "ILS", "INR", "JPY", "KRW", "MXN", "NOK",
    "NZD", "PEN", "PLN", "RUB", "SEK", "SGD", "THB", "TRY", "TWD", "UAH",
    "USD", "VND", "ZAR",
}
DEFAULT_CURRENCY = "USD"


def _resolve_currency(erpnext_currency):
    """Uses the ERPNext Item Price currency only if Paddle actually
    supports it; otherwise falls back to DEFAULT_CURRENCY."""
    currency = (erpnext_currency or "").upper()
    if currency in PADDLE_SUPPORTED_CURRENCIES:
        return currency
    return DEFAULT_CURRENCY


def _clamp_quantity(quantity):
    try:
        quantity = int(quantity)
    except (TypeError, ValueError):
        quantity = 1
    if quantity < 1:
        quantity = 1
    if quantity > MAX_QUANTITY:
        quantity = MAX_QUANTITY
    return quantity


# ---------------------------------------------------------------------------
# SETTINGS / AUTH HELPERS
# ---------------------------------------------------------------------------
def _settings():
    return frappe.get_single("Paddle Settings")


def _api_base():
    settings = _settings()
    return (
        "https://sandbox-api.paddle.com"
        if settings.environment == "Sandbox"
        else "https://api.paddle.com"
    )


def _headers():
    settings = _settings()
    api_key = settings.get_password("api_key")
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


# ---------------------------------------------------------------------------
# 1. CREATE TRANSACTION (non-catalog, one-time, priced from ERPNext)
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True, methods=["POST"])
def create_transaction(
    item_code,
    plan,
    quantity=1,
    customer_name=None,
    customer_email=None,
    customer_phone=None,
    customer_company=None,
    customer_country=None,
    customer_state=None,
    customer_city=None,
    customer_address=None,
):
    """
    Creates a draft Paddle transaction for the given item + plan + quantity,
    with the price/description pulled live from ERPNext. This is a
    ONE-TIME charge - the price object below has no billing_cycle, so
    Paddle will not create a subscription or schedule any future charges.
    Returns the transaction ID for the frontend to hand to Paddle.js.

    Note: `quantity` here only sets the *initial* quantity shown in
    Paddle's checkout overlay. The customer can still change it there via
    Paddle's own Qty stepper - the webhook re-reads the final quantity off
    the completed transaction rather than trusting this value.
    """
    logger.info(
        f"[paddle] create_transaction called - item_code={item_code} plan={plan} "
        f"quantity={quantity} customer_email={customer_email}"
    )

    if plan not in PRICE_FIELDS:
        logger.error(f"[paddle] create_transaction rejected - invalid plan={plan}")
        frappe.throw(_("Invalid subscription plan: {0}").format(plan))

    if not customer_email:
        logger.error("[paddle] create_transaction rejected - missing customer_email")
        frappe.throw(_("Customer email is required."))

    quantity = _clamp_quantity(quantity)

    item = frappe.get_doc("Item", item_code)
    if item.item_group != ITEM_GROUP:
        logger.error(
            f"[paddle] create_transaction rejected - item_code={item_code} "
            f"is in group '{item.item_group}', expected '{ITEM_GROUP}'"
        )
        frappe.throw(_("Item does not belong to the {0} group.").format(ITEM_GROUP))

    price_rows = frappe.get_all(
        "Item Price",
        filters={"item_code": item_code},
        fields=["currency", PRICE_FIELDS[plan]],
        limit_page_length=1,
    )
    if not price_rows:
        logger.error(f"[paddle] create_transaction rejected - no Item Price for {item_code}")
        frappe.throw(_("No pricing found for this item."))

    price_row = price_rows[0]
    amount = price_row.get(PRICE_FIELDS[plan])
    currency = _resolve_currency(price_row.get("currency"))

    if not amount:
        logger.error(
            f"[paddle] create_transaction rejected - price not configured for plan={plan}"
        )
        frappe.throw(_("Price is not configured for the selected plan."))

    # Paddle expects amounts in the smallest currency unit (e.g. cents),
    # passed as a string. This is the UNIT price - Paddle multiplies by
    # quantity itself.
    unit_amount = str(int(round(float(amount) * 100)))

    payload = {
        "items": [
            {
                "quantity": quantity,
                "price": {
                    "description": f"{item.item_name} - {plan} (one-time)",
                    "name": f"{item.item_name} ({plan})",
                    # Deliberately NO "billing_cycle" key here. Its presence
                    # is what makes a Paddle price recurring - omitting it
                    # keeps this a single, non-repeating charge.
                    "unit_price": {
                        "amount": unit_amount,
                        "currency_code": currency,
                    },
                    "product": {
                        "name": item.item_name,
                        "tax_category": "standard",
                        "description": (item.description or item.item_name)[:1000],
                    },
                },
            }
        ],
        "currency_code": currency,
        "customer": {"email": customer_email, "name": customer_name},
        # Anything placed in custom_data comes straight back to us on the
        # webhook. Quantity is included here only as a fallback in case a
        # future transaction shape ever omits per-line quantity - the
        # webhook prefers the authoritative value straight off Paddle's
        # completed transaction items.
        "custom_data": {
            "item_code": item_code,
            "plan": plan,
            "quantity": quantity,
            "customer_name": customer_name,
            "customer_email": customer_email,
            "customer_phone": customer_phone,
            "customer_company": customer_company,
            "customer_country": customer_country,
            "customer_state": customer_state,
            "customer_city": customer_city,
            "customer_address": customer_address,
        },
    }

    response = requests.post(
        f"{_api_base()}/transactions",
        headers=_headers(),
        data=json.dumps(payload),
        timeout=15,
    )

    if not response.ok:
        # NOTE: title is keyword-argument-explicit and capped at 140 chars -
        # passing the long response body as the title (positionally) will
        # crash frappe.log_error() itself, hiding the real Paddle error.
        logger.error(
            f"[paddle] create_transaction: Paddle API returned {response.status_code} "
            f"for item_code={item_code} plan={plan}"
        )
        frappe.log_error(
            title="Paddle create_transaction failed",
            message=response.text,
        )
        frappe.throw(_("Could not start checkout. Please try again shortly."))

    data = response.json()["data"]
    logger.info(
        f"[paddle] create_transaction succeeded - transaction_id={data['id']} "
        f"item_code={item_code} plan={plan} quantity={quantity}"
    )
    return {"transaction_id": data["id"]}


# ---------------------------------------------------------------------------
# 2. WEBHOOK - the authoritative "payment succeeded" signal
# ---------------------------------------------------------------------------
def _verify_webhook_signature(raw_body: bytes, signature_header: str, secret: str) -> bool:
    """
    Paddle signs webhooks as a header of the form:
        Paddle-Signature: ts=1671552777;h1=<hex hmac>
    We recompute HMAC-SHA256 over "<ts>:<raw_body>" using the webhook
    secret and compare it against h1.
    Docs: https://developer.paddle.com/webhooks/signature-verification
    """
    if not signature_header or not secret:
        return False

    try:
        parts = dict(p.split("=", 1) for p in signature_header.split(";") if "=" in p)
        ts = parts["ts"]
        h1 = parts["h1"]
    except (KeyError, ValueError):
        return False

    signed_payload = f"{ts}:{raw_body.decode('utf-8')}"
    expected = hmac.new(
        secret.encode("utf-8"), signed_payload.encode("utf-8"), hashlib.sha256
    ).hexdigest()

    return hmac.compare_digest(expected, h1)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def paddle_webhook():
    """
    Webhook receiver. Register this URL in Paddle:
        https://<your-site>/api/method/test_app.paddle_integration.api.paddle_webhook
    """
    raw_body = frappe.request.get_data()

    # Log receipt FIRST, before signature verification or anything else can
    # fail - if this line never shows up in the log, Paddle isn't reaching
    # the site at all (misconfigured webhook URL, firewall, wrong site,
    # etc.) rather than anything in this code being at fault.
    logger.info(f"[paddle] webhook received - {len(raw_body)} bytes")

    signature = frappe.get_request_header("Paddle-Signature")
    webhook_secret = _settings().get_password("webhook_secret")

    if not _verify_webhook_signature(raw_body, signature, webhook_secret):
        logger.error("[paddle] webhook signature verification FAILED")
        frappe.log_error(
            title="Paddle webhook signature verification failed",
            message=raw_body.decode("utf-8", errors="replace")[:5000],
        )
        frappe.local.response.http_status_code = 401
        return {"error": "Invalid signature"}

    logger.info("[paddle] webhook signature verified OK")

    event = json.loads(raw_body)
    event_type = event.get("event_type")
    event_id = event.get("event_id")
    logger.info(f"[paddle] webhook event_type={event_type} event_id={event_id}")
    logger.debug(f"[paddle] webhook full payload: {json.dumps(event)[:8000]}")

    # transaction.completed is Paddle's authoritative "money has actually
    # been collected" signal - this is the only event that should ever
    # result in an Item Order being created. Do not create records off
    # client-side Paddle.js events (checkout.completed etc.) - those only
    # reflect what the customer's browser saw, not confirmed settlement.
    if event_type == "transaction.completed":
        data = event.get("data") or {}
        transaction_id = data.get("id")
        try:
            result = _handle_transaction_completed(data)
        except Exception:
            # Something unexpected blew up while creating the Item Order
            # (bad field name, mandatory field missing, DB error, etc).
            # Log the full traceback so it's actually visible, and return
            # a 500 so Paddle retries the webhook automatically.
            frappe.log_error(
                title="Paddle webhook: Item Order creation failed",
                message=frappe.get_traceback(),
            )
            logger.error(
                f"[paddle] EXCEPTION while creating Item Order for "
                f"transaction_id={transaction_id} - see Error Log for traceback"
            )
            frappe.local.response.http_status_code = 500
            return {"status": "error", "error": "internal error creating Item Order"}

        if result.get("created"):
            logger.info(
                f"[paddle] webhook processing COMPLETE - Item Order "
                f"{result.get('name')} created for transaction_id={transaction_id}"
            )
        else:
            logger.warning(
                f"[paddle] webhook processing COMPLETE - no Item Order created "
                f"for transaction_id={transaction_id}, reason={result.get('reason')}"
            )
    else:
        logger.info(f"[paddle] ignoring event_type={event_type} (not transaction.completed)")

    # Always acknowledge receipt so Paddle doesn't keep retrying events
    # we've already handled (or intentionally ignored).
    return {"status": "ok"}


def _handle_transaction_completed(transaction):
    """
    Creates the Item Order for a completed Paddle transaction.

    Returns a status dict for logging purposes:
        {"created": True, "name": <Item Order name>}
        {"created": False, "reason": "duplicate_transaction_id" | "missing_custom_data"}

    Exceptions raised here (e.g. doc.insert() validation failures) are
    intentionally NOT swallowed - they propagate up to paddle_webhook(),
    which logs the full traceback and returns a 500 so Paddle retries.
    """
    transaction_id = transaction.get("id")
    logger.info(f"[paddle] _handle_transaction_completed - transaction_id={transaction_id}")

    # --- Idempotency guard -------------------------------------------------
    # Paddle retries webhooks on failure/timeout, so the same event can
    # arrive more than once. Requires a `paddle_transaction_id`
    # (Data, Unique) field on the Item Order DocType - see the fixture
    # alongside this file.
    if transaction_id and frappe.db.exists(
        PURCHASE_DOCTYPE, {"paddle_transaction_id": transaction_id}
    ):
        logger.info(
            f"[paddle] Item Order already exists for transaction_id={transaction_id} "
            "- skipping (idempotent)"
        )
        return {"created": False, "reason": "duplicate_transaction_id"}
    # -------------------------------------------------------------------

    custom_data = transaction.get("custom_data") or {}
    logger.info(f"[paddle] custom_data: {json.dumps(custom_data)}")

    item_code = custom_data.get("item_code")
    plan = custom_data.get("plan")
    customer_email = custom_data.get("customer_email")
    customer_name = custom_data.get("customer_name")

    if not (item_code and plan and customer_email):
        msg = f"transaction_id={transaction_id} custom_data={json.dumps(custom_data)}"
        logger.error(f"[paddle] validation FAILED - missing item_code/plan/customer_email - {msg}")
        frappe.log_error(
            title="Paddle webhook missing expected custom_data",
            message=msg,
        )
        return {"created": False, "reason": "missing_custom_data"}

    user_name = _find_or_create_user(customer_email, customer_name)
    logger.info(f"[paddle] resolved user={user_name} for customer_email={customer_email}")

    # --- Authoritative quantity / pricing -----------------------------------
    # Read straight off Paddle's own completed transaction, NOT off
    # custom_data. Paddle Checkout's overlay shows its own Qty stepper by
    # default, so the customer may have changed the quantity after we
    # created the draft transaction and before they paid - custom_data
    # reflects our original guess, not what was actually charged.
    line_items = transaction.get("items") or []
    line_item = line_items[0] if line_items else {}

    quantity = line_item.get("quantity")
    if quantity is None:
        quantity = custom_data.get("quantity", 1)
    quantity = _clamp_quantity(quantity)

    total_minor = _extract_paid_amount_minor(transaction)
    total_amount = total_minor / 100

    unit_amount_minor = (
        (line_item.get("price") or {}).get("unit_price", {}).get("amount")
    )
    if unit_amount_minor is not None:
        unit_price = float(unit_amount_minor) / 100
    else:
        unit_price = total_amount / quantity if quantity else total_amount

    logger.info(
        f"[paddle] pricing extracted - quantity={quantity} unit_price={unit_price} "
        f"total_amount={total_amount}"
    )

    doc_fields = {
        "doctype": PURCHASE_DOCTYPE,
        "item": item_code,
        "subscription": plan,  # legacy field name - stores which one-time tier was bought
        "quantity": quantity,
        "unit_price": unit_price,
        "price": total_amount,
        USER_LINK_FIELD: user_name,
        "paddle_transaction_id": transaction_id,
        "phone": custom_data.get("customer_phone"),
        "company": custom_data.get("customer_company"),
        "country": custom_data.get("customer_country"),
        "state": custom_data.get("customer_state"),
        "city": custom_data.get("customer_city"),
        "address": custom_data.get("customer_address"),
    }
    logger.info(f"[paddle] inserting {PURCHASE_DOCTYPE}: {json.dumps(doc_fields, default=str)}")

    doc = frappe.get_doc(doc_fields)
    doc.insert(ignore_permissions=True)
    frappe.db.commit()  # nosemgrep - required in webhook/background context

    logger.info(
        f"[paddle] {PURCHASE_DOCTYPE} created successfully: {doc.name} "
        f"(transaction_id={transaction_id})"
    )
    return {"created": True, "name": doc.name}


def _extract_paid_amount_minor(transaction):
    """Returns the grand total actually paid, in minor currency units
    (e.g. cents), straight from Paddle's transaction record."""
    totals = (transaction.get("details") or {}).get("totals") or {}
    amount_minor = totals.get("total")

    if amount_minor is None:
        # Fallback: derive it from the first line item's unit price * qty.
        items = transaction.get("items") or [{}]
        first = items[0] if items else {}
        unit = (first.get("price") or {}).get("unit_price", {}).get("amount", "0")
        qty = first.get("quantity", 1)
        amount_minor = float(unit) * float(qty)

    return float(amount_minor)


def _find_or_create_user(email, full_name):
    if frappe.db.exists("User", email):
        return email

    first_name, _sep, last_name = (full_name or "Customer").partition(" ")
    user = frappe.get_doc(
        {
            "doctype": "User",
            "email": email,
            "first_name": first_name or "Customer",
            "last_name": last_name,
            "send_welcome_email": 0,
        }
    )
    user.insert(ignore_permissions=True)
    logger.info(f"[paddle] created new User for email={email}")
    return user.name














