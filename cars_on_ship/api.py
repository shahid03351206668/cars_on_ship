import frappe
from frappe.utils.password import update_password, check_password
import json
from frappe.utils import cint
from cars_on_ship import profiles
from cars_on_ship.chat import get_or_create_room_for_ad, post_offer_card
from cars_on_ship.cos_notify import _display_name, car_label, notify
from cars_on_ship.currency_rates import SHOWN as SHOWN_CURRENCIES, rate_between

#-----------------------------  kace api    -----------------------------------------------#

#-----------------------------  kace api    -----------------------------------------------#



def make_response(success=True, message="Success", data={}, session_success=True):
    frappe.local.response["message"] = {
        "session_success": session_success,
        "success": success,
        "success_key": cint(success),
        "message": message,
        "data": data,
    }

def create_log(title="App Api", message=""):
    frappe.log_error(title, message)





def _verified_column():
    """SQL for the Ad's "verified auction sheet" flag (0 until that field exists, so listings never break before a migrate)."""
    if frappe.get_meta("Ad").has_field("verified_auction_sheet"):
        return "IFNULL(a.verified_auction_sheet, 0) AS verified_auction_sheet"
    return "0 AS verified_auction_sheet"


def _verification_status_column():
    """SQL for the Ad's verification status (Pending / Verified / Rejected), for the seller's own lists."""
    if frappe.get_meta("Ad").has_field("verification_status"):
        return "IFNULL(a.verification_status, '') AS verification_status"
    return "'' AS verification_status"


def _ad_image_rows(ad_name):
    """An ad's image rows (Ad detail), read by parent so it doesn't depend on
    what the table field on Ad is called (ad_doc.vehicle_images would break if it were
    renamed in the Desk)."""
    return frappe.get_all(
        "Ad detail",
        filters={"parent": ad_name, "parenttype": "Ad"},
        fields=["image", "image_type"],
        order_by="idx asc",
    )


@frappe.whitelist(allow_guest=True)
def get_ad(
    make=None,
    model=None,
    variant=None,
    year_from=None,
    year_to=None,
    price_from=None,
    price_to=None,
    mileage_from=None,
    mileage_to=None,
    eta=None,
    engine_size_from=None,
    engine_size_to=None,
    from_port=None,
    to_port=None,
    from_country=None,
    to_country=None,
    from_city=None,
    to_city=None,
    from_posting_date=None,
    to_posting_date=None,
    vehicle_statuses=None,
    gearboxes=None,
    body_types=None,
    colours=None,
    doors=None,
    seats=None,
    fuel_types=None,
    accelerations=None,
    drive_types=None,
    boot_spaces=None,
    seller_types=None,
    names=None,
    sold=None,
    sort_by=None,
    page_size=None,
    page_offset=None,
):
    # Expired (Deactive) ads never appear in listings. Ads with no status
    # yet (created before statuses existed) still do.
    conditions = ["IFNULL(a.status, '') != 'Deactive'"]
    values = {}

    # A seller's personal cars are shown only on their own profile
    # (get_ads_by_seller) and in My Cars. Looking ads up by name (saved,
    # recently viewed...) still finds them.
    if not names:
        conditions.append("IFNULL(a.personal_car, 0) = 0")

    if names:
        items = [v.strip() for v in names.split(",") if v.strip()]
        if items:
            placeholders = ", ".join(f"%(name_{i})s" for i in range(len(items)))
            conditions.append(f"a.name IN ({placeholders})")
            for i, val in enumerate(items):
                values[f"name_{i}"] = val

    if sold is not None:
        conditions.append("a.sold = %(sold)s")
        values["sold"] = int(sold)

    if make:
        conditions.append("a.make = %(make)s")
        values["make"] = make

    if model:
        conditions.append("a.model = %(model)s")
        values["model"] = model

    if variant:
        conditions.append("a.variant = %(variant)s")
        values["variant"] = variant

    if year_from:
        conditions.append("a.year >= %(year_from)s")
        values["year_from"] = int(year_from)

    if year_to:
        conditions.append("a.year <= %(year_to)s")
        values["year_to"] = int(year_to)

    if price_from:
        conditions.append("IFNULL(a.price_pkr, a.price) >= %(price_from)s")
        values["price_from"] = float(price_from)

    if price_to:
        conditions.append("IFNULL(a.price_pkr, a.price) <= %(price_to)s")
        values["price_to"] = float(price_to)

    if mileage_from:
        conditions.append("a.mileage >= %(mileage_from)s")
        values["mileage_from"] = int(mileage_from)

    if mileage_to:
        conditions.append("a.mileage <= %(mileage_to)s")
        values["mileage_to"] = int(mileage_to)

    if engine_size_from:
        conditions.append("a.engine_size >= %(engine_size_from)s")
        values["engine_size_from"] = int(engine_size_from)

    if engine_size_to:
        conditions.append("a.engine_size <= %(engine_size_to)s")
        values["engine_size_to"] = int(engine_size_to)

    if eta:
        conditions.append("a.eta_days <= %(eta)s")
        values["eta"] = int(eta)

    if from_port:
        conditions.append("a.from_port = %(from_port)s")
        values["from_port"] = from_port

    if to_port:
        conditions.append("a.to_port = %(to_port)s")
        values["to_port"] = to_port

    if from_country:
        conditions.append("a.from_country = %(from_country)s")
        values["from_country"] = from_country

    if to_country:
        conditions.append("a.to_country = %(to_country)s")
        values["to_country"] = to_country

    if from_city:
        conditions.append("a.from_city = %(from_city)s")
        values["from_city"] = from_city

    if to_city:
        conditions.append("a.to_city = %(to_city)s")
        values["to_city"] = to_city

    if from_posting_date:
        conditions.append("DATE(a.creation) >= DATE(%(from_posting_date)s)")
        values["from_posting_date"] = from_posting_date

    if to_posting_date:
        conditions.append("DATE(a.creation) <= DATE(%(to_posting_date)s)")
        values["to_posting_date"] = to_posting_date

    def add_in_filter(field, raw_value, alias="a"):
        if not raw_value:
            return
        items = [v.strip() for v in raw_value.split(",") if v.strip()]
        if not items:
            return
        placeholders = ", ".join(f"%({field}_{i})s" for i in range(len(items)))
        conditions.append(f"{alias}.{field} IN ({placeholders})")
        for i, val in enumerate(items):
            values[f"{field}_{i}"] = val

    add_in_filter("vehicle_status", vehicle_statuses)
    add_in_filter("gearbox", gearboxes)
    add_in_filter("body_type", body_types)
    add_in_filter("colour", colours)
    add_in_filter("doors", doors)
    add_in_filter("seats", seats)
    add_in_filter("fuel_type", fuel_types)
    add_in_filter("acceleration", accelerations)
    add_in_filter("drive_type", drive_types)
    add_in_filter("boot_space", boot_spaces)
    add_in_filter("seller_type", seller_types)

    where_clause = ("WHERE " + " AND ".join(conditions)) if conditions else ""

    # sort_by="views" -> most viewed first (creation breaks ties so paging is
    # stable). page_size/page_offset page the result; omit them for the full
    # list exactly as before.
    order_clause = (
        "IFNULL(a.views, 0) DESC, a.creation DESC"
        if sort_by == "views"
        else "a.creation DESC"
    )
    limit_clause = ""
    if page_size:
        limit_clause = "LIMIT %(page_size)s OFFSET %(page_offset)s"
        values["page_size"] = int(page_size)
        values["page_offset"] = int(page_offset or 0)

    data = frappe.db.sql(
        f"""
        SELECT
            a.name, a.user, a.seller_type, a.boot_space, a.make, a.model, a.colour, a.colour_code,a.variant,
            a.body_type, a.vehicle_status, a.year, a.acceleration,
            a.fuel_type, a.seats, a.doors, a.gearbox, a.description,
            a.from_port, a.to_port, a.from_country, a.to_country, a.from_city, a.to_city,
            a.sold, a.chassis_number, a.price, a.currency, a.mileage, a.eta, a.drive_type,a.creation,
            IFNULL(a.views, 0) AS views,
            {_verified_column()},
            GROUP_CONCAT(ab.image) as images
        FROM `tabAd` a
        LEFT JOIN `tabAd detail` ab ON a.name = ab.parent
        {where_clause}
        GROUP BY a.name
        ORDER BY {order_clause}
        {limit_clause}
        """,
        values=values,
        as_dict=1,
    )

    for row in data:
        row["images"] = row["images"].split(",") if row["images"] else []

    return data






