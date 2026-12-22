import frappe
from cars_on_ship.currency_rates import offer_in_ad_currency
import hashlib
import json
import requests
from frappe.utils import now_datetime
from frappe.utils.file_manager import save_file

SOCKET_SERVER_URL = "http://localhost:3001/emit"
SOCKET_SECRET = frappe.conf.get("socket_secret", "dev-secret")

# ── File upload constraints ─────────────────────────────────────────────────
MAX_CHAT_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
ALLOWED_CHAT_FILE_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp",
    ".pdf", ".doc", ".docx", ".txt",
}


def _emit_socket_event(event: str, data: dict, to=None) -> bool:
    """`to` = the user(s) who should receive it (emails). Without it the socket
    server broadcasts to every connected browser — only use that for events
    that are genuinely public."""
    try:
        payload = {
            "event": event,
            "data": data,
            "secret": SOCKET_SECRET,
        }
        if to is not None:
            payload["to"] = to
        response = requests.post(
            SOCKET_SERVER_URL,
            json=payload,
            timeout=5,
        )
        return response.status_code == 200
    except requests.exceptions.RequestException as e:
        frappe.logger("chat").error(f"Socket emit failed: {str(e)}")
        return False


# A seller's "I'm responding to your Car Request" card is stored as an
# ordinary Text message whose body starts with this marker followed by a
# compact JSON summary of the request — no extra doctype fields needed. The
# frontend renders it as a card; counting these (distinct senders) is how a
# Car Request's response count is worked out.
REQUEST_CARD_MARKER = "[[request-car]]"


def request_card_sent(room_id: str, seller: str, request_name: str) -> bool:
    """Has this seller already put a card for this request into this room?"""
    needle = '"request":' + json.dumps(request_name)
    for message in frappe.get_all(
        "Chat Message",
        filters={"room": room_id, "sender": seller},
        pluck="message",
    ):
        if message and message.startswith(REQUEST_CARD_MARKER) and needle in message:
            return True
    return False


def request_response_counts() -> dict:
    """{request name: number of different sellers who sent its card}."""
    rows = frappe.db.sql(
        "SELECT sender, message FROM `tabChat Message` WHERE message LIKE %s",
        (REQUEST_CARD_MARKER + "%",),
        as_dict=True,
    )
    senders: dict = {}
    for row in rows:
        try:
            name = json.loads(row.message[len(REQUEST_CARD_MARKER):]).get("request")
        except Exception:
            continue
        if name:
            senders.setdefault(name, set()).add(row.sender)
    return {name: len(who) for name, who in senders.items()}


# The car card a buyer's first "Message" about an ad puts in the chat: a Text
# message whose body starts with this marker + a compact JSON of the car.
AD_CARD_MARKER = "[[ad-card]]"


def ensure_ad_card(room_id: str, ad_id: str | None, sender: str) -> None:
    """Put a card for this ad into the room — every time the Message button is
    clicked. Never raises: the chat must open even if the card can't be sent."""
    if not ad_id:
        return
    try:
        ad = frappe.db.get_value(
            "Ad", ad_id, ["name", "user", "make", "model", "variant", "price", "currency"], as_dict=True
        )
        if not ad:
            return

        image = None
        for row in frappe.get_all(
            "Ad detail",
            filters={"parent": ad_id, "parenttype": "Ad"},
            fields=["image", "image_type"],
            order_by="idx asc",
        ):
            if not row.image:
                continue
            if row.image_type == "Exterior":
                image = row.image
                break
            image = image or row.image

        card = {
            "ad": ad.name,
            "seller": ad.user,
            "title": " ".join(str(x) for x in (ad.make, ad.model) if x),
            "variant": ad.variant,
            "price": ad.price,
            "currency": ad.currency or "PKR",
            "image": image,
        }
        body = AD_CARD_MARKER + json.dumps(card, separators=(",", ":"), default=str)

        role = _get_role_in_room(room_id, sender)
        room_row = frappe.db.get_value("Chat Room", room_id, ["sales_user", "buyer"], as_dict=True)
        msg = frappe.get_doc({
            "doctype": "Chat Message",
            "room": room_id,
            "sender": sender,
            "sender_role": role,
            "message": body,
            "message_type": "Text",
            "sent_at": now_datetime(),
        })
        msg.insert(ignore_permissions=True)
        frappe.db.commit()
        frappe.db.set_value("Chat Room", room_id, "last_message_at", msg.sent_at)

        _emit_socket_event(
            "chat_message",
            {
                "room_id": room_id,
                "message_id": msg.name,
                "sender": sender,
                "sender_role": role,
                "message": body,
                "message_type": "Text",
                "sent_at": str(msg.sent_at),
                "offer": None,
            },
            to=[room_row.sales_user, room_row.buyer],
        )
    except Exception:
        frappe.log_error(frappe.get_traceback(), "ensure_ad_card failed")


