"""COS notifications.

One place creates a COS Notification and pushes it live over the socket
server, so every feature notifies the same way:

    from cars_on_ship.cos_notify import notify
    notify(user, "offer_received", "New offer", "PKR 8.00 crore on BMW 7",
           link="/seller/offers", category="Miscellaneous", actor=buyer)

The database row is the source of truth; the socket push is best-effort and
only happens after the transaction commits (a rolled-back request never sends
a notification for something that didn't happen). Missed pushes are picked up
when the browser reconnects and reloads its list.

Doctypes used (create them from the spreadsheet):
  COS Notification  recipient, category, notification_type, title, message,
                    link, actor, reference_doctype, reference_name, is_read, read_at
  Seller Follow     follower, seller, notify
"""

import json

import frappe
import requests
from frappe.utils import add_days, cint, nowdate, now_datetime, strip_html

from cars_on_ship.chat import SOCKET_SECRET, SOCKET_SERVER_URL

DEFAULT_CATEGORY = "Miscellaneous"
NOTIFICATION_KEEP_DAYS = 90


# ── socket push ──────────────────────────────────────────────────────────

def push_events(events: list) -> bool:
    """Send [{"event", "data", "to"}] to the socket server in ONE request."""
    if not events:
        return False
    try:
        response = requests.post(
            SOCKET_SERVER_URL,
            json={"secret": SOCKET_SECRET, "events": events},
            timeout=5,
        )
        if response.status_code != 200:
            frappe.logger("notifications").error(
                f"Socket push refused: HTTP {response.status_code} {response.text[:200]}"
            )
        return response.status_code == 200
    except requests.exceptions.RequestException as e:
        frappe.logger("notifications").error(f"Socket push failed: {e}")
        return False


def _serialize(doc) -> dict:
    return {
        "name": doc.name,
        "category": doc.category,
        "notification_type": doc.notification_type,
        "title": doc.title,
        "message": doc.message,
        "link": doc.link,
        "actor": doc.actor,
        "is_read": 0,
        "creation": str(doc.creation),
    }


# ── creating notifications ───────────────────────────────────────────────

def notify(
    recipients,
    notification_type: str,
    title: str,
    message: str = "",
    link: str | None = None,
    category: str = DEFAULT_CATEGORY,
    actor: str | None = None,
    reference_doctype: str | None = None,
    reference_name: str | None = None,
) -> list:
    """Create one COS Notification per recipient and push each live.
    A user is never notified about their own action (recipient == actor)."""
    if isinstance(recipients, str):
        recipients = [recipients]

    unique = [r for r in dict.fromkeys(recipients or []) if r and r != "Guest" and r != actor]
    if not unique:
        return []

    docs = []
    for user in unique:
        doc = frappe.get_doc({
            "doctype": "COS Notification",
            "recipient": user,
            "category": category,
            "notification_type": notification_type,
            "title": title,
            "message": message,
            "link": link,
            "actor": actor,
            "reference_doctype": reference_doctype,
            "reference_name": reference_name,
            "is_read": 0,
        })
        doc.insert(ignore_permissions=True)
        docs.append(doc)

    events = [
        {"event": "notification", "to": [d.recipient], "data": _serialize(d)} for d in docs
    ]
    frappe.db.after_commit.add(lambda: push_events(events))

    return [d.name for d in docs]


def users_with_role(role: str) -> list:
    """The enabled users who have `role` (for notifications meant for a whole team, such as the Auctioneers)."""
    names = frappe.get_all("Has Role", filters={"role": role, "parenttype": "User"}, pluck="parent", limit_page_length=0)
    if not names:
        return []
    return frappe.get_all("User", filters={"name": ["in", names], "enabled": 1}, pluck="name", limit_page_length=0)


# ── the signed-in user's inbox (API) ─────────────────────────────────────

def _current_user() -> str:
    user = frappe.session.user
    if not user or user == "Guest":
        frappe.throw("Login required", frappe.PermissionError)
    return user


def _args() -> dict:
    try:
        return frappe._dict(json.loads(frappe.request.data))
    except Exception:
        return frappe._dict(frappe.form_dict)


@frappe.whitelist()
def get_notifications(category=None, limit=50, start=0, hide_dismissed=0):
    user = _current_user()
    filters = {"recipient": user}
    if category and category != "All":
        filters["category"] = category
    # the bell dropdown leaves out what the user cleared from it (the Notifications page still lists everything)
    if cint(hide_dismissed) and frappe.db.has_column("COS Notification", "dismissed"):
        filters["dismissed"] = 0

    rows = frappe.get_all(
        "COS Notification",
        filters=filters,
        fields=[
            "name", "category", "notification_type", "title", "message",
            "link", "actor", "is_read", "creation",
        ],
        order_by="creation desc",
        limit_start=cint(start),
        limit_page_length=min(cint(limit) or 50, 100),
    )
    for row in rows:
        row["creation"] = str(row["creation"])
    return rows