@frappe.whitelist(allow_guest=True)
def get_ad_detail(name):
    data = frappe.db.sql("""
        SELECT
            a.*,
            GROUP_CONCAT(ab.image ORDER BY ab.idx SEPARATOR '||') as images,
            GROUP_CONCAT(IFNULL(ab.image_type, '') ORDER BY ab.idx SEPARATOR '||') as image_types
        FROM `tabAd` a
        LEFT JOIN `tabAd detail` ab ON a.name = ab.parent
        WHERE a.name = %(name)s
        GROUP BY a.name
        ORDER BY a.creation DESC
    """, values={"name": name}, as_dict=1)

    if not data:
        make_response(success=False, message="Ad not found", data={})
        return

    row = data[0]

    if row.get("status") == "Deactive" and not (
        frappe.session.user == row.get("user") or "System Manager" in frappe.get_roles()
    ):
        make_response(success=False, message="Ad not found", data={})
        return

    # The ad's photos (with which ones the seller chose to show on the car card).
    detail_fields = ["image", "image_type"]
    if frappe.get_meta("Ad detail").has_field("show_on_card"):
        detail_fields.append("show_on_card")
    photo_rows = frappe.get_all(
        "Ad detail",
        filters={"parent": name, "parenttype": "Ad"},
        fields=detail_fields,
        order_by="idx asc",
    )
    row["attachments"] = [
        {
            "image": p.image,
            "image_type": p.image_type or None,
            "show_on_card": 1 if p.get("show_on_card") else 0,
        }
        for p in photo_rows
        if p.image
    ]
    # Keep flat images array for backward compatibility
    row["images"] = [p.image for p in photo_rows if p.image]

    features = frappe.get_all(
        "Ad Features",
        filters={"parent": name},
        fields=["features"],
        order_by="idx"
    )
    row["features"] = [f.features for f in features]

    ai_report = frappe.get_all(
        "AI Report",
        filters={"parent": name},
        fields=["image", "tchek_data"],
        order_by="idx"
    )
    row["ai_report"] = ai_report

    # Shown in the ad's gallery toolbar (views + how many users favourited it).
    row["views"] = row.get("views") or 0
    row["favourite_count"] = frappe.db.count("Favourite Ad", {"ad": name})

    # Anyone may see that the auction sheet is verified; what was paid for it is only for the seller.
    if frappe.session.user != row.get("user"):
        for key in ("verification_fee", "verification_payment_entry", "verification_source"):
            row.pop(key, None)

    return row


@frappe.whitelist(allow_guest=True)
def get_userwise_ad():
    user = frappe.session.user
    data = frappe.db.sql(f"""
        SELECT
            a.chassis_number, a.name, a.sold, a.user, a.seller_type, a.boot_space,
            a.make, a.model, a.colour, a.colour_code,
            a.body_type, a.vehicle_status, a.year, a.acceleration,
            a.fuel_type, a.seats, a.doors, a.gearbox, a.description,
            a.price, a.currency, a.mileage, a.drive_type, a.from_port, a.to_port, a.to_city, a.eta,
            a.status, a.expiry_date, a.creation, a.personal_car,
            {_verified_column()}, {_verification_status_column()},
            GROUP_CONCAT(ab.image ORDER BY ab.idx) as images,
            -- '||' (not ',') so file names containing commas stay in one piece
            GROUP_CONCAT(ab.image ORDER BY ab.idx SEPARATOR '||') as image_list,
            GROUP_CONCAT(IFNULL(ab.image_type, '') ORDER BY ab.idx SEPARATOR '||') as image_types
        FROM `tabAd` a
        LEFT JOIN `tabAd detail` ab ON a.name = ab.parent
        WHERE a.user = %(user)s
        GROUP BY a.name
        ORDER BY a.creation DESC
    """, values={"user": user}, as_dict=1)
    return data


@frappe.whitelist()
def get_my_profile(role=None):
    user = frappe.session.user

    if user == "Guest":
        make_response(success=False, message="Not logged in", data={})
        return

    user_roles = frappe.get_roles(user)
    has_buyer = "Buyer" in user_roles
    has_seller = "Sales User" in user_roles

    if not has_buyer and not has_seller:
        make_response(success=False, message="No valid role found (Buyer or Saler)", data={})
        return

    if role and role not in ("buyer", "seller"):
        make_response(success=False, message=f"Unknown role: {role}", data={})
        return
    if role == "buyer" and not has_buyer:
        make_response(success=False, message="User does not have the buyer role", data={})
        return
    if role == "seller" and not has_seller:
        make_response(success=False, message="User does not have the seller role", data={})
        return

    # Dual-role accounts (Sales User + Buyer, the Buyer role granted
    # automatically at signup) never get their own Buyer Profile doc —
    # Saler Profile is the single source of truth for them everywhere,
    # including the Header avatar snippet on the /buyer dashboard. The
    # `role` param above is only used to check the user is ALLOWED to be
    # asking (i.e. actually holds that role) — it no longer picks which
    # doctype gets queried. A Buyer-only account (no Sales User role)
    # still gets its own Buyer Profile as before.
    # an Auction User has everything in their Auction User Profile
    doctype = profiles.AUCTION if "Auction User" in user_roles else ("Saler Profile" if has_seller else "Buyer Profile")

    profile_fields = [
            "name", "user", "full_name", "company", "email", "phone", "whatsapp",
            "website_url", "creation",
            "date_of_birth", "default_port", "shipping_address",
            "billing_address", "preffered_shipping_route",
            "two_factor_authentication", "verification", "image"
    ]
    # Sales Users can hide their identity from buyers (Saler Profile only).
    if frappe.get_meta(doctype).has_field("hide_identity"):
        profile_fields.append("hide_identity")
    # The country picks the currency prices are first shown in.
    if frappe.get_meta(doctype).has_field("country"):
        profile_fields.append("country")

    profile = frappe.db.get_value(doctype, filters={"user": user}, fieldname=profile_fields, as_dict=True)

    if not profile:
        make_response(success=False, message=f"Profile not found in {doctype}", data={})
        return

    profile["doctype"] = doctype
    return profile

@frappe.whitelist()
def get_favorite_ads():
    """Get all favorite ads for the current user"""
    user = frappe.session.user

    favorites = frappe.get_list(
        "Favourite Ad",
        filters={"user": user},
        fields=["name", "ad", "user"],
        order_by="creation desc"
    )

    return favorites


@frappe.whitelist()
def toggle_favorite():
    """Create or delete a Favourite Ad record"""
    resp = frappe._dict(json.loads(frappe.request.data))
    frappe.log_error("Toggle Favorite API", f"Received: {resp}")

    user = frappe.session.user

    # Nobody can favourite (or un-favourite) their own listing.
    if frappe.db.get_value("Ad", resp.ad, "user") == user:
        frappe.throw("You can't favourite your own listing.", frappe.PermissionError)

    existing = frappe.db.exists("Favourite Ad", {"user": user, "ad": resp.ad})

    if existing:
        frappe.delete_doc("Favourite Ad", existing, ignore_permissions=True)
        return {"status": "success", "is_favorite": False}
    else:
        frappe.get_doc({
            "doctype": "Favourite Ad",
            "user": user,
            "ad": resp.ad,
        }).insert(ignore_permissions=True)
        return {"status": "success", "is_favorite": True}


def _live_amount(offer):
    """An offer in the currency of its ad at the latest exchange rate (the amount the buyer typed stays as it is).
    `offer` is a row (dict) or a document."""
    from cars_on_ship.currency_rates import offer_in_ad_currency

    get = offer.get if isinstance(offer, dict) else (lambda k: getattr(offer, k, None))
    return offer_in_ad_currency(get("amount"), get("currency"), _ad_currency(get("ad")))


def _ad_currency(ad_name):
    """The currency an ad is priced in (PKR for ads made before currencies existed)."""
    return frappe.db.get_value("Ad", ad_name, "currency") or "PKR"