def build_request_card_message(request_name: str) -> str | None:
    row = frappe.db.get_value(
        "Request Car",
        request_name,
        ["make", "model", "variant", "colour", "from_year", "to_year",
         "mileage", "condition", "from_budget", "to_budget"],
        as_dict=True,
    )
    if not row:
        return None
    card = {"request": request_name, **{k: v for k, v in row.items() if v not in (None, "")}}
    return REQUEST_CARD_MARKER + json.dumps(card, separators=(",", ":"), default=str)


def contact_for_user(user: str):
    """(phone, whatsapp) for a user — profile fields first, then the User
    record. WhatsApp falls back to the phone number."""
    phone = whatsapp = None
    for doctype in ("Auction User Profile", "Buyer Profile", "Saler Profile"):  # an Auction User's own profile first
        meta = frappe.get_meta(doctype)
        fields = [f for f in ("phone", "whatsapp") if meta.has_field(f)]
        if not fields:
            continue
        row = frappe.db.get_value(doctype, {"user": user}, fields, as_dict=True)
        if row:
            phone = phone or row.get("phone")
            whatsapp = whatsapp or row.get("whatsapp")
    account = frappe.db.get_value("User", user, ["phone", "mobile_no"], as_dict=True) or {}
    phone = phone or account.get("phone") or account.get("mobile_no")
    return phone, (whatsapp or phone)