@frappe.whitelist()
def get_unread_notification_count():
    user = _current_user()
    rows = frappe.db.sql(
        """
        SELECT category, COUNT(*) FROM `tabCOS Notification`
        WHERE recipient = %s AND is_read = 0
        GROUP BY category
        """,
        user,
    )
    by_category = {category: count for category, count in rows}
    return {"count": sum(by_category.values()), "by_category": by_category}


@frappe.whitelist()
def mark_notification_read():
    user = _current_user()
    name = _args().get("name")
    if not name:
        frappe.throw("name is required")

    if frappe.db.get_value("COS Notification", name, "recipient") != user:
        frappe.throw("Not permitted", frappe.PermissionError)

    frappe.db.set_value(
        "COS Notification", name, {"is_read": 1, "read_at": now_datetime()}, update_modified=False
    )
    frappe.db.commit()
    return {"success": True}


@frappe.whitelist()
def mark_all_notifications_read():
    user = _current_user()
    category = _args().get("category")

    conditions = "recipient = %(user)s AND is_read = 0"
    values = {"user": user, "now": now_datetime()}
    if category and category != "All":
        conditions += " AND category = %(category)s"
        values["category"] = category

    frappe.db.sql(
        f"UPDATE `tabCOS Notification` SET is_read = 1, read_at = %(now)s WHERE {conditions}",
        values,
    )
    frappe.db.commit()
    return {"success": True}


def _as_list(value) -> list:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = [value] if value else []
    return [v for v in (value or []) if v]


@frappe.whitelist()
def dismiss_notifications():
    """The x / Clear All of the bell dropdown: the notifications (`cos`: COS Notification names, `logs`: Activity Log
    names) the user cleared never show in the dropdown again. `all` clears everything the user has."""
    user = _current_user()
    args = _args()
    now = now_datetime()
    has_log_flag = frappe.db.has_column("Activity Log", "custom_dismissed")

    if cint(args.get("all")):
        frappe.db.sql(
            "UPDATE `tabCOS Notification` SET dismissed = 1, is_read = 1, read_at = IFNULL(read_at, %s) WHERE recipient = %s",
            (now, user),
        )
        if has_log_flag:
            frappe.db.sql("UPDATE `tabActivity Log` SET custom_dismissed = 1, custom_seen = 1 WHERE user = %s", user)
    else:
        cos = _as_list(args.get("cos"))
        logs = _as_list(args.get("logs"))
        if cos:
            frappe.db.sql(
                "UPDATE `tabCOS Notification` SET dismissed = 1, is_read = 1, read_at = IFNULL(read_at, %(now)s) WHERE recipient = %(user)s AND name IN %(names)s",
                {"now": now, "user": user, "names": tuple(cos)},
            )
        if logs and has_log_flag:
            frappe.db.sql(
                "UPDATE `tabActivity Log` SET custom_dismissed = 1, custom_seen = 1 WHERE user = %(user)s AND name IN %(names)s",
                {"user": user, "names": tuple(logs)},
            )
    frappe.db.commit()
    return {"success": True}


# ── following a seller (API) ─────────────────────────────────────────────

@frappe.whitelist()
def follow_seller():
    user = _current_user()
    seller = _args().get("seller")
    if not seller:
        frappe.throw("seller is required")
    if seller == user:
        frappe.throw("You can't follow yourself", frappe.ValidationError)
    if "Sales User" not in frappe.get_roles(seller):
        frappe.throw("You can only follow sellers", frappe.ValidationError)

    if not frappe.db.exists("Seller Follow", {"follower": user, "seller": seller}):
        frappe.get_doc({
            "doctype": "Seller Follow",
            "follower": user,
            "seller": seller,
        }).insert(ignore_permissions=True)
        # tell the seller who followed them
        notify(
            seller,
            "new_follower",
            "New follower",
            f"{_display_name(user)} started following you",
            actor=user,
        )
        frappe.db.commit()

    return _follow_state(user, seller)


@frappe.whitelist()
def unfollow_seller():
    user = _current_user()
    seller = _args().get("seller")
    if not seller:
        frappe.throw("seller is required")

    name = frappe.db.get_value("Seller Follow", {"follower": user, "seller": seller}, "name")
    if name:
        frappe.delete_doc("Seller Follow", name, ignore_permissions=True)
        frappe.db.commit()

    return _follow_state(user, seller)


@frappe.whitelist(allow_guest=True)
def get_follow_status(seller=None):
    seller = seller or _args().get("seller")
    if not seller:
        frappe.throw("seller is required")
    return _follow_state(frappe.session.user, seller)