@frappe.whitelist()
def create_offer():
    """Create a new offer for an ad. Always inserts a new record —
    no longer checks for or updates an existing offer.

    A Chat Room between the buyer and the ad's seller is created (or
    reused, if one already exists) BEFORE the Offer itself is inserted.
    This guarantees an Offer never exists without a corresponding chat
    thread the seller can respond in. get_or_create_room_for_ad() is the
    exact same helper the "Message" button's /get_or_create_room endpoint
    uses (see chat.py), so this always resolves to the same room_id a
    buyer/seller pair would get from messaging directly.
    """
    resp = frappe._dict(json.loads(frappe.request.data))
    frappe.log_error("Create Offer API", f"Received: {resp}")

    user = frappe.session.user
    amount = float(resp.amount)
    ad_name = resp.ad

    if not frappe.db.exists("Ad", ad_name):
        make_response(success=False, message=f"Ad '{ad_name}' not found", data={})
        return

    if frappe.db.get_value("Ad", ad_name, "status") == "Deactive":
        make_response(success=False, message="This ad is no longer available", data={})
        return

    if amount <= 0:
        make_response(success=False, message="Offer amount must be greater than 0", data={})
        return

    # The buyer types the offer in their own currency and that amount is what is kept. Its value in the ad's currency
    # is never saved: it is worked out at the latest rate whenever it is shown (see _live_amount).
    offer_currency = resp.get("currency") or "PKR"
    if offer_currency not in SHOWN_CURRENCIES:
        make_response(success=False, message="That currency is not supported", data={})
        return
    ad_currency = _ad_currency(ad_name)
    rate = rate_between(offer_currency, ad_currency)
    if not rate:
        make_response(success=False, message="Exchange rates are not available right now, please try again in a few minutes", data={})
        return

    ad_owner = frappe.db.get_value("Ad", ad_name, "user")
    if ad_owner == user:
        make_response(success=False, message="You cannot make an offer on your own ad", data={})
        return

    # Create (or reuse) the chat room FIRST, before touching the Offer
    # doctype at all — if room creation fails for any reason, no Offer
    # gets inserted either.
    room_id = get_or_create_room_for_ad(ad_name, user)

    offer = frappe.get_doc({
        "doctype": "Offer",
        "user": user,
        "amount": amount,
        "currency": offer_currency,
        "ad": ad_name,
        "status": "Active"
    })
    offer.insert(ignore_permissions=True)
    # tell the seller about the new offer
    try:
        notify(
            ad_owner,
            "offer_received",
            "New offer",
            f"{_display_name(user)} offered {offer_currency} {amount:,.0f} on {car_label(ad_name)}",
            link="/seller/offers",
            actor=user,
            reference_doctype="Offer",
            reference_name=offer.name,
        )
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Offer notification failed")
    frappe.db.commit()

    # Put the offer in the chat as a card for the seller to see right away.
    post_offer_card(room_id, offer.name, user)

    return {
        "status": "success",
        "offer_id": offer.name,
        "room_id": room_id,
        "message": f"Offer of {offer_currency} {amount:,.0f} has been submitted successfully",
        "action": "created"
    }

@frappe.whitelist()
def get_existing_offer():
    """Get the current user's ACTIVE offer for this ad, if one exists.

    Previously this matched on {"user": user, "ad": ad_name} alone, so a
    Cancelled (or any other non-Active) offer was still returned — which
    incorrectly locked the "Make an Offer" form and showed the "submitted
    successfully" box even after the offer had been cancelled. Adding
    "status": "Active" to the filter means a Cancelled offer is treated
    exactly like having no existing offer at all, so the buyer can submit
    a new one.
    """
    resp = frappe._dict(json.loads(frappe.request.data))

    user = frappe.session.user
    ad_name = resp.ad

    existing_offer = frappe.db.exists(
        "Offer",
        {"user": user, "ad": ad_name, "status": "Active"},
    )

    if existing_offer:
        offer = frappe.get_doc("Offer", existing_offer)
        return {
            "name": offer.name,
            "amount": offer.amount,
            "currency": offer.currency or "PKR",
            "amount_in_ad_currency": _live_amount(offer),
            "ad_currency": _ad_currency(offer.ad),
            "creation": offer.creation,
            "status": offer.status,
        }

    return {}


@frappe.whitelist()
def cancel_offer():
    """Cancel an existing offer (soft-cancel — keeps the record, just flips its status)"""
    resp = frappe._dict(json.loads(frappe.request.data))
    frappe.log_error("Cancel Offer API", f"Received: {resp}")

    user = frappe.session.user
    offer_id = resp.offer_id

    offer = frappe.db.exists("Offer", {"name": offer_id, "user": user})

    if not offer:
        return make_response(success=False, message="Offer not found or doesn't belong to you", data={})

    frappe.db.set_value("Offer", offer_id, "status", "Cancelled")
    frappe.db.commit()

    return {
        "status": "success",
        "message": "Offer cancelled successfully"
    }


@frappe.whitelist()
def get_user_offers():
    """Fetch all offers for the current user with related Ad details."""
    user = frappe.session.user

    try:
        offers = frappe.get_list(
            "Offer",
            filters={"user": user},
            fields=["name", "ad", "amount", "currency", "creation", "status"],
            order_by="creation desc"
        )

        if not offers:
            return []

        result = []
        for offer in offers:
            ad_doc = frappe.get_doc("Ad", offer["ad"])
            result.append({
                "name": offer["name"],
                "ad": offer["ad"],
                "user": user,
                "amount": offer["amount"], "currency": offer.get("currency") or "PKR", "amount_in_ad_currency": _live_amount(offer), "ad_currency": _ad_currency(offer["ad"]),
                "creation": offer["creation"],
                "make": ad_doc.make,
                "model": ad_doc.model,
                "year": ad_doc.year,
                "image": ad_doc.images[0]["image"] if ad_doc.images else None,
                "chassisNo": ad_doc.vin or "N/A",
                "importerName": ad_doc.user,
                "eta": ad_doc.eta or "N/A",
                "dealStatus": offer.get("status", "active"),
                "expiryDate": None,
            })

        return result

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "get_user_offers")
        make_response(success=False, message=f"Error fetching offers: {str(e)}", data=[])
        return


@frappe.whitelist()
def get_user_offers_by_status(status=None):
    if not status:
        request_data = json.loads(frappe.request.data)
        status = request_data.get("status")

    """Fetch offers for current user, optionally filtered by status (active,
    cancelled, expired, accepted) — status="all" (or any other unrecognized
    value) returns every one of the user's offers regardless of status."""
    user = frappe.session.user

    try:
        status_map = {
            "active": "Active",
            "cancelled": "Cancelled",
            "expired": "Expired",
            "accepted": "Accepted",
        }

        if status == "all":
            offers = frappe.db.sql("""
                SELECT name, ad, amount, currency, creation, status
                FROM `tabOffer`
                WHERE user = %(user)s
                ORDER BY creation DESC
            """, {"user": user}, as_dict=True)
        else:
            offer_status = status_map.get(status, "Active")
            offers = frappe.db.sql("""
                SELECT name, ad, amount, currency, creation, status
                FROM `tabOffer`
                WHERE status = %(status)s
                  AND user = %(user)s
                ORDER BY creation DESC
            """, {"status": offer_status, "user": user}, as_dict=True)

        if not offers:
            return []

        result = []
        for offer in offers:
            try:
                ad_doc = frappe.get_doc("Ad", offer["ad"])

                exterior_image = None
                interior_image = None
                fallback_image = None

                for i in _ad_image_rows(ad_doc.name):
                    if not i.image:
                        continue
                    if i.image_type == "Exterior" and not exterior_image:
                        exterior_image = i.image
                    elif i.image_type == "Interior" and not interior_image:
                        interior_image = i.image
                    elif not fallback_image:
                        fallback_image = i.image

                # Prefer Exterior, then Interior, then any other image
                cover_image = exterior_image or interior_image or fallback_image

                result.append({
                    "name": offer["name"],
                    "ad": offer["ad"],
                    "user": user,
                    "amount": offer["amount"], "currency": offer.get("currency") or "PKR", "amount_in_ad_currency": _live_amount(offer), "ad_currency": _ad_currency(offer["ad"]),
                    "creation": offer["creation"],
                    "make": ad_doc.make,
                    "model": ad_doc.model,
                    "year": ad_doc.year,
                    "price": ad_doc.price,
                    "image": cover_image,
                    "chassisNo": ad_doc.chassis_number or "N/A",
                    "importerName": ad_doc.user,
                    "eta": ad_doc.eta or "N/A",
                    "dealStatus": offer.get("status", "Active").lower(),
                    "expiryDate": None,
                    # Per-ad toggle — BuyerMyOffer.tsx hides the Message
                    # button in the Message Seller column when the seller
                    # didn't enable chat for this specific ad.
                    "system_chat": ad_doc.enable_system_chat,
                })
            except frappe.DoesNotExistError:
                continue

        return result

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "get_user_offers_by_status")
        make_response(success=False, message=f"Error fetching offers by status: {str(e)}", data=[])
        return

@frappe.whitelist()
def get_offers_for_ad(ad_name=None):
    if not ad_name:
        try:
            request_data = json.loads(frappe.request.data)
            ad_name = request_data.get("ad_name")
        except Exception:
            pass

    if not ad_name:
        make_response(success=False, message="ad_name is required", data=[])
        return

    try:
        offers = frappe.db.sql("""
            SELECT name, ad, user, amount, currency, creation, status
            FROM `tabOffer`
            WHERE ad = %(ad_name)s
            ORDER BY creation DESC
        """, {"ad_name": ad_name}, as_dict=True)

        if not offers:
            return []

        result = []
        for offer in offers:
            try:
                buyer = frappe.db.get_value(
                    "Buyer Profile",
                    {"user": offer["user"]},
                    ["full_name", "image"],
                    as_dict=True,
                )
                if not buyer:
                    # A Seller can also hold the Buyer role and place
                    # Offers without ever getting their own Buyer Profile
                    # (dual-role accounts use Saler Profile as their single
                    # source of truth — see get_my_profile). Fall back to
                    # their Saler Profile so the offer still shows a name
                    # and avatar instead of the raw user id.
                    buyer = frappe.db.get_value(
                        "Saler Profile",
                        {"user": offer["user"]},
                        ["full_name", "image"],
                        as_dict=True,
                    )
                # an Auction User's details are in their own profile
                buyer = profiles.auction_profile(offer["user"], ["full_name", "image"]) or buyer or {}
            except Exception:
                buyer = {}

            result.append({
                "name": offer["name"],
                "ad": offer["ad"],
                "user": offer["user"],
                "buyerName": buyer.get("full_name") or offer["user"],
                "buyerAvatar": buyer.get("image") or None,
                "buyerPhone": frappe.db.get_value("User", offer["user"], "phone"),
                "amount": offer["amount"], "currency": offer.get("currency") or "PKR", "amount_in_ad_currency": _live_amount(offer), "ad_currency": _ad_currency(offer["ad"]),
                "creation": str(offer["creation"]),
                "status": offer.get("status", "Active"),
            })

        return result

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "get_offers_for_ad")
        make_response(success=False, message=f"Error fetching offers for ad: {str(e)}", data=[])
        
        return