def seller_response_summary(seller: str) -> str:
    """How quickly this seller usually answers chats, as text like
    "within 2 hours" ("" when there isn't enough history to say). Looks at the
    gap between a person's message and the seller's next reply across the
    seller's recent chats, takes the median, and caches it for an hour."""
    cache = frappe.cache()
    key = f"seller_response_summary:{seller}"
    cached = cache.get_value(key)
    if cached is not None:
        return cached

    gaps = []
    rooms = frappe.get_all(
        "Chat Room",
        filters={"sales_user": seller},
        pluck="name",
        order_by="modified desc",
        limit_page_length=50,
    )
    for room in rooms:
        messages = frappe.get_all(
            "Chat Message",
            filters={"room": room},
            fields=["sender", "sent_at"],
            order_by="sent_at asc",
            limit_page_length=300,
        )
        waiting_since = None
        for m in messages:
            if m.sender == seller:
                if waiting_since and m.sent_at:
                    gaps.append((m.sent_at - waiting_since).total_seconds())
                waiting_since = None
            elif waiting_since is None:
                waiting_since = m.sent_at

    result = ""
    if len(gaps) >= 3:
        median = sorted(gaps)[len(gaps) // 2]
        hours = median / 3600
        if hours <= 1:
            result = "within an hour"
        elif hours <= 24:
            n = int(-(-hours // 1))
            result = f"within {n} hour{'s' if n != 1 else ''}"
        else:
            n = int(-(-hours // 24))
            result = f"within {n} day{'s' if n != 1 else ''}"

    cache.set_value(key, result, expires_in_sec=3600)
    return result


def _make_room_id(user_a: str, user_b: str) -> str:
    """
    Room id is keyed off the PAIR of users, not off (ad, buyer). Sorted so
    it's order-independent — messaging as buyer->seller or seller->buyer
    for the same two accounts always resolves to the same room.
    """
    raw = "::".join(sorted([user_a, user_b]))
    return hashlib.md5(raw.encode()).hexdigest()[:16]


def _resolve_seller_for_ad(ad_id: str) -> str:
    sales_user = frappe.db.get_value("Ad", ad_id, "user")
    if not sales_user:
        frappe.throw("Ad not found or has no seller", frappe.DoesNotExistError)
    return sales_user


def get_or_create_room_for_ad(ad_id: str, buyer: str | None = None) -> str:
    """
    Internal (NOT whitelisted) helper — creates the Chat Room between the
    given ad's seller and `buyer` (defaults to the current session user)
    if one doesn't already exist, and returns its room_id either way.

    This is the single source of truth for "buyer + ad -> room" room
    creation. It's called from two places:
      1. get_or_create_room() below, for the ad_id-only path of the
         whitelisted HTTP endpoint the frontend's "Message" button uses.
      2. create_offer() in api.py, so that submitting an offer always
         creates (or reuses) the same chat room BEFORE the Offer itself
         is inserted — an Offer should never exist without a chat thread
         the seller can respond in.

    Both callers end up producing the exact same room_id for the same
    (buyer, ad) pair, since room ids are derived purely from the sorted
    (buyer, seller) pair via _make_room_id.
    """
    if not ad_id:
        frappe.throw("ad_id is required")

    buyer = buyer or frappe.session.user
    sales_user = _resolve_seller_for_ad(ad_id)

    room_id = _make_room_id(buyer, sales_user)

    if frappe.db.exists("Chat Room", room_id):
        return room_id

    room = frappe.get_doc({
        "doctype": "Chat Room",
        "name": room_id,
        "ad": ad_id,
        "sales_user": sales_user,
        "buyer": buyer,
        "status": "Open",
    })
    room.insert(ignore_permissions=True)
    frappe.db.commit()

    return room_id


@frappe.whitelist()
def get_or_create_room():
    req = frappe._dict(json.loads(frappe.request.data))
    ad_id = req.get("ad_id")
    sales_user = req.get("seller")
    buyer = frappe.session.user

    if not sales_user:
        if not ad_id:
            frappe.throw("Either ad_id or seller is required")
        room_id = get_or_create_room_for_ad(ad_id, buyer)
        ensure_ad_card(room_id, ad_id, buyer)
        return {"room_id": room_id}

    room_id = _make_room_id(buyer, sales_user)

    if frappe.db.exists("Chat Room", room_id):
        ensure_ad_card(room_id, ad_id, buyer)
        return {"room_id": room_id}

    room = frappe.get_doc({
        "doctype": "Chat Room",
        "name": room_id,
        "ad": ad_id,
        "sales_user": sales_user,
        "buyer": buyer,
        "status": "Open",
    })
    if not ad_id:
        # Some conversations (e.g. a Request Car sent to a chosen
        # importer) have no Ad behind them at all — the `seller`-only
        # branch above was already written to allow that (it doesn't
        # require ad_id the way the ad_id-only branch does), so make sure
        # a genuinely ad-less room doesn't fail here if `ad` happens to be
        # a mandatory field on the doctype.
        room.flags.ignore_mandatory = True
    room.insert(ignore_permissions=True)
    frappe.db.commit()

    # A brand-new room gets the car card too (it used to be sent only when the
    # room already existed, so the first Message click opened an empty chat).
    ensure_ad_card(room_id, ad_id, buyer)

    return {"room_id": room_id}


@frappe.whitelist()
def get_or_create_room_for_offer():
    """
    Seller-safe room lookup for the "Message" button on the seller's
    Offers page. get_or_create_room() above always treats the calling
    user as the BUYER — wrong here, since it's the seller replying to an
    Offer someone else placed. This resolves the offer's actual buyer
    (offer.user) and reuses get_or_create_room_for_ad with that buyer
    passed explicitly, after confirming the caller really is the ad's
    seller.
    """
    req = frappe._dict(json.loads(frappe.request.data))
    offer_id = req.get("offer_id")
    if not offer_id:
        frappe.throw("offer_id is required")

    offer = frappe.db.get_value("Offer", offer_id, ["ad", "user"], as_dict=True)
    if not offer:
        frappe.throw("Offer not found", frappe.DoesNotExistError)

    sales_user = _resolve_seller_for_ad(offer.ad)
    if sales_user != frappe.session.user:
        frappe.throw(
            "You don't have permission to message about this offer",
            frappe.PermissionError,
        )

    room_id = get_or_create_room_for_ad(offer.ad, buyer=offer.user)
    return {"room_id": room_id}


@frappe.whitelist()
def get_or_create_room_for_call_request():
    """
    Seller-side "Message" button on the Call Back Requests page: opens (or
    reuses) the chat for the ad between the logged-in seller and the user
    who asked for the call back. Same checks as the offer version above.
    """
    req = frappe._dict(json.loads(frappe.request.data))
    request_id = req.get("request_id")
    if not request_id:
        frappe.throw("request_id is required")

    call = frappe.db.get_value("Request Call", request_id, ["ad", "user"], as_dict=True)
    if not call:
        frappe.throw("Request not found", frappe.DoesNotExistError)

    sales_user = _resolve_seller_for_ad(call.ad)
    if sales_user != frappe.session.user:
        frappe.throw(
            "You don't have permission to message about this request",
            frappe.PermissionError,
        )

    room_id = get_or_create_room_for_ad(call.ad, buyer=call.user)
    return {"room_id": room_id}


@frappe.whitelist()
def get_or_create_room_for_request_car():
    """
    Seller-side "Message" on the Requested Cars popup: opens (or reuses) the
    chat between the logged-in seller and the buyer who made a Request Car.
    The request has no Ad, so this is an ad-less room. The caller must be
    one of the request's importers, or the request must have been sent to
    every importer (empty importer list).

    With send_card=1 the seller's first message about this request is a card
    summarising it (so the buyer knows what the chat is for, and so the
    request can count the response). It is sent once per seller per request
    — pressing Message again just reopens the chat.
    """
    req = frappe._dict(json.loads(frappe.request.data))
    request_id = req.get("request_id")
    send_card = bool(req.get("send_card"))
    if not request_id:
        frappe.throw("request_id is required")

    buyer = frappe.db.get_value("Request Car", request_id, "buyer")
    if not buyer:
        frappe.throw("Request not found", frappe.DoesNotExistError)

    seller = frappe.session.user
    if buyer == seller:
        frappe.throw("You cannot message yourself", frappe.ValidationError)

    field = frappe.get_meta("Request Car").get_field("importer_from")
    if field and field.options:
        importers = [
            r[0]
            for r in frappe.db.sql(
                f"SELECT user FROM `tab{field.options}` "
                "WHERE parent = %s AND parenttype = 'Request Car'",
                request_id,
            )
        ]
        if importers and seller not in importers:
            frappe.throw(
                "You don't have permission to message about this request",
                frappe.PermissionError,
            )

    room_id = _make_room_id(buyer, seller)

    if not frappe.db.exists("Chat Room", room_id):
        room = frappe.get_doc({
            "doctype": "Chat Room",
            "name": room_id,
            "sales_user": seller,
            "buyer": buyer,
            "status": "Open",
        })
        room.flags.ignore_mandatory = True
        room.insert(ignore_permissions=True)
        frappe.db.commit()

    card_sent = False
    if send_card:
        card = (
            None
            if request_card_sent(room_id, seller, request_id)
            else build_request_card_message(request_id)
        )
        if card:
            msg = frappe.get_doc({
                "doctype": "Chat Message",
                "room": room_id,
                "sender": seller,
                "sender_role": "Sales User",
                "message": card,
                "message_type": "Text",
                "sent_at": now_datetime(),
            })
            msg.insert(ignore_permissions=True)
            frappe.db.commit()
            frappe.db.set_value("Chat Room", room_id, "last_message_at", msg.sent_at)
            _emit_socket_event("chat_message", {
                "room_id": room_id,
                "message_id": msg.name,
                "sender": seller,
                "sender_role": "Sales User",
                "message": card,
                "message_type": "Text",
                "sent_at": str(msg.sent_at),
                "offer": None,
            }, to=[buyer, seller])
            card_sent = True

    return {"room_id": room_id, "card_sent": card_sent}


def _assert_participant(room_id: str) -> dict:
    """Returns the room row (sales_user, buyer) once membership is confirmed."""
    user = frappe.session.user
    row = frappe.db.get_value(
        "Chat Room", room_id, ["sales_user", "buyer"], as_dict=True
    )
    if not row or user not in (row.sales_user, row.buyer):
        frappe.throw("Not authorised for this chat room", frappe.PermissionError)
    return row


def _serialize_offer_card(offer_name: str):
    """
    Compact, chat-safe representation of an Offer for rendering as a
    shareable card in a Chat Message — deliberately NOT the full
    Offer/Ad documents, just what the card needs (mirrors the
    Exterior-first/fallback cover-image logic used elsewhere, e.g.
    get_offers_for_ad / get_ad_cover_image).

    Shared between send_message()'s socket payload and get_messages()'s
    history fetch so a live-pushed message and a page reload always show
    identical data — this is also what fixes the crash where an online
    recipient's socket-pushed bubble had message_type "Offer" but no
    offer data at all.

    Returns None if the offer or its ad no longer exists, rather than
    raising — a stale/deleted reference on one historical message
    shouldn't take down the whole message list.
    """
    offer_row = frappe.db.get_value(
        "Offer",
        offer_name,
        ["name", "amount", "currency", "creation", "status", "ad", "user"],
        as_dict=True,
    )
    if not offer_row:
        return None

    ad_row = frappe.db.get_value(
        "Ad", offer_row.ad, ["name", "make", "model", "year", "price", "currency"], as_dict=True
    )
    if not ad_row:
        return None

    cover_image = None
    try:
        ad_doc = frappe.get_doc("Ad", offer_row.ad)
        exterior_image = None
        fallback_image = None
        for row in ad_doc.vehicle_images:
            if not row.image:
                continue
            if row.image_type == "Exterior" and not exterior_image:
                exterior_image = row.image
            elif not fallback_image:
                fallback_image = row.image
        cover_image = exterior_image or fallback_image
    except Exception:
        cover_image = None

    # 1st Active offer on the ad = "Priority Buyer", the rest are backups.
    rank = None
    if offer_row.status == "Active":
        earlier = frappe.db.count(
            "Offer",
            {"ad": offer_row.ad, "status": "Active", "creation": ["<", offer_row.creation]},
        )
        rank = earlier + 1

    return {
        "name": offer_row.name,
        "amount": offer_row.amount,
        "currency": offer_row.currency or "PKR",
        "amount_in_ad_currency": offer_in_ad_currency(offer_row.amount, offer_row.currency, ad_row.currency),
        "ad_currency": ad_row.currency or "PKR",
        "creation": str(offer_row.creation),
        "status": offer_row.status,
        "rank": rank,
        "ad": {
            "name": ad_row.name,
            "make": ad_row.make,
            "model": ad_row.model,
            "year": ad_row.year,
            "price": ad_row.price,
            "image": cover_image,
        },
    }


def post_offer_card(room_id: str, offer_name: str, buyer: str) -> None:
    """Drop the buyer's new Offer into the chat room as an Offer card, so the
    seller sees it the moment it is made (no manual "Send"). Called from
    create_offer(); never raises, because the offer itself already exists."""
    try:
        room_row = frappe.db.get_value(
            "Chat Room", room_id, ["sales_user", "buyer"], as_dict=True
        )
        if not room_row:
            return
        role = _get_role_in_room(room_id, buyer)

        msg = frappe.get_doc({
            "doctype": "Chat Message",
            "room": room_id,
            "offer": offer_name,
            "sender": buyer,
            "sender_role": role,
            "message": "",
            "message_type": "Offer",
            "sent_at": now_datetime(),
        })
        msg.insert(ignore_permissions=True)
        frappe.db.commit()
        frappe.db.set_value("Chat Room", room_id, "last_message_at", msg.sent_at)

        _emit_socket_event(
            "chat_message",
            {
                "room_id": room_id,
                "message_id": msg.name,
                "sender": buyer,
                "sender_role": role,
                "message": "",
                "message_type": "Offer",
                "sent_at": str(msg.sent_at),
                "offer": _serialize_offer_card(offer_name),
            },
            to=[room_row.sales_user, room_row.buyer],
        )
    except Exception:
        frappe.log_error(frappe.get_traceback(), "post_offer_card failed")


@frappe.whitelist()
def send_message():
    req = frappe._dict(json.loads(frappe.request.data))
    room_id = req.room_id
    message = req.get("message") or ""
    offer = req.get("offer")
    message_type = req.get("message_type", "Text")

    if message_type not in ("Text", "File", "Offer"):
        frappe.throw("Invalid message_type")

    room_row = _assert_participant(room_id)
    user = frappe.session.user
    role = _get_role_in_room(room_id, user)

    if message_type == "Offer":
        if not offer:
            frappe.throw("offer is required for Offer messages")

        offer_row = frappe.db.get_value("Offer", offer, ["user", "ad"], as_dict=True)
        if not offer_row:
            frappe.throw("Offer not found", frappe.DoesNotExistError)

        # Only the buyer who actually made this offer can share it, and
        # only into a room where the offer's ad belongs to the seller on
        # the other side of THIS conversation — otherwise a buyer could
        # paste someone else's offer, or one for an unrelated ad/seller.
        if offer_row.user != user:
            frappe.throw("You can only share your own offers", frappe.PermissionError)

        ad_owner = frappe.db.get_value("Ad", offer_row.ad, "user")
        if ad_owner != room_row.sales_user:
            frappe.throw(
                "This offer isn't for the seller in this conversation",
                frappe.ValidationError,
            )
    elif not message:
        frappe.throw("Message cannot be empty")

    msg = frappe.get_doc({
        "doctype": "Chat Message",
        "room": room_id,
        "offer": offer if message_type == "Offer" else None,
        "sender": user,
        "sender_role": role,
        "message": message,
        "message_type": message_type,
        "sent_at": now_datetime(),
    })
    msg.insert(ignore_permissions=True)
    frappe.db.commit()

    frappe.db.set_value("Chat Room", room_id, "last_message_at", msg.sent_at)

    socket_event_data = {
        "room_id": room_id,
        "message_id": msg.name,
        "sender": user,
        "sender_role": role,
        "message": message,
        "message_type": message_type,
        "sent_at": str(msg.sent_at),
        "offer": _serialize_offer_card(offer) if message_type == "Offer" else None,
    }

    _emit_socket_event(
        "chat_message",
        socket_event_data,
        to=[room_row.sales_user, room_row.buyer],
    )

    return {"message_id": msg.name}


@frappe.whitelist()
def upload_chat_file():
    """
    Accepts a multipart/form-data upload (fields: room_id, file), validates
    that the caller is a participant in the room, stores the file as a
    private ERPNext File attached to the Chat Room, and returns the file
    URL + metadata. The frontend then calls send_message() with
    message_type="File" and message=JSON.stringify({url, name, type})
    so the URL is what actually gets persisted/broadcast as the message.
    """
    room_id = frappe.form_dict.get("room_id")
    if not room_id:
        frappe.throw("room_id is required")

    _assert_participant(room_id)

    if "file" not in frappe.request.files:
        frappe.throw("No file uploaded")

    uploaded_file = frappe.request.files["file"]

    if not uploaded_file.filename:
        frappe.throw("Uploaded file has no filename")

    filename = uploaded_file.filename
    ext = ""
    if "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1].lower()

    if ext not in ALLOWED_CHAT_FILE_EXTENSIONS:
        frappe.throw(
            f"File type '{ext}' is not allowed. Allowed types: "
            + ", ".join(sorted(ALLOWED_CHAT_FILE_EXTENSIONS))
        )

    content = uploaded_file.read()
    if len(content) > MAX_CHAT_FILE_SIZE:
        frappe.throw("File is too large. Max size is 10MB")

    file_doc = save_file(
        fname=filename,
        content=content,
        dt="Chat Room",
        dn=room_id,
        is_private=1,
    )

    return {
        "file_url": file_doc.file_url,
        "file_name": file_doc.file_name or filename,
        "content_type": getattr(uploaded_file, "content_type", None),
    }


@frappe.whitelist()
def get_messages():
    req = frappe._dict(json.loads(frappe.request.data))
    room_id = req.room_id
    limit = int(req.get("limit", 30))
    before = req.get("before")

    _assert_participant(room_id)

    filters = {"room": room_id}
    if before:
        filters["sent_at"] = ["<", before]

    messages = frappe.get_all(
        "Chat Message",
        filters=filters,
        fields=[
            "name", "sender", "sender_role",
            "message", "message_type", "is_read", "sent_at",
            "offer",
        ],
        order_by="sent_at desc",
        limit=limit,
    )

    # Truthy check, not `is not None` — Link fields default to "" (not
    # None) when unset, so `!= None` would try to load an empty-string
    # "Offer" for every non-Offer row and throw. _serialize_offer_card
    # also returns None (rather than raising) if the offer/ad was since
    # deleted, so one stale reference can't break the whole list.
    for row in messages:
        if row.get("message_type") == "Offer" and row.get("offer"):
            row["offer"] = _serialize_offer_card(row["offer"])

    return messages


@frappe.whitelist()
def mark_room_read():
    req = frappe._dict(json.loads(frappe.request.data))
    room_id = req.room_id

    _assert_participant(room_id)

    user = frappe.session.user
    frappe.db.sql(
        """UPDATE `tabChat Message`
           SET is_read = 1
           WHERE room = %s AND sender != %s AND is_read = 0""",
        (room_id, user),
    )
    frappe.db.commit()
    return {"ok": True}


def _get_other_user_display_info(other_user: str, my_role: str) -> dict:
    profile_doctype = "Saler Profile" if my_role == "Buyer" else "Buyer Profile"

    profile = frappe.db.get_value(
        profile_doctype,
        {"user": other_user},
        ["full_name", "image"],
        as_dict=True,
    )
    # an Auction User's details are in their own profile
    profile = frappe.db.get_value("Auction User Profile", {"user": other_user}, ["full_name", "image"], as_dict=True) or profile

    if profile and profile.get("full_name"):
        return {
            "full_name": profile.get("full_name"),
            "avatar": profile.get("image"),
        }

    user_info = frappe.db.get_value(
        "User", other_user, ["full_name", "user_image"], as_dict=True
    ) or {}
    return {
        "full_name": user_info.get("full_name") or other_user,
        "avatar": user_info.get("user_image"),
    }


@frappe.whitelist()
def get_my_inbox():
    user = frappe.session.user

    rooms = frappe.db.sql(
        """
        SELECT
            cr.name AS room_id,
            cr.buyer,
            cr.sales_user,
            cr.last_message_at
        FROM `tabChat Room` cr
        WHERE (cr.buyer = %(user)s OR cr.sales_user = %(user)s)
          AND cr.status != 'Archived'
        ORDER BY COALESCE(cr.last_message_at, cr.creation) DESC
        """,
        {"user": user},
        as_dict=True,
    )

    result = []
    for r in rooms:
        my_role = "Buyer" if r.buyer == user else "Sales User"
        other_user = r.sales_user if my_role == "Buyer" else r.buyer

        other_info = _get_other_user_display_info(other_user, my_role)

        last_msg_row = frappe.db.get_value(
            "Chat Message",
            {"room": r.room_id},
            ["message", "message_type"],
            order_by="sent_at desc",
            as_dict=True,
        )
        if last_msg_row and last_msg_row.message_type == "File":
            last_msg = "📎 Attachment"
        elif last_msg_row and last_msg_row.message_type == "Offer":
            last_msg = "🏷️ Offer"
        elif last_msg_row and (last_msg_row.message or "").startswith(REQUEST_CARD_MARKER):
            last_msg = "🚗 Car request"
        elif last_msg_row and (last_msg_row.message or "").startswith(AD_CARD_MARKER):
            last_msg = "🚗 Car"
        else:
            last_msg = last_msg_row.message if last_msg_row else None

        unread = frappe.db.count(
            "Chat Message",
            {"room": r.room_id, "sender": other_user, "is_read": 0},
        )

        result.append({
            "room_id": r.room_id,
            "my_role": my_role,
            "other_user": other_user,
            "other_user_full_name": other_info["full_name"],
            "other_user_avatar": other_info["avatar"],
            "last_message": last_msg,
            "last_message_at": str(r.last_message_at) if r.last_message_at else None,
            "unread_count": unread,
        })

    return result


def _get_role_in_room(room_id: str, user: str) -> str:
    row = frappe.db.get_value(
        "Chat Room", room_id, ["sales_user", "buyer"], as_dict=True
    )
    if row:
        if user == row.sales_user:
            return "Sales User"
        if user == row.buyer:
            return "Buyer"
    return _get_role(user)


def _get_role(user: str) -> str:
    roles = frappe.get_roles(user)
    if "Sales User" in roles:
        return "Sales User"
    if "Buyer" in roles:
        return "Buyer"
    return ""


@frappe.whitelist()
def get_unread_total():
    user = frappe.session.user

    result = frappe.db.sql("""
        SELECT COUNT(*) as total
        FROM `tabChat Message` cm
        JOIN `tabChat Room` cr ON cr.name = cm.room
        WHERE cm.sender != %(user)s
          AND cm.is_read = 0
          AND (cr.buyer = %(user)s OR cr.sales_user = %(user)s)
          AND cr.status != 'Archived'
    """, {"user": user}, as_dict=True)

    return {"total": result[0].total}