def _follow_state(user: str, seller: str) -> dict:
    following = (
        user != "Guest"
        and bool(frappe.db.exists("Seller Follow", {"follower": user, "seller": seller}))
    )
    return {
        "following": following,
        "followers": frappe.db.count("Seller Follow", {"seller": seller}),
    }


# ── hooks ────────────────────────────────────────────────────────────────

def _display_name(user: str) -> str:
    name = frappe.db.get_value("Auction User Profile", {"user": user}, "full_name")  # an Auction User's own profile
    if name:
        return name
    if frappe.get_meta("Saler Profile").has_field("full_name"):
        name = frappe.db.get_value("Saler Profile", {"user": user}, "full_name")
        if name:
            return name
    return frappe.db.get_value("User", user, "full_name") or user


def car_label(ad_name: str) -> str:
    """"2022 Toyota Yaris" for an ad, for the text of a notification."""
    ad = frappe.db.get_value("Ad", ad_name, ["year", "make", "model"], as_dict=True)
    if not ad:
        return "a car"
    return " ".join(str(x) for x in (ad.year, ad.make, ad.model) if x) or "a car"


def notify_call_back_request(doc, method=None):
    """Request Call.after_insert — tell the seller a buyer asked for a call back about their car."""
    seller = frappe.db.get_value("Ad", doc.get("ad"), "user") if doc.get("ad") else None
    if not seller:
        return
    text = f"{_display_name(doc.get('user'))} asked for a call back about {car_label(doc.ad)}"
    if doc.get("prefer_time"):
        text += f" (preferred time: {doc.prefer_time})"
    notify(
        seller,
        "call_back_request",
        "New call back request",
        text,
        link="/seller/call-back-requests",
        actor=doc.get("user"),
        reference_doctype="Request Call",
        reference_name=doc.name,
    )


def notify_followers_of_new_ad(doc, method=None):
    """Ad.after_insert — tell everyone who follows the seller. Queued so
    posting an ad stays fast however many followers there are."""
    if (doc.get("status") or "Active") != "Active":
        return
    if doc.get("personal_car"):
        return  # personal cars are shown on the seller's profile only
    frappe.enqueue(
        "cars_on_ship.cos_notify.notify_followers_job",
        queue="short",
        enqueue_after_commit=True,
        ad_name=doc.name,
    )


def notify_followers_job(ad_name: str):
    ad = frappe.db.get_value(
        "Ad", ad_name, ["user", "make", "model", "year", "status"], as_dict=True
    )
    if not ad or ad.status == "Deactive":
        return

    filters = {"seller": ad.user}
    if frappe.get_meta("Seller Follow").has_field("notify"):
        filters["notify"] = 1
    followers = frappe.get_all("Seller Follow", filters=filters, pluck="follower")
    if not followers:
        return

    car = " ".join(str(x) for x in (ad.year, ad.make, ad.model) if x)
    notify(
        followers,
        "new_ad_from_followed",
        f"{_display_name(ad.user)} posted a new car",
        car or "A new listing is available",
        link=f"/cars/{ad_name}",
        category="Miscellaneous",
        actor=ad.user,
        reference_doctype="Ad",
        reference_name=ad_name,
    )
    frappe.db.commit()


def push_activity_log(doc, method=None):
    """Activity Log.after_insert — Account & Security rows (logins, password
    changes…) have no COS Notification of their own; just tell the person's
    open browsers so the bell and the Account & Security tab refresh at once."""
    user = doc.get("user")
    if not user or user == "Guest":
        return
    frappe.enqueue(
        "cars_on_ship.cos_notify.push_activity_log_job",
        queue="short",
        enqueue_after_commit=True,
        log_name=doc.name,
        user=user,
    )


def push_activity_log_job(log_name: str, user: str):
    row = frappe.db.get_value(
        "Activity Log", log_name, ["subject", "operation", "status", "creation"], as_dict=True
    )
    if not row:
        return
    push_events([{
        "event": "notification",
        "to": [user],
        "data": {
            "name": log_name,
            "source": "activity_log",
            "category": "Account & Security",
            "notification_type": "activity_log",
            "title": strip_html(row.subject or row.operation or "Account activity"),
            "message": row.status or "",
            "link": None,
            "is_read": 0,
            "creation": str(row.creation),
        },
    }])


def cleanup_old_notifications():
    """Daily: read notifications older than 90 days are deleted."""
    frappe.db.sql(
        "DELETE FROM `tabCOS Notification` WHERE is_read = 1 AND creation < %s",
        add_days(nowdate(), -NOTIFICATION_KEEP_DAYS),
    )
    frappe.db.commit()