@frappe.whitelist()
def get_active_deal_partners():
    """
    Returns the user ids the current user currently has an ACTIVE deal
    with — i.e. an Offer with status "Active" — regardless of which side
    of that deal the current user is on:
 
      - As the Buyer: Offer.user == me, the ad's owner is the "other" party.
      - As the Seller: Ad.user == me, the offer's buyer is the "other" party.
 
    This is what powers the "My Deals" inbox filter in
    BuyerMessages.tsx / SellerMessages.tsx — both pages use a single
    unified inbox (a room can have the current user as either Buyer or
    Sales User), so "does this conversation have an active deal behind
    it" has to be checked in both directions, not just one.
    """
    user = frappe.session.user
 
    rows = frappe.db.sql("""
        SELECT a.user AS other_user
        FROM `tabOffer` o
        JOIN `tabAd` a ON a.name = o.ad
        WHERE o.status = 'Active' AND o.user = %(user)s
 
        UNION
 
        SELECT o.user AS other_user
        FROM `tabOffer` o
        JOIN `tabAd` a ON a.name = o.ad
        WHERE o.status = 'Active' AND a.user = %(user)s
    """, {"user": user}, as_dict=True)
 
    return [r.other_user for r in rows if r.other_user and r.other_user != user]
 

def _notify_buyer_of_answer(offer, notification_type, title, verb):
    """Tell the buyer their offer was accepted / rejected by the seller."""
    try:
        notify(
            offer.user,
            notification_type,
            title,
            f"{_display_name(frappe.session.user)} {verb} your offer of {offer.currency or 'PKR'} {offer.amount:,.0f} on {car_label(offer.ad)}",
            link="/buyer/myoffer",
            actor=frappe.session.user,
            reference_doctype="Offer",
            reference_name=offer.name,
        )
    except Exception:
        frappe.log_error(frappe.get_traceback(), "Offer answer notification failed")


@frappe.whitelist()
def accept_offer():
    """Seller accepts a buyer's Active offer on one of their ads.

    Unlike cancel_offer (which checks the offer belongs to the BUYER
    calling it), this checks the offer's Ad belongs to the SELLER calling
    it — accepting/holding is a seller action on someone else's offer, not
    the buyer managing their own.
    """
    resp = frappe._dict(json.loads(frappe.request.data))
    offer_id = resp.offer_id

    if not offer_id:
        make_response(success=False, message="offer_id is required", data={})
        return

    offer = frappe.db.get_value("Offer", offer_id, ["name", "ad", "status", "user", "amount", "currency"], as_dict=True)
    if not offer:
        make_response(success=False, message="Offer not found", data={})
        return

    ad_owner = frappe.db.get_value("Ad", offer.ad, "user")
    if ad_owner != frappe.session.user:
        make_response(success=False, message="You don't have permission to accept this offer", data={})
        return

    if offer.status not in ("Active", "On Hold"):
        make_response(
            success=False,
            message=f"Only Active or On Hold offers can be accepted (this offer is {offer.status})",
            data={},
        )
        return

    frappe.db.set_value("Offer", offer_id, "status", "Accepted")
    _notify_buyer_of_answer(offer, "offer_accepted", "Offer accepted", "accepted")
    frappe.db.commit()

    return {
        "status": "success",
        "message": "Offer accepted successfully",
    }


@frappe.whitelist()
def hold_offer():
    """Seller places a buyer's Active offer on hold — same permission model
    as accept_offer (must own the Ad, not the offer)."""
    resp = frappe._dict(json.loads(frappe.request.data))
    offer_id = resp.offer_id

    if not offer_id:
        make_response(success=False, message="offer_id is required", data={})
        return

    offer = frappe.db.get_value("Offer", offer_id, ["name", "ad", "status"], as_dict=True)
    if not offer:
        make_response(success=False, message="Offer not found", data={})
        return

    ad_owner = frappe.db.get_value("Ad", offer.ad, "user")
    if ad_owner != frappe.session.user:
        make_response(success=False, message="You don't have permission to update this offer", data={})
        return

    if offer.status != "Active":
        make_response(
            success=False,
            message=f"Only Active offers can be put on hold (this offer is {offer.status})",
            data={},
        )
        return

    frappe.db.set_value("Offer", offer_id, "status", "On Hold")
    frappe.db.commit()

    return {
        "status": "success",
        "message": "Offer placed on hold",
    }


@frappe.whitelist()
def reject_offer():
    """Seller rejects a buyer's Active/On Hold offer — same permission
    model as accept_offer/hold_offer (must own the Ad, not the offer)."""
    resp = frappe._dict(json.loads(frappe.request.data))
    offer_id = resp.offer_id

    if not offer_id:
        make_response(success=False, message="offer_id is required", data={})
        return

    offer = frappe.db.get_value("Offer", offer_id, ["name", "ad", "status", "user", "amount", "currency"], as_dict=True)
    if not offer:
        make_response(success=False, message="Offer not found", data={})
        return

    ad_owner = frappe.db.get_value("Ad", offer.ad, "user")
    if ad_owner != frappe.session.user:
        make_response(success=False, message="You don't have permission to reject this offer", data={})
        return

    if offer.status not in ("Active", "On Hold"):
        make_response(
            success=False,
            message=f"Only Active or On Hold offers can be rejected (this offer is {offer.status})",
            data={},
        )
        return

    frappe.db.set_value("Offer", offer_id, "status", "Rejected")
    _notify_buyer_of_answer(offer, "offer_rejected", "Offer rejected", "rejected")
    frappe.db.commit()

    return {
        "status": "success",
        "message": "Offer rejected",
    }


@frappe.whitelist(allow_guest=True)
def get_cars_under_offers(to_country=None):
    """Public: cars that currently have live offers (Active / On Hold), most
    offers first. Expired, sold and personal-car ads are left out. With
    to_country, only cars coming to that country."""
    return frappe.db.sql("""
        SELECT a.name AS ad, COUNT(o.name) AS offers
        FROM `tabAd` a
        JOIN `tabOffer` o ON o.ad = a.name
        WHERE o.status IN ('Active', 'On Hold')
          AND IFNULL(a.status, '') != 'Deactive'
          AND IFNULL(a.personal_car, 0) = 0
          AND IFNULL(a.sold, 0) = 0
          AND (%(c)s = '' OR a.to_country = %(c)s)
        GROUP BY a.name
        ORDER BY offers DESC, MAX(o.creation) DESC
        LIMIT 60
    """, {"c": to_country or ""}, as_dict=True)


@frappe.whitelist()
def get_seller_offers_count():
    user = frappe.session.user
    result = frappe.db.sql("""
        SELECT COUNT(*) as total
        FROM `tabOffer` o
        JOIN `tabAd` a ON a.name = o.ad
        WHERE a.user = %(user)s
          AND o.status = 'Active'
    """, {"user": user}, as_dict=True)
    return {"total": result[0].total}


@frappe.whitelist()
def get_seller_message_stats():
    user = frappe.session.user
    result = frappe.db.sql("""
        SELECT
            SUM(CASE WHEN cm.is_read = 1 AND cm.sender != %(user)s THEN 1 ELSE 0 END) as total_read,
            SUM(CASE WHEN cm.is_read = 0 AND cm.sender != %(user)s THEN 1 ELSE 0 END) as total_unread
        FROM `tabChat Message` cm
        JOIN `tabChat Room` cr ON cr.name = cm.room
        WHERE cr.sales_user = %(user)s
    """, {"user": user}, as_dict=True)

    row = result[0] if result else {}
    return {
        "read": int(row.get("total_read") or 0),
        "unread": int(row.get("total_unread") or 0),
    }


@frappe.whitelist()
def get_sales_users():
    """Return all users who have the 'Sales User' role."""
    users = frappe.db.sql("""
        SELECT DISTINCT
            u.name,
            u.full_name,
            u.user_image
        FROM `tabUser` u
        INNER JOIN `tabHas Role` hr ON hr.parent = u.name
        WHERE hr.role = 'Sales User'
          AND u.enabled = 1
        ORDER BY u.creation DESC
    """, as_dict=True)
    return users


@frappe.whitelist(allow_guest=True)
def get_seller_profile(user=None,):
    """Fetch a Saler Profile by user field."""
    if not user:
        make_response(success=False, message="user is required", data={})
        return

    seller_fields = ["name", "user", "full_name", "company", "phone", "whatsapp", "website_url", "image", "creation"]
    # an Auction User is listed from their own profile, everyone else from the Saler Profile
    seller_doctype = profiles.AUCTION if frappe.db.exists(profiles.AUCTION, {"user": user}) else "Saler Profile"
    has_hide = frappe.get_meta(seller_doctype).has_field("hide_identity")
    if has_hide:
        seller_fields.append("hide_identity")

    profile = frappe.db.get_value(
        seller_doctype,
        filters={"user": user},
        fieldname=seller_fields,
        as_dict=True
    )

    if not profile:
        make_response(success=False, message=f"Seller profile not found for user: {user}", data={})
        return

    # A seller who hides their identity isn't named or pictured to buyers/guests.
    # (Phone / WhatsApp stay: they are shown or not by each ad's own contact options.)
    if profile.get("hide_identity") and user != frappe.session.user:
        profile["full_name"] = "Identity Hidden"
        profile["company"] = None
        profile["image"] = None

    from cars_on_ship.chat import seller_response_summary

    profile["cars_imported"] = frappe.db.count("Ad", {"user": user})
    profile["response_time"] = seller_response_summary(user) or None

    return profile


@frappe.whitelist(allow_guest=True)
def get_all_sellers():
    """
    Returns every Saler Profile for the buyer-facing "Importers" tab, each
    enriched with how many Ads that seller currently has listed. allow_guest
    matches get_seller_profile above — this is the same public-facing
    profile info already shown on ad detail pages, just listed in bulk.
    """
    fields = ["name", "user", "full_name", "email", "image", "creation", "verification"]
    # Auction Users are listed from their own profile; their old Saler Profile (if any) is not listed twice
    auction_rows = frappe.get_all(profiles.AUCTION, fields=fields)
    auction_users = {p.user for p in auction_rows}
    sellers = [p for p in frappe.get_all("Saler Profile", fields=fields) if p.user not in auction_users]
    all_profiles = sorted(sellers + list(auction_rows), key=lambda p: str(p.creation or ""), reverse=True)

    if not all_profiles:
        return []

    user_names = [p.user for p in all_profiles if p.user]

    # Ad count per seller, in one query rather than one-per-profile.
    counts_raw = frappe.get_all(
        "Ad",
        filters={"user": ["in", user_names]},
        fields=["user", "count(name) as cnt"],
        group_by="user",
    ) if user_names else []
    counts = {row.user: row.cnt for row in counts_raw}

    result = []
    for p in all_profiles:
        result.append({
            "user": p.user,
            "full_name": p.full_name or p.user,
            "email": p.email,
            "image": p.image,
            "creation": str(p.creation) if p.creation else None,
            "verified": bool(p.verification),
            "cars_listed": counts.get(p.user, 0),
        })

    return result


@frappe.whitelist()
def get_seller_profile_detail(user=None):
    """
    Full Saler Profile detail for the buyer-facing Importer Detail page.

    Deliberately NOT allow_guest — unlike get_seller_profile / get_all_sellers
    above (which only expose name/phone/image for the public ad-detail page
    and Importers list), this additionally returns date_of_birth,
    nationality, default_port, shipping_address, billing_address, and
    preffered_shipping_route, so the caller must have a real session.
    """
    if frappe.session.user == "Guest":
        make_response(success=False, message="Login required", data={})
        return

    if not user:
        make_response(success=False, message="user is required", data={})
        return

    profile = frappe.db.get_value(
        profiles.AUCTION if frappe.db.exists(profiles.AUCTION, {"user": user}) else "Saler Profile",
        filters={"user": user},
        fieldname=[
            "name", "user", "full_name", "email", "phone", "whatsapp", "image",
            "creation", "date_of_birth", "country", "default_port",
            "shipping_address", "billing_address", "preffered_shipping_route",
            "verification",
        ],
        as_dict=True,
    )

    if not profile:
        make_response(success=False, message=f"Seller profile not found for user: {user}", data={})
        return

    profile["cars_listed"] = frappe.db.count("Ad", {"user": user})
    profile["verified"] = bool(profile.get("verification"))

    return profile


@frappe.whitelist()
def get_ads_by_seller(user=None):
    """
    A single seller's Ad listing, for the car grid on the buyer-facing
    Importer Detail page. Login-gated for the same reason as
    get_seller_profile_detail above — this is only ever fetched alongside
    that detail call, not as a standalone public listing (get_ad / the
    public /cars grid already cover that case for guests).
    """
    if frappe.session.user == "Guest":
        make_response(success=False, message="Login required", data=[])
        return

    if not user:
        make_response(success=False, message="user is required", data=[])
        return

    data = frappe.db.sql(f"""
        SELECT
            a.chassis_number, a.name, a.sold, a.user, a.seller_type, a.boot_space,
            a.make, a.model, a.colour, a.colour_code, a.variant,
            a.body_type, a.vehicle_status, a.year, a.acceleration,
            a.fuel_type, a.seats, a.doors, a.gearbox, a.description,
            a.price, a.currency, a.mileage, a.drive_type, a.from_port, a.to_port, a.to_city, a.eta,
            a.creation, {_verified_column()},
            GROUP_CONCAT(ab.image ORDER BY ab.idx) as images
        FROM `tabAd` a
        LEFT JOIN `tabAd detail` ab ON a.name = ab.parent
        WHERE a.user = %(user)s
          AND (IFNULL(a.status, '') != 'Deactive' OR a.user = %(me)s)
        GROUP BY a.name
        ORDER BY a.creation DESC
    """, values={"user": user, "me": frappe.session.user}, as_dict=1)

    for row in data:
        row["images"] = row["images"].split(",") if row["images"] else []

    return data


@frappe.whitelist()
def get_seller_ads_with_offers():
    """Returns list of ad names that belong to the seller and have at least one active offer."""
    user = frappe.session.user
    result = frappe.db.sql("""
        SELECT DISTINCT o.ad
        FROM `tabOffer` o
        JOIN `tabAd` a ON a.name = o.ad
        WHERE a.user = %(user)s
          AND o.status = 'Active'
    """, {"user": user}, as_dict=True)
    return [r.ad for r in result]


@frappe.whitelist()
def get_seller_active_offers():
    """
    Every Active offer on any ad owned by the current seller, across ALL
    of their ads — powers the "Active Offers" card on the seller Wallet
    page. Same cover-image precedence as get_seller_offer_ads, and the
    same Buyer Profile -> Saler Profile fallback for buyer name/avatar as
    get_offers_for_ad (a dual-role seller can place offers without ever
    having their own Buyer Profile).
    """
    user = frappe.session.user

    offers = frappe.db.sql("""
        SELECT o.name, o.ad, o.user, o.amount, o.currency, o.creation
        FROM `tabOffer` o
        JOIN `tabAd` a ON a.name = o.ad
        WHERE a.user = %(user)s AND o.status = 'Active'
        ORDER BY o.creation DESC
    """, {"user": user}, as_dict=True)

    if not offers:
        return []

    result = []
    for offer in offers:
        ad_doc = frappe.get_doc("Ad", offer["ad"])

        exterior_image = None
        interior_image = None
        fallback_image = None
        for i in _ad_image_rows(ad_doc.name):
            if not i.image:
                continue
            if i.image_type == "Exterior" and not exterior_image:
                exterior_image = i.image
            elif i.image_type == "Interior" and not interior_image:
                interior_image = i.image
            elif not fallback_image:
                fallback_image = i.image
        cover_image = exterior_image or interior_image or fallback_image

        try:
            buyer = frappe.db.get_value(
                "Buyer Profile", {"user": offer["user"]}, ["full_name", "image"], as_dict=True
            )
            if not buyer:
                buyer = frappe.db.get_value(
                    "Saler Profile", {"user": offer["user"]}, ["full_name", "image"], as_dict=True
                )
            # an Auction User's details are in their own profile
            buyer = profiles.auction_profile(offer["user"], ["full_name", "image"]) or buyer or {}
        except Exception:
            buyer = {}

        result.append({
            "name": offer["name"],
            "ad": offer["ad"],
            "make": ad_doc.make,
            "model": ad_doc.model,
            "year": ad_doc.year,
            "image": cover_image,
            "amount": offer["amount"], "currency": offer.get("currency") or "PKR", "amount_in_ad_currency": _live_amount(offer), "ad_currency": _ad_currency(offer["ad"]),
            "creation": str(offer["creation"]),
            "buyerName": buyer.get("full_name") or offer["user"],
            "buyerAvatar": buyer.get("image") or None,
        })

    return result


@frappe.whitelist()
def get_seller_offer_ads():
    """
    Ads owned by the current seller that have at least one Offer against
    them, regardless of that offer's status — powers the Offers page's
    top-level ad list (each row expands to show its own offers). Ordered
    by the most recent offer on each ad.
    """
    user = frappe.session.user

    rows = frappe.db.sql("""
        SELECT a.name, COUNT(o.name) AS offer_count, MAX(o.creation) AS last_offer
        FROM `tabAd` a
        JOIN `tabOffer` o ON o.ad = a.name
        WHERE a.user = %(user)s
        GROUP BY a.name
        ORDER BY last_offer DESC
    """, {"user": user}, as_dict=True)

    if not rows:
        return []

    result = []
    for row in rows:
        ad_doc = frappe.get_doc("Ad", row["name"])

        # Same Exterior > Interior > any-other precedence as
        # get_user_offers_by_status, so the cover photo here always
        # matches what the buyer-side pages show for the same ad.
        exterior_image = None
        interior_image = None
        fallback_image = None
        for i in _ad_image_rows(ad_doc.name):
            if not i.image:
                continue
            if i.image_type == "Exterior" and not exterior_image:
                exterior_image = i.image
            elif i.image_type == "Interior" and not interior_image:
                interior_image = i.image
            elif not fallback_image:
                fallback_image = i.image
        cover_image = exterior_image or interior_image or fallback_image

        result.append({
            "name": ad_doc.name,
            "make": ad_doc.make,
            "model": ad_doc.model,
            "year": ad_doc.year,
            "price": ad_doc.price,
            "currency": ad_doc.currency or "PKR",
            "sold": ad_doc.sold,
            "image": cover_image,
            "offer_count": row["offer_count"],
            "last_offer": str(row["last_offer"]) if row.get("last_offer") else None,
        })

    return result


# ─────────────────────────────────────────────────────────────────────────────
# TCHEK AI DAMAGE DETECTION — ADD THESE FUNCTIONS TO YOUR api.py
# ─────────────────────────────────────────────────────────────────────────────
# Prerequisites:
#   1. Create "Tchek Settings" Single DocType with field: api_key (Data, mandatory)
#   2. Add field "tchek_id" (Data) to Ad DocType
#   3. Add field "tchek_data" (Long Text) to "AI Report" child DocType
# ─────────────────────────────────────────────────────────────────────────────

import requests as http_requests

TCHEK_BASE_URL = "https://alto.tchek.fr/apiV1"


def get_tchek_api_key():
    """Fetch Tchek API key from Tchek Settings single DocType.

    Returns None (rather than throwing) when unset — the caller is
    responsible for turning that into a make_response(success=False, ...)
    so the frontend always gets JSON back instead of a raised exception.
    """
    return frappe.db.get_single_value("Tchek Settings", "api_key")


@frappe.whitelist(allow_guest=True)
def submit_tchek_inspection():
    """
    Called by frontend when user clicks 'Generate AI Report'.
    1. Fetches ad image URLs
    2. Converts relative URLs to absolute
    3. Filters to only jpg/jpeg/png (skips webp)
    4. Calls Tchek POST /damage/vehicle
    5. Saves tchekId to Ad.tchek_id
    6. Returns tchekId to frontend
    """
    try:
        resp = frappe._dict(json.loads(frappe.request.data))
        ad_name = resp.ad_name

        if not ad_name:
            make_response(success=False, message="ad_name is required", data={})
            return

        # ── Fetch images for this ad ──────────────────────────────────────
        images = frappe.get_all(
            "Ad detail",
            filters={"parent": ad_name},
            fields=["image"],
            order_by="idx"
        )

        if not images:
            make_response(success=False, message="No images found for this ad", data={})
            return

        # ── Build absolute public URLs ────────────────────────────────────
        server_url = "http://161.35.44.165"
        absolute_urls = []

        for img in images:
            url = img.image
            if not url:
                continue
            # Make relative URLs absolute
            if not url.startswith("http"):
                url = f"{server_url}{url}"
            # Skip webp — Tchek does not support it
            lower = url.lower().split("?")[0]
            if lower.endswith(".webp"):
                frappe.log_error(
                    "Tchek Inspection",
                    f"Skipping webp image: {url}"
                )
                continue
            absolute_urls.append(url)

        if not absolute_urls:
            make_response(
                success=False,
                message=(
                    "No supported images found (jpg/jpeg/png). "
                    "WebP images are not supported by the AI detection system."
                ),
                data={}
            )
            return

        # ── Call Tchek API ────────────────────────────────────────────────
        api_key = get_tchek_api_key()

        if not api_key:
            make_response(
                success=False,
                message="Tchek API key not configured. Please set it in Tchek Settings.",
                data={}
            )
            return

        tchek_response = http_requests.post(
            f"{TCHEK_BASE_URL}/damage/vehicle",
            json={"urls": absolute_urls},
            headers={
                "X-API-Key": api_key,
                "Content-Type": "application/json",
            },
            timeout=30
        )

        if not tchek_response.ok:
            frappe.log_error(
                "Tchek API Error",
                f"Status {tchek_response.status_code}: {tchek_response.text}"
            )
            make_response(
                success=False,
                message=f"Tchek API returned error {tchek_response.status_code}. Please try again.",
                data={}
            )
            return

        tchek_data = tchek_response.json()
        tchek_id = tchek_data.get("tchekId")

        if not tchek_id:
            make_response(success=False, message="Tchek did not return a tchekId. Please try again.", data={})
            return

        # ── Save tchekId to Ad ────────────────────────────────────────────
        frappe.db.set_value("Ad", ad_name, "tchek_id", tchek_id)
        frappe.db.commit()

        frappe.log_error(
            "Tchek Inspection Submitted",
            f"Ad: {ad_name} | tchekId: {tchek_id} | Images: {len(absolute_urls)}"
        )

        make_response(
            success=True,
            message="Inspection submitted",
            data={
                "tchek_id": tchek_id,
                "image_count": len(absolute_urls),
                "status": "submitted"
            }
        )
        return

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "submit_tchek_inspection")
        make_response(success=False, message=f"Failed to submit inspection: {str(e)}", data={})
        return


@frappe.whitelist(allow_guest=True)
def get_tchek_report():
    """
    Frontend polls this every 5 seconds after submitting inspection.
    Returns report data if webhook has already saved it, otherwise returns pending.
    """
    ad_name = frappe.form_dict.get("ad_name")

    if not ad_name:
        make_response(success=False, message="ad_name is required", data={})
        return

    # Check if AI Report rows exist for this ad (webhook has fired and saved data)
    ai_report_rows = frappe.get_all(
        "AI Report",
        filters={"parent": ad_name},
        fields=["image", "tchek_data"],
        order_by="idx"
    )

    # Check if any row has tchek_data (meaning webhook has been processed)
    rows_with_data = [r for r in ai_report_rows if r.get("tchek_data")]

    if rows_with_data:
        return {
            "status": "ready",
            "report": rows_with_data
        }

    # Also check if tchek_id is set (inspection was submitted but webhook not yet received)
    tchek_id = frappe.db.get_value("Ad", ad_name, "tchek_id")

    if tchek_id:
        return {
            "status": "pending",
            "tchek_id": tchek_id
        }

    return {
        "status": "not_started"
    }


@frappe.whitelist(allow_guest=True)
def tchek_webhook():
    """
    Webhook endpoint called by Tchek when detection is finished.
    Receives full dataAPI with partsCondition and saves to AI Report child table.

    Configure this URL in Tchek:
        PUT https://alto.tchek.fr/apiV1/eventmanager/configwebhook
        { "webhookUrlV2": "http://161.35.44.165/api/method/cars_on_ship.api.tchek_webhook" }
    """
    try:
        payload = frappe._dict(json.loads(frappe.request.data))

        event = payload.get("event")
        tchek_id = payload.get("tchekId")
        data_api = payload.get("dataAPI", {})

        frappe.log_error(
            "Tchek Webhook Received",
            f"Event: {event} | tchekId: {tchek_id}"
        )

        # We handle both detectionFinished and createReport events
        # (Tchek fires both — both contain full dataAPI)
        if event not in ("detectionFinished", "createReport"):
            return {"status": "ignored", "event": event}

        if not tchek_id:
            frappe.log_error("Tchek Webhook", "No tchekId in payload")
            return {"status": "error", "message": "No tchekId"}

        # ── Find the Ad with this tchekId ─────────────────────────────────
        ad_name = frappe.db.get_value("Ad", {"tchek_id": tchek_id}, "name")

        if not ad_name:
            frappe.log_error(
                "Tchek Webhook",
                f"No Ad found with tchek_id: {tchek_id}"
            )
            return {"status": "error", "message": "Ad not found"}

        # ── Extract data from payload ──────────────────────────────────────
        data = data_api.get("data", {})
        parts_condition = data.get("partsCondition", [])
        inspection_images = data.get("inspectionImages", [])

        if not parts_condition:
            frappe.log_error(
                "Tchek Webhook",
                f"No partsCondition in payload for tchekId: {tchek_id}"
            )
            return {"status": "error", "message": "No partsCondition data"}

        # ── Check if already saved (createReport fires after detectionFinished)
        existing = frappe.get_all(
            "AI Report",
            filters={"parent": ad_name},
            fields=["name", "tchek_data"]
        )
        already_saved = any(r.get("tchek_data") for r in existing)

        if already_saved:
            frappe.log_error(
                "Tchek Webhook",
                f"Report already saved for Ad: {ad_name}, skipping duplicate"
            )
            return {"status": "already_saved"}

        # ── Clear existing AI Report rows ─────────────────────────────────
        for row in existing:
            frappe.delete_doc("AI Report", row.name, ignore_permissions=True)

        # ── Build a map of imageId → imageUrl from inspectionImages ───────
        # inspectionImages gives us the Tchek-hosted URLs for each image
        # We also build from partsCondition rois which have imageUrl directly
        image_id_to_url = {}
        for img in inspection_images:
            # inspectionImages don't have an id field we can map to roi.imageId
            # We use roi.imageUrl directly from partsCondition instead
            pass

        # ── Save partsCondition as AI Report rows ─────────────────────────
        # One row per unique image that has damages
        # Collect all unique images across all damages
        image_url_to_parts = {}  # imageUrl → list of partsCondition items

        for part in parts_condition:
            part_code = part.get("code", "")
            part_condition = part.get("condition", "")
            severity_level = part.get("severityLevel", 0)
            reparation = part.get("reparation", "")
            cost = part.get("cost", 0)
            damages = part.get("damages", [])

            for damage in damages:
                rois = damage.get("rois", [])
                for roi in rois:
                    image_url = roi.get("imageUrl", "")
                    if not image_url:
                        continue
                    if image_url not in image_url_to_parts:
                        image_url_to_parts[image_url] = []
                    image_url_to_parts[image_url].append({
                        "part_code": part_code,
                        "condition": part_condition,
                        "severity_level": severity_level,
                        "reparation": reparation,
                        "cost": cost,
                        "damage_type": damage.get("type", ""),
                        "damage_severity": damage.get("severityLevel", 0),
                        "confidence": damage.get("confidence", 0),
                        "size": damage.get("size", 0),
                        "roi": {
                            "centerX": roi.get("centerX", 0),
                            "centerY": roi.get("centerY", 0),
                            "width": roi.get("width", 0),
                            "height": roi.get("height", 0),
                        }
                    })

        # ── Also save the full partsCondition JSON on the first row ───────
        # This way frontend can reconstruct everything from one place
        ad_doc = frappe.get_doc("Ad", ad_name)

        # Save one row per image that has damages
        for image_url, parts_list in image_url_to_parts.items():
            row = ad_doc.append("ai_report", {
                "image": image_url,
                "tchek_data": json.dumps(parts_list)
            })

        # If no per-image data, save one row with full partsCondition
        if not image_url_to_parts:
            ad_doc.append("ai_report", {
                "image": "",
                "tchek_data": json.dumps(parts_condition)
            })

        ad_doc.save(ignore_permissions=True)
        frappe.db.commit()

        frappe.log_error(
            "Tchek Webhook Saved",
            f"Ad: {ad_name} | Images with damage: {len(image_url_to_parts)} | "
            f"Parts: {len(parts_condition)}"
        )

        return {
            "status": "saved",
            "ad": ad_name,
            "parts_count": len(parts_condition),
            "images_with_damage": len(image_url_to_parts)
        }

    except Exception as e:
        frappe.log_error(frappe.get_traceback(), "tchek_webhook")
        # Return 200 so Tchek doesn't retry — we log the error
        return {"status": "error", "message": str(e)}
    


import math
import frappe
from frappe import _


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance between two lat/lng points, in kilometers."""
    R = 6371
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@frappe.whitelist(allow_guest=True)
def get_buyer_distance(ad):
    """
    Returns the straight-line distance (km) between the logged-in user's
    profile city and the given ad's destination city (to_city).

    City is read from Saler Profile for any user who holds the Sales User
    role (including dual-role Sales User + Buyer accounts, which never
    get their own Buyer Profile doc), and from Buyer Profile otherwise —
    same doctype-selection rule used by get_my_profile.

    Returns {"distance_km": None, "reason": "..."} if either side is
    missing a city or coordinates, so the frontend can decide whether to
    hide the distance badge entirely.
    """
    user = frappe.session.user
    if user == "Guest":
        make_response(success=False, message=_("Login required"), data={})
        return

    user_roles = frappe.get_roles(user)
    has_seller = "Sales User" in user_roles
    has_buyer = "Buyer" in user_roles

    if not has_seller and not has_buyer:
        return {"distance_km": None, "reason": "no_valid_role"}

    profile_doctype = profiles.AUCTION if "Auction User" in user_roles else ("Saler Profile" if has_seller else "Buyer Profile")
    user_city_name = frappe.db.get_value(profile_doctype, {"user": user}, "city")

    if not user_city_name:
        return {"distance_km": None, "reason": "no_buyer_city"}

    ad_city_name = frappe.db.get_value("Ad", ad, "to_city")
    if not ad_city_name:
        return {"distance_km": None, "reason": "no_ad_city"}

    user_coords = frappe.db.get_value(
        "City", user_city_name, ["latitude", "longitude"], as_dict=True
    )
    ad_coords = frappe.db.get_value(
        "City", ad_city_name, ["latitude", "longitude"], as_dict=True
    )

    if not user_coords or not ad_coords:
        return {"distance_km": None, "reason": "city_not_found"}

    if not user_coords.latitude or not user_coords.longitude:
        return {"distance_km": None, "reason": "buyer_city_missing_coordinates"}

    if not ad_coords.latitude or not ad_coords.longitude:
        return {"distance_km": None, "reason": "ad_city_missing_coordinates"}

    distance = haversine_km(
        user_coords.latitude, user_coords.longitude,
        ad_coords.latitude, ad_coords.longitude,
    )

    return {
        "distance_km": round(distance),
        "buyer_city": user_city_name,
        "ad_city": ad_city_name,
    }



@frappe.whitelist(allow_guest=True)
def get_ad_cover_image(ad_name=None):
    """
    Returns a single cover image URL for the given ad, used by the chat
    AdBanner (BuyerMessages / SellerMessages). Preference order matches
    the pattern already used in get_user_offers_by_status:
        1. First Exterior-tagged attachment on the Ad
        2. If none, the first attachment of any other type
 
    Kept as its own lightweight endpoint (rather than reusing
    get_ad_detail) because the chat header only ever needs one small
    image, not the full ad payload with all images/features/AI report.
    """
    if not ad_name:
        ad_name = frappe.form_dict.get("ad_name")
    if not ad_name:
        make_response(success=False, message="ad_name is required", data={})
        return
 
    try:
        ad_doc = frappe.get_doc("Ad", ad_name)
    except frappe.DoesNotExistError:
        make_response(success=False, message=f"Ad '{ad_name}' not found", data={})
        return
 
    exterior_image = None
    fallback_image = None
 
    for row in _ad_image_rows(ad_doc.name):
        if not row.image:
            continue
        if row.image_type == "Exterior" and not exterior_image:
            exterior_image = row.image
        elif not fallback_image:
            fallback_image = row.image
 
    return {"image": exterior_image or fallback_image}




@frappe.whitelist(allow_guest=True)
def get_faqs(role=None):
    """
    Returns FAQ rows for the given role ('Guest' or 'Buyer'), in display order.
    Used by the 'This vehicle's history' accordion on both the guest
    AdDetailPage and the authenticated BuyerCarDetail page.
    """
    try:
        if not role:
            make_response(success=False, message="role is required", data=[])
            return

        faqs = frappe.get_all(
            "FAQ",
            filters={"role": role},
            fields=["name", "question", "answer"],
            order_by="idx"
        )
        make_response(success=True, message="OK", data=faqs)
    except Exception as e:
        create_log("get_faqs", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message=str(e), data=[])


@frappe.whitelist(allow_guest=True)
def increment_ad_view(ad_name=None):
    """
    Increments Ad.views by 1 for every page visit, except when the
    visitor is the same user who posted the Ad. Guests (not logged in)
    always count, since the owner is always a logged-in Sales User and
    can never be "Guest".

    Uses a raw SQL increment (rather than fetch -> set) to avoid a race
    condition where two near-simultaneous visits both read the same
    starting value and only one increment "sticks".
    """
    if not ad_name:
        ad_name = frappe.form_dict.get("ad_name")

    if not ad_name:
        make_response(success=False, message="ad_name is required", data={})
        return

    ad_owner = frappe.db.get_value("Ad", ad_name, "user")

    if ad_owner is None:
        make_response(success=False, message=f"Ad '{ad_name}' not found", data={})
        return

    current_user = frappe.session.user

    if current_user == ad_owner:
        # Owner viewing their own listing — don't count it.
        return {"status": "success", "counted": False}

    frappe.db.sql(
        """
        UPDATE `tabAd`
        SET views = IFNULL(views, 0) + 1
        WHERE name = %(ad_name)s
        """,
        {"ad_name": ad_name},
    )
    frappe.db.commit()

    return {"status": "success", "counted": True}



@frappe.whitelist(allow_guest=True)
def get_chat_count_for_ad(ad_name=None):
    """
    Returns the number of Chat Room records tied to this ad — i.e. how
    many distinct chat threads exist for it. Used by the seller's ad
    detail page for the "Chat" stat.

    allow_guest is set for consistency with the other read-only ad-detail
    endpoints (get_ad_detail, get_buyer_distance's sibling calls, etc.) —
    this doesn't expose anything sensitive, just a count.
    """
    if not ad_name:
        ad_name = frappe.form_dict.get("ad_name")

    if not ad_name:
        make_response(success=False, message="ad_name is required", data={})
        return

    count = frappe.db.count("Chat Room", filters={"ad": ad_name})

    return {"count": count}




import requests
import frappe
from frappe import _
 
TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
TURNSTILE_SETTINGS_DOCTYPE = "Cloudflare Turnstile Settings"
 
 
@frappe.whitelist(allow_guest=True)
def get_turnstile_site_key():
	"""
	Returns ONLY the public site key. This is the single, deliberate
	channel guests are allowed to read anything from this doctype
	through — it never touches secret_key.
	"""
	site_key = frappe.db.get_single_value(TURNSTILE_SETTINGS_DOCTYPE, "site_key")
	return {"site_key": site_key}
 
 
def verify_turnstile_token(token: str, remote_ip: str | None = None) -> bool:
	"""
	Calls Cloudflare's siteverify endpoint with the token the frontend
	widget produced. Returns True only if Cloudflare confirms it's valid,
	unexpired, and unused.
	"""
	settings = frappe.get_single(TURNSTILE_SETTINGS_DOCTYPE)
	# get_password decrypts the Password-fieldtype value — never read
	# secret_key via settings.secret_key directly, that returns the
	# encrypted/blank placeholder, not the real value.
	secret_key = settings.get_password("secret_key", raise_exception=False)
 
	if not secret_key:
		frappe.log_error(
			f"{TURNSTILE_SETTINGS_DOCTYPE}.secret_key is not configured",
			"Turnstile Config",
		)
		return False
 
	if not token:
		return False
 
	payload = {"secret": secret_key, "response": token}
	if remote_ip:
		payload["remoteip"] = remote_ip
 
	try:
		resp = requests.post(TURNSTILE_VERIFY_URL, data=payload, timeout=5)
		resp.raise_for_status()
		result = resp.json()
		return bool(result.get("success"))
	except requests.RequestException:
		frappe.log_error(frappe.get_traceback(), "Turnstile verification request failed")
		return False
 
 
@frappe.whitelist(allow_guest=True)
def submit_contact_us(
	full_name: str,
	email: str,
	phone: str,
	country: str,
	message: str,
	turnstile_token: str | None = None,
):
	"""
	Whitelisted endpoint the frontend posts to instead of the raw
	/api/resource/Contact Us endpoint. Verifies the Turnstile token first;
	only creates the doc if verification passes.
	"""
	remote_ip = frappe.local.request_ip or getattr(
		frappe.local.request, "remote_addr", None
	)
 
	if not verify_turnstile_token(turnstile_token, remote_ip):
		frappe.local.response["http_status_code"] = 400
		return {
			"success": False,
			"error": _("Captcha verification failed. Please try again."),
		}
 
	# Basic server-side sanity checks — never trust the frontend alone.
	if not full_name or not email or not message:
		frappe.local.response["http_status_code"] = 400
		return {"success": False, "error": _("Missing required fields.")}
 
	doc = frappe.get_doc(
		{
			"doctype": "Contact Us",
			"full_name": full_name,
			"email": email,
			"phone": phone,
			"country": country,
			"message": message,
		}
	)
	doc.insert(ignore_permissions=True)
	frappe.db.commit()
 
	return {"success": True, "name": doc.name}

@frappe.whitelist()
def get_call_back_requests():
    """Call-back requests other users made on the logged-in seller's ads,
    newest first, with what the seller's table needs: the car, a cover
    photo, when/what the buyer asked for, and the buyer's contact number."""
    seller = frappe.session.user

    rows = frappe.db.sql(
        """
        SELECT rc.name, rc.creation, rc.prefer_time, rc.user AS buyer, rc.ad,
               a.make, a.model, a.year
        FROM `tabRequest Call` rc
        INNER JOIN `tabAd` a ON a.name = rc.ad
        WHERE a.user = %(seller)s
        ORDER BY rc.creation DESC
        """,
        {"seller": seller},
        as_dict=1,
    )

    for row in rows:
        row["creation"] = str(row["creation"])

        # Exterior photo first, otherwise whatever the ad has.
        images = frappe.get_all(
            "Ad detail",
            filters={"parent": row["ad"], "parenttype": "Ad"},
            fields=["image", "image_type"],
            order_by="idx",
        )
        exterior = next(
            (i.image for i in images if i.image and (i.image_type or "").lower() == "exterior"),
            None,
        )
        row["image"] = exterior or next((i.image for i in images if i.image), None)

        buyer = frappe.db.get_value(
            "User", row["buyer"], ["full_name", "phone", "mobile_no"], as_dict=True
        ) or {}
        row["buyer_name"] = buyer.get("full_name") or row["buyer"]
        row["buyer_phone"] = buyer.get("phone") or buyer.get("mobile_no")

    return rows


@frappe.whitelist()
def get_requested_cars_count():
    """How many active Request Car records are aimed at the logged-in seller:
    ones that name them as an importer, plus ones sent to every importer
    (importer list left empty). Deactivated requests don't count."""
    seller = frappe.session.user

    field = frappe.get_meta("Request Car").get_field("importer_from")
    child = field.options if field else None

    if not child:
        return {"count": frappe.db.count("Request Car", {"status": ["!=", "Deactivate"]})}

    count = frappe.db.sql(
        f"""
        SELECT COUNT(*) FROM `tabRequest Car` rc
        WHERE IFNULL(rc.status, '') != 'Deactivate'
          AND (
            NOT EXISTS (
              SELECT 1 FROM `tab{child}` c
              WHERE c.parent = rc.name AND c.parenttype = 'Request Car'
            )
            OR EXISTS (
              SELECT 1 FROM `tab{child}` c
              WHERE c.parent = rc.name AND c.parenttype = 'Request Car'
                AND c.user = %(seller)s
            )
          )
        """,
        {"seller": seller},
    )[0][0]

    return {"count": count}


def _importer_scope_sql(child):
    """SQL for "this Request Car is aimed at %(seller)s": they're named in the
    importer list, or the list is empty (sent to every importer)."""
    return f"""(
        NOT EXISTS (
          SELECT 1 FROM `tab{child}` c
          WHERE c.parent = rc.name AND c.parenttype = 'Request Car'
        )
        OR EXISTS (
          SELECT 1 FROM `tab{child}` c
          WHERE c.parent = rc.name AND c.parenttype = 'Request Car'
            AND c.user = %(seller)s
        )
    )"""


@frappe.whitelist()
def get_requested_cars():
    """Request Car records aimed at the logged-in seller (named as an importer,
    or sent to every importer), newest first, active and deactivated alike."""
    seller = frappe.session.user

    field = frappe.get_meta("Request Car").get_field("importer_from")
    child = field.options if field else None
    scope = _importer_scope_sql(child) if child else "1 = 1"

    # Only select fields this doctype actually has — a column that was never
    # created (e.g. one the form sends but nothing stores) must not break the list.
    meta = frappe.get_meta("Request Car")
    wanted = [
        "buyer", "make", "model", "variant", "from_year", "to_year", "colour",
        "mileage", "condition", "steering", "from_budget", "to_budget",
        "expected_delivery_timeline", "message", "status",
    ]
    columns = ["rc.name", "rc.creation"] + [
        f"rc.`{f}`" for f in wanted if meta.has_field(f)
    ]

    rows = frappe.db.sql(
        f"""
        SELECT {", ".join(columns)}
        FROM `tabRequest Car` rc
        WHERE {scope}
        ORDER BY rc.creation DESC
        """,
        {"seller": seller},
        as_dict=1,
    )

    from cars_on_ship.chat import contact_for_user, request_response_counts

    response_counts = request_response_counts()
    make_has_image = frappe.get_meta("Make").has_field("image")

    for row in rows:
        row["creation"] = str(row["creation"])
        buyer = row.get("buyer")
        row["buyer_name"] = (frappe.db.get_value("User", buyer, "full_name") or buyer) if buyer else ""
        row["buyer_phone"], row["buyer_whatsapp"] = contact_for_user(buyer) if buyer else (None, None)

        # The Make doctype's `image` — shown on the seller's request card.
        row["make_image"] = (
            frappe.db.get_value("Make", row["make"], "image")
            if row.get("make") and make_has_image
            else None
        )

        # How many different sellers have answered this request: each one
        # who pressed Message sent exactly one card.
        row["responses"] = response_counts.get(row["name"], 0)

    return rows
