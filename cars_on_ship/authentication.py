import re

import frappe
from frappe.utils import cint, get_datetime, now_datetime
from frappe.utils.password import update_password

from cars_on_ship import auction_access
from cars_on_ship.customers import CUSTOMER_ROLE, ensure_customer

# Our own sign-up rules. They replace Frappe's built-in checks (the password-strength test, the username format and
# the e-mail / phone format checks), which are stricter than this site needs. Keep them in step with
# RegisterFields.tsx in the frontend so the form and the server say the same thing.
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128
MAX_NAME_LENGTH = 100
MAX_COMPANY_LENGTH = 150
MAX_EMAIL_LENGTH = 254
MIN_PHONE_DIGITS = 7
MAX_PHONE_DIGITS = 15
MAX_PHONE_LENGTH = 20  # the length of the User.mobile_no column
NAME_RE = re.compile(r"^[^\W\d_](?:[^\W\d_]|[ '’.\-]){1,%d}$" % (MAX_NAME_LENGTH - 1))
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PHONE_RE = re.compile(r"^\+?[\d\s\-().]+$")
BUYER_ROLE = "Buyer"
SELLER_ROLE = "Sales User"
AUCTION_ROLE = "Auction User"
AUCTIONEER_ROLE = "Auctioneer"
BUYER_PROFILE_DOCTYPE = "Buyer Profile"
SALER_PROFILE_DOCTYPE = "Saler Profile"
SIGNUP_COUNTRIES = ["Pakistan", "United Kingdom", "Japan"]  # the only countries offered at sign-up
AUCTION_PROFILE_DOCTYPE = "Auction User Profile"


# ─────────────────────────────────────────────────────────────
# Login
# ─────────────────────────────────────────────────────────────
@frappe.whitelist(allow_guest=True)
def login(usr, pwd):
    try:
        login_manager = frappe.auth.LoginManager()
        login_manager.authenticate(user=_normalize_email(usr), pwd=pwd)
        # an Auction User whose account was switched off (see auction_access.py): no session; the page offers "Renew"
        if auction_access.is_disabled(login_manager.user):
            make_response(success=False, message=auction_access.DISABLED_MESSAGE, data={"account_disabled": 1})
            return
        login_manager.post_login()

        user_details = get_user_details()

        if user_details:
            make_response(
                success=True,
                message="Authentication success",
                data=user_details,
            )
    except Exception as e:
        create_log("API Test", f"{e}\n{frappe.get_traceback()}")
        # Whatever the underlying reason (unknown user, bad password,
        # locked account), the person just needs a single plain-language
        # reason they can act on — never the raw exception text here.
        make_response(
            success=False,
            message="We couldn't log you in. Please check your email and password and try again.",
        )


# ─────────────────────────────────────────────────────────────
# Register
# ─────────────────────────────────────────────────────────────
def _check_signup(name, email, password, phone, company):
    """Checks every sign-up field with our own rules and returns them cleaned. Throws a plain sentence for the
    first thing that is wrong."""
    name = re.sub(r"\s+", " ", (name or "").strip())
    if not name:
        frappe.throw("Please enter your name.")
    if not NAME_RE.match(name):
        frappe.throw(f"Your name must be 2 to {MAX_NAME_LENGTH} characters and can only contain letters, spaces, hyphens, apostrophes and full stops.")

    email = _normalize_email(email)
    if not email:
        frappe.throw("Please enter your email address.")
    if len(email) > MAX_EMAIL_LENGTH or not EMAIL_RE.match(email):
        frappe.throw("Please enter a valid email address, like name@example.com.")

    phone = (phone or "").strip()
    if not phone:
        frappe.throw("Please enter your phone number.")
    digits = re.sub(r"\D", "", phone)
    if not PHONE_RE.match(phone) or not (MIN_PHONE_DIGITS <= len(digits) <= MAX_PHONE_DIGITS) or len(phone) > MAX_PHONE_LENGTH:
        frappe.throw(f"Your phone number must have {MIN_PHONE_DIGITS} to {MAX_PHONE_DIGITS} digits. Only numbers, spaces and + - ( ) . are allowed.")

    password = password or ""
    if len(password) < MIN_PASSWORD_LENGTH:
        frappe.throw(f"Your password must be at least {MIN_PASSWORD_LENGTH} characters long.")
    if len(password) > MAX_PASSWORD_LENGTH:
        frappe.throw(f"Your password can be at most {MAX_PASSWORD_LENGTH} characters long.")
    if not password.strip():
        frappe.throw("Your password cannot be only spaces.")

    company = re.sub(r"\s+", " ", (company or "").strip())
    if len(company) > MAX_COMPANY_LENGTH:
        frappe.throw(f"Your company name can be at most {MAX_COMPANY_LENGTH} characters long.")

    return name, email, password, phone, company


@frappe.whitelist(allow_guest=True)
def create_user(
    user,
    email,
    password,
    phone,
    role=None,
    company_name=None,
    country=None,
):
    try:
        allowed_roles = [BUYER_ROLE, SELLER_ROLE, AUCTION_ROLE]
        if role not in allowed_roles:
            frappe.throw("Please select whether you're registering as a Buyer, a Seller or an Auction User.")

        user, email, password, phone, company_name = _check_signup(user, email, password, phone, company_name)

        # The country decides which currency prices are first shown in, so it is asked at sign-up.
        country = (country or "").strip()
        if not country:
            frappe.throw("Please select your country.")
        if country not in SIGNUP_COUNTRIES or not frappe.db.exists("Country", country):
            frappe.throw("Please select your country from the list.")

        # ── Pre-checks: catch duplicates BEFORE they ever reach the
        # database as a raw IntegrityError. This is what actually fixes
        # the "Duplicate entry ... for key 'PRIMARY'" style errors —
        # rather than trying to clean up the DB's error message after the
        # fact, we simply never let the DB reject the insert in the
        # first place.
        if frappe.db.exists("User", {"email": email}):
            frappe.throw(
                "An account with this email already exists. Try logging in instead.",
                title="Account already exists",
            )

        if frappe.db.exists("User", {"mobile_no": phone}):
            frappe.throw(
                "An account with this phone number already exists. Try logging in instead.",
                title="Account already exists",
            )

        user_doc = frappe.new_doc("User")
        user_doc.flags.ignore_permissions = True
        user_doc.flags.ignore_mandatory = True
        # Frappe's own checks are skipped on purpose (our rules ran above): the password is stored directly below
        # instead of through new_password (so its strength test never runs), and the username is
        # cleared right after the save (names can repeat, so it is not used).
        user_doc.flags.ignore_links = True
        user_doc.email = email
        user_doc.first_name = user
        user_doc.mobile_no = phone
        user_doc.phone = phone
        user_doc.send_welcome_email = 0
        user_doc.append("roles", {"role": role})
        if role == SELLER_ROLE:
            # Sellers should also be able to act as Buyers, so grant
            # them the Buyer role in addition to Sales User.
            user_doc.append("roles", {"role": BUYER_ROLE})
        elif role == AUCTION_ROLE:
            # Auction Users can use all three dashboards, so they also get
            # the Seller and Buyer roles.
            _ensure_role(AUCTION_ROLE)
            user_doc.append("roles", {"role": SELLER_ROLE})
            user_doc.append("roles", {"role": BUYER_ROLE})
        # Every Seller, Buyer and Auction User is also a Customer (see customers.py), so they carry that role too.
        _ensure_role(CUSTOMER_ROLE)
        user_doc.append("roles", {"role": CUSTOMER_ROLE})
        user_doc.user_type = "Website User"
        user_doc.save()  # inserts the row, but stays UNCOMMITTED until every later step also succeeds
        # Names can repeat, so the username is not used. Frappe may have filled it in from the first name on save;
        # clear it (NULL, so the unique index allows many) so the next person with the same name can register.
        user_doc.db_set("username", None, update_modified=False)
        update_password(user_doc.name, password)

        # Frappe re-derives user_type from the roles' desk access on save, so
        # pin it afterwards: accounts created from the website are always
        # Website Users.
        if user_doc.user_type != "Website User":
            user_doc.db_set("user_type", "Website User", update_modified=False)

        if not user_doc.name:
            frappe.throw("We couldn't create your account. Please try again.")

        # Auto-create the matching profile doc right away, with full
        # name, email, phone and company pre-filled — so Personal Information on the
        # Profile Settings page is never blank on first login. Also
        # uncommitted at this point; only persisted once the whole
        # request succeeds (see the single commit further down).
        #
        # A Seller gets ONLY a Saler Profile, never a separate Buyer
        # Profile too — even though they're also granted the Buyer role
        # above, Saler Profile is the single source of truth for such
        # accounts everywhere (get_my_profile's doctype selection and
        # switch_to_buyer's docstring both already assume this). Creating
        # a second Buyer Profile doc here was dead data: get_my_profile
        # never reads it back for anyone with the Sales User role.
        if role == AUCTION_ROLE:
            # an Auction User keeps ALL their details in their own profile (no Saler / Buyer Profile)
            _create_profile_if_missing(AUCTION_PROFILE_DOCTYPE, user_doc, phone, company_name, country)
        elif role == SELLER_ROLE:
            _create_profile_if_missing(SALER_PROFILE_DOCTYPE, user_doc, phone, company_name, country)
        elif role == BUYER_ROLE:
            _create_profile_if_missing(BUYER_PROFILE_DOCTYPE, user_doc, phone, company_name, country)

        # The Customer that payments will be made against (Seller, Buyer and Auction User alike). It never stops a
        # sign-up: if ERPNext cannot make it, the reason goes to the Error Log and it is made later.
        ensure_customer(user_doc.name, user, user_doc.email, phone, company_name)

        # Log the newly created user in immediately, same as login().
        login_manager = frappe.auth.LoginManager()
        login_manager.authenticate(user=user_doc.email, pwd=password)
        login_manager.post_login()

        user_details = get_user_details(user_doc.name)

        # Only commit once EVERY step above has succeeded. This is the
        # fix for the "Mobile Number must be unique" bug: previously the
        # commit happened right after user_doc.save(), before
        # authenticate()/post_login() ran. If either of those later
        # steps raised, our own except block below caught the exception
        # and returned a "failed" response — but the User row (with its
        # mobile number) was already permanently committed, so the next
        # registration attempt with that same number would fail as a
        # duplicate even though the person never got a working account.
        # Deferring the commit to here means nothing is persisted unless
        # the whole registration genuinely succeeds end-to-end.
        frappe.db.commit()
        _send_welcome_email(user_doc.email, user, password)
        make_response(success=True, message="User created", data=user_details)
    except Exception as e:
        # Undo any partial insert from this request (e.g. the User row
        # created by user_doc.save() above, and any profile doc(s)
        # created by _create_profile_if_missing) so the email/phone/
        # username are freed up again instead of being permanently
        # reserved by a registration attempt that never actually
        # completed.
        frappe.db.rollback()

        # user_doc.save() runs Frappe's built-in password-strength check
        # (zxcvbn) when new_password is set. When it fails, Frappe's own
        # exception message is HTML formatted for the Desk UI
        # (<div class="alert...">, <ul><li>...) — not meant for API
        # consumers. clean_error_message() strips that down to plain text
        # before it goes back to the frontend, and also translates raw
        # database errors (like duplicate-entry IntegrityErrors) that
        # might still slip past the pre-checks above — e.g. from a race
        # condition where two requests register the same email at once.
        frappe.clear_messages()
        create_log("create_user", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message=clean_error_message(e))


@frappe.whitelist(allow_guest=True)
def get_signup_countries():
    """Country names for the sign-up form's Country list (open to guests, names only)."""
    return frappe.get_all("Country", filters={"name": ["in", SIGNUP_COUNTRIES]}, pluck="name", order_by="name asc", limit_page_length=0)


@frappe.whitelist()
def update_user(name=None, location=None, territory=None, phone=None):
    try:
        user_details = get_user_details()

        if user_details:
            if name or phone or location or territory:
                user_doc = frappe.get_doc("User", {"email": user_details.email})
                user_doc.flags.ignore_permissions = True
                user_doc.flags.ignore_mandatory = True

                if name:
                    user_doc.first_name = name
                if phone:
                    user_doc.mobile_no = phone
                    user_doc.phone = phone
                if location:
                    user_doc.location = location

                user_doc.save()
                frappe.db.commit()
                make_response(success=True, message="User Updated")
            else:
                make_response(success=False, message="Please provide at least one detail to update.")
        else:
            make_response(success=False, message="Invalid user!")
    except Exception as e:
        frappe.clear_messages()
        create_log("update_user", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message=clean_error_message(e))


@frappe.whitelist(allow_guest=True)
def change_pass(old_password=None, new_password=None):
    try:
        user = frappe.session.user

        if user and user not in ["Administrator", "Guest"]:
            if old_password and new_password:
                u = frappe.get_doc("User", user)
                u.new_password = new_password
                u.save()
                make_response(success=True, message="Password Changed.")
            else:
                make_response(success=False, message="Please fill in both your old and new password.")
        else:
            make_response(
                success=False, message="Session Not Found.", session_success=False
            )
    except Exception as e:
        # Same built-in password-strength validation as create_user — its
        # exception message can contain raw HTML, so clean it before
        # sending it back, and clear message_log so Frappe doesn't also
        # attach the raw HTML separately as `_server_messages`.
        frappe.clear_messages()
        create_log("Failed to change Password", clean_error_message(e))
        make_response(success=False, message=clean_error_message(e))


# ─────────────────────────────────────────────────────────────
# Buyer/Seller role-switch endpoints
# ─────────────────────────────────────────────────────────────
@frappe.whitelist()
def get_role_status():
    """
    Tells the frontend, before rendering the header button, which app
    roles the logged-in user has and whether their Buyer Profile already
    exists — so it knows whether to open the setup dialog or switch instantly.
    """
    try:
        user = frappe.session.user
        if not user or user == "Guest":
            make_response(success=False, message="Session Not Found.", session_success=False)
            return

        user_doc = frappe.get_doc("User", user)
        roles = [r.role for r in user_doc.roles if r.role in (BUYER_ROLE, SELLER_ROLE, AUCTION_ROLE)]

        make_response(success=True, message="OK", data={
            "roles": roles,
            "has_buyer_profile": bool(
                frappe.db.exists(BUYER_PROFILE_DOCTYPE, {"user": user})
            ),
        })
    except Exception as e:
        create_log("get_role_status", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message="Something went wrong. Please try again.")


@frappe.whitelist()
def switch_to_buyer():
    """
    Dual-role accounts have the Buyer role granted automatically at
    signup and never get a separate Buyer Profile — Profile & Settings
    uses the Saler Profile on both dashboards. So this just confirms the
    Buyer role is present and returns a fresh user payload; no
    profile-setup gate.
    """
    try:
        user = frappe.session.user
        if not user or user == "Guest":
            make_response(success=False, message="Session Not Found.", session_success=False)
            return

        user_doc = frappe.get_doc("User", user)
        roles = [r.role for r in user_doc.roles]

        if BUYER_ROLE not in roles:
            make_response(success=False, message="You don't have buyer access yet.")
            return

        user_details = get_user_details(user)
        if user_details:
            make_response(success=True, message="Switched to buyer", data=user_details)
    except Exception as e:
        create_log("switch_to_buyer", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message="Something went wrong. Please try again.")


@frappe.whitelist()
def create_buyer_profile(full_name=None, phone=None, email=None):
    """
    First-time 'Switch to Buyer' flow for an EXISTING Seller account.
    Creates a minimal Buyer Profile doc and grants the Buyer role on the
    SAME user — never creates a new User. Remaining fields (DOB,
    nationality, default port, addresses, 2FA) stay editable later on the
    Buyer Profile Settings page.

    Server-side guard: only accounts that already hold Sales User may reach
    this branch. A Buyer-only account never has Sales User, so it can never
    pick up a second role here even if the endpoint is called directly.
    """
    try:
        user = frappe.session.user
        if not user or user == "Guest":
            make_response(success=False, message="Session Not Found.", session_success=False)
            return

        user_doc = frappe.get_doc("User", user)
        roles = [r.role for r in user_doc.roles]

        if SELLER_ROLE not in roles:
            make_response(success=False, message="Only Seller accounts can switch to Buyer mode.")
            return

        existing = frappe.db.exists(BUYER_PROFILE_DOCTYPE, {"user": user})

        # Already fully set up — idempotent, no re-prompt
        if BUYER_ROLE in roles and existing:
            user_details = get_user_details(user)
            make_response(success=True, message="Already a buyer", data=user_details)
            return

        if not full_name or not phone:
            make_response(success=False, message="Please enter your full name and phone number.")
            return

        if not existing:
            buyer_profile = frappe.new_doc(BUYER_PROFILE_DOCTYPE)
            buyer_profile.flags.ignore_permissions = True
            buyer_profile.user = user
            buyer_profile.full_name = full_name
            buyer_profile.phone = phone
            # Same pre-fill as _create_profile_if_missing — may need a
            # country code added later on Profile Settings.
            buyer_profile.whatsapp = phone
            buyer_profile.email = email or user_doc.email
            buyer_profile.verification = "Unverified"
            buyer_profile.two_factor_authentication = 0
            buyer_profile.insert()  # uncommitted — only persisted once the role append below also succeeds

        if BUYER_ROLE not in roles:
            user_doc.flags.ignore_permissions = True
            user_doc.append("roles", {"role": BUYER_ROLE})
            user_doc.save()  # also uncommitted until we reach the single commit below

        user_details = get_user_details(user)

        # Single commit at the very end, once the profile insert, the
        # role append, and get_user_details() have all succeeded. Same
        # reasoning as create_user(): committing after each individual
        # step meant a failure partway through (e.g. get_user_details
        # raising) would still leave a half-finished Buyer Profile
        # permanently saved, blocking a clean retry on the next attempt
        # with the same phone/email.
        frappe.db.commit()
        if user_details:
            make_response(success=True, message="Buyer profile created", data=user_details)
    except Exception as e:
        # Undo any partial insert/save from this request so a failed
        # attempt doesn't permanently reserve the phone/email and block
        # the next retry.
        frappe.db.rollback()
        frappe.clear_messages()
        create_log("create_buyer_profile", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message=clean_error_message(e))


# ─────────────────────────────────────────────────────────────
# Shared helpers
# ─────────────────────────────────────────────────────────────
def create_log(title="App Api", message=""):
    frappe.log_error(title, message)


def make_response(success=True, message="Success", data={}, session_success=True):
    frappe.local.response["message"] = {
        "session_success": session_success,
        "success": success,
        "success_key": cint(success),
        "message": message,
        "data": data,
    }


def _ensure_role(role_name):
    """Creates the Role record if this site doesn't have it yet, since a
    User can't be saved with a role that doesn't exist."""
    if not frappe.db.exists("Role", role_name):
        frappe.get_doc({"doctype": "Role", "role_name": role_name, "desk_access": 0}).insert(
            ignore_permissions=True
        )


def _send_welcome_email(email, name, password):
    """The sign-up e-mail with the login e-mail and password, sent through the default outgoing Email Account set in
    ERPNext. It is queued (the scheduler sends it), and a problem here is only logged: it never stops a sign-up."""
    try:
        site = frappe.utils.get_url()
        frappe.sendmail(
            recipients=[email],
            subject="Welcome to Cars on Ship",
            message=(
                f"<p>Hello {frappe.utils.escape_html(name)},</p>"
                "<p>Your Cars on Ship account has been created. Your login details are:</p>"
                f"<p><b>Email:</b> {frappe.utils.escape_html(email)}<br>"
                f"<b>Password:</b> {frappe.utils.escape_html(password)}</p>"
                f'<p>You can log in at <a href="{site}">{site}</a>.</p>'
                "<p>Please keep this e-mail safe, or delete it after you have noted your password.</p>"
            ),
            now=False,
        )
    except Exception:
        create_log("welcome_email", frappe.get_traceback())


def _normalize_email(email):
    return (email or "").strip().lower()


def _create_profile_if_missing(doctype, user_doc, phone=None, company_name=None, country=None):
    """
    Creates a Buyer Profile / Saler Profile doc for `user_doc`, pre-filled
    with full name, email, phone and company — so Personal Information on
    the Profile Settings page is never blank right after registration. A
    no-op if a profile already exists for this user (e.g. re-registration
    edge cases, or if this is called more than once for the same user).

    Left uncommitted here on purpose — the caller (create_user) commits
    once at the very end, so a later failure in the same request rolls
    this back along with everything else instead of leaving an orphaned
    profile behind.
    """
    if frappe.db.exists(doctype, {"user": user_doc.name}):
        return

    profile = frappe.new_doc(doctype)
    profile.flags.ignore_permissions = True
    profile.flags.ignore_mandatory = True
    profile.user = user_doc.name
    profile.full_name = user_doc.first_name or user_doc.full_name or user_doc.name
    profile.email = user_doc.email
    if phone:
        profile.phone = phone
        # Pre-fill WhatsApp with the same registration number — the
        # registration form doesn't require a country code, so this may
        # need correcting later on the Profile Settings page (which does
        # enforce that) before the wa.me link on the ad-detail page works.
        profile.whatsapp = phone
    if company_name:
        profile.company = company_name
    if country and profile.meta.has_field("country"):
        profile.country = country
    if profile.meta.has_field("verification"):
        profile.verification = "Unverified"
    if profile.meta.has_field("two_factor_authentication"):
        profile.two_factor_authentication = 0
    profile.insert()


# Recognizable raw-error patterns → the plain-language message a normal
# person should see instead. Checked in order; first match wins. Kept as
# a module-level list (rather than inline in the function) so new patterns
# can be added in one place as they're discovered in the logs.
_ERROR_PATTERNS = [
    # MySQL duplicate-entry IntegrityErrors, e.g.:
    #   ('User', 'a@b.com', IntegrityError(1062, "Duplicate entry 'a@b.com' for key 'PRIMARY'"))
    # This is what was leaking straight to the user as unreadable text.
    (re.compile(r"duplicate entry.*primary", re.IGNORECASE),
     "An account with this email already exists. Try logging in instead."),
    (re.compile(r"duplicate entry.*mobile_no", re.IGNORECASE),
     "An account with this phone number already exists. Try logging in instead."),
    (re.compile(r"duplicate entry", re.IGNORECASE),
     "Some of these details are already in use on another account."),
    (re.compile(r"integrityerror", re.IGNORECASE),
     "We couldn't save your details because of a conflict with an existing record."),
    (re.compile(r"operationalerror|lock wait timeout|deadlock", re.IGNORECASE),
     "The server is a bit busy right now. Please try again in a moment."),
]


def clean_error_message(raw) -> str:
    """
    Turns backend/database exceptions into a message a non-technical user
    can actually understand.

    Two separate problems land here:

    1. Some of Frappe's own built-in validations — most notably the
       zxcvbn-backed password-strength check that runs inside
       User.save() whenever new_password is set — format their feedback
       as HTML (<div class="alert...">, <ul><li>...) meant for rendering
       in the Desk UI, not for API consumers. str(exception) preserves
       that markup verbatim, so passing it straight into make_response's
       `message` would hand raw tags back to the frontend.

    2. Raw database exceptions (IntegrityError, OperationalError, etc.)
       have their own cryptic, code-like format, e.g.:
           ('User', 'a@b.com', IntegrityError(1062, "Duplicate entry ..."))
       These aren't HTML, so stripping tags alone doesn't help — they
       need to be pattern-matched against known cases and swapped for a
       plain-language equivalent instead.

    Strategy: first check the raw text against known error patterns and
    return a friendly message immediately if one matches. If nothing
    matches, fall back to stripping HTML tags and collapsing whitespace
    — and if what's left still looks like a raw Python/DB error rather
    than a human sentence, return a generic friendly fallback instead of
    ever showing the raw text.
    """
    text = str(raw)

    for pattern, friendly_message in _ERROR_PATTERNS:
        if pattern.search(text):
            return friendly_message

    # Fall back to HTML-stripping for Frappe's own validation messages
    # (e.g. password-strength feedback), which are legitimate sentences
    # once the markup is removed.
    cleaned = re.sub(r"<[^>]+>", " ", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    # Heuristic: if what's left still looks like a raw exception repr
    # (e.g. contains "Error(", tuple-style parens-and-quotes, or a
    # traceback-style module path) rather than a plain sentence, don't
    # show it — fall back to a safe generic message instead.
    looks_like_raw_exception = bool(
        re.search(r"[A-Za-z]+Error\(", cleaned)
        or re.search(r"^\(.*,.*\)$", cleaned)
    )
    if not cleaned or looks_like_raw_exception:
        return "Something went wrong on our end. Please try again, or contact support if it continues."

    return cleaned


def get_user_details(user=None):
    try:
        if not user:
            user = frappe.session.user

        if user and user not in ["Guest"]:
            user_doc = frappe.get_doc("User", user)
            user_roles = [r.role for r in user_doc.roles]

            app_roles = [r for r in user_roles if r in (BUYER_ROLE, SELLER_ROLE, AUCTION_ROLE)]
            if not app_roles:
                app_roles = [BUYER_ROLE]  # safety fallback

            # An Auctioneer only ever sees their own dashboard, so that role
            # stands alone — any other role on the account is not reported.
            if AUCTIONEER_ROLE in user_roles:
                app_roles = [AUCTIONEER_ROLE]

            # "role" = how the account originally registered. Auction User
            # wins because it is only ever given together with Sales User and
            # Buyer; Sales User wins over Buyer because Buyer is only ever
            # ADDED on top of an existing Seller account, never the other
            # way round.
            if AUCTIONEER_ROLE in app_roles:
                primary_role = AUCTIONEER_ROLE
            elif AUCTION_ROLE in app_roles:
                primary_role = AUCTION_ROLE
            elif SELLER_ROLE in app_roles:
                primary_role = SELLER_ROLE
            else:
                primary_role = BUYER_ROLE

            data = {
                "name": user_doc.name,
                "sid": frappe.session.sid,
                "username": user_doc.first_name or user_doc.full_name or user_doc.name,  # display name; the User.username field is unused
                "email": user_doc.email,
                "user_image": user_doc.user_image,
                "role": primary_role,   # kept for backward compatibility
                "roles": app_roles,     # every app role this account holds
                "user_type": user_doc.user_type,  # "System User" (staff) or "Website User"
            }
            return frappe._dict(data)
        else:
            make_response(
                success=False, message="Session Not Found.", session_success=False
            )
    except Exception as e:
        create_log("API Test", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message="We couldn't verify your login. Please try logging in again.")


def set_session_from_header():
    """
    Cross-origin dev requests can't forward cookies.
    We read the sid from a custom header and restore the session manually.

    This function runs on every request via the before_request hook.
    """
    if frappe.session.user != "Guest":
        return  # Already authenticated via cookies, skip

    sid = frappe.get_request_header("X-Frappe-Session-Id")
    if not sid:
        return  # No header provided, stay as Guest

    try:
        user = None

        session_data = frappe.cache().hget("session", sid, shared=True)
        if session_data:
            user = session_data.get("data", {}).get("user")

        if not user:
            session_data = frappe.cache().hget("session", sid, shared=False)
            if session_data:
                user = session_data.get("data", {}).get("user")

        if not user:
            session_data = frappe.cache().get(f"session:{sid}")
            if session_data:
                user = session_data.get("user")

        if not user or user == "Guest":
            create_log(
                "Session Auth Debug",
                f"SID header provided but session not found: {sid}"
            )
            return

        # The cache reads above are raw lookups — unlike Frappe's native
        # cookie-based session init, they never check whether the session
        # has actually expired. Cross-origin requests never carry the
        # cookie, so without this check a header-authenticated session
        # would never expire, no matter how "Session Expiry" is configured.
        if _is_session_expired(sid):
            return  # stay Guest — matches what the cookie path would do

        frappe.set_user(user)
        frappe.local.session["user"] = user
        frappe.local.session["sid"] = sid

    except Exception as e:
        create_log("Session Header Auth Error", f"SID: {sid}\nError: {str(e)}\n{frappe.get_traceback()}")


def _is_session_expired(sid) -> bool:
    """
    Mirrors Frappe's own cookie-based expiry check, using the same
    `Sessions.lastupdate` field and `System Settings.session_expiry`
    setting the cookie path already relies on — so a header-authenticated
    session expires at the same wall-clock moment a cookie-authenticated
    one would.
    """
    lastupdate = frappe.db.get_value("Sessions", {"sid": sid}, "lastupdate")
    if not lastupdate:
        return True  # no session record on file — treat as invalid

    elapsed = (now_datetime() - get_datetime(lastupdate)).total_seconds()
    return elapsed > _get_session_expiry_seconds()


def _get_session_expiry_seconds() -> int:
    expiry_str = frappe.db.get_single_value("System Settings", "session_expiry") or "06:00:00"
    hours, minutes, seconds = (int(part) for part in expiry_str.split(":"))
    return hours * 3600 + minutes * 60 + seconds


# ─────────────────────────────────────────────────────────────
# Profile edit: email uniqueness + phone number change
# ─────────────────────────────────────────────────────────────

@frappe.whitelist()
def check_email_available(email):
    """
    Used by Buyer/Saler Profile Settings before saving Personal
    Information. Same duplicate rule as registration — but here we
    exclude the CURRENT user's own records, since re-saving their own
    unchanged email shouldn't count as a conflict.
    """
    try:
        user = frappe.session.user
        if not user or user == "Guest":
            make_response(success=False, message="Session Not Found.", session_success=False)
            return

        if not email:
            make_response(success=False, message="Please provide an email address.")
            return

        email = email.strip().lower()

        # 1. User doctype — the account's login email.
        existing_user = frappe.db.get_value("User", {"email": email}, "name")
        if existing_user and existing_user != user:
            make_response(
                success=False,
                message="An account with this email already exists. Try logging in instead.",
            )
            return

        # 2. Buyer Profile — excluding the current user's own profile.
        existing_buyer = frappe.db.get_value(
            BUYER_PROFILE_DOCTYPE, {"email": email, "user": ["!=", user]}, "name"
        )
        if existing_buyer:
            make_response(success=False, message="This email is already in use on another account.")
            return

        # 3. Saler Profile / Auction User Profile — same check.
        existing_saler = frappe.db.get_value(
            SALER_PROFILE_DOCTYPE, {"email": email, "user": ["!=", user]}, "name"
        ) or frappe.db.get_value(AUCTION_PROFILE_DOCTYPE, {"email": email, "user": ["!=", user]}, "name")
        if existing_saler:
            make_response(success=False, message="This email is already in use on another account.")
            return

        make_response(success=True, message="Email is available")
    except Exception as e:
        create_log("check_email_available", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message="Something went wrong. Please try again.")



@frappe.whitelist()
def update_phone_number(phone, profile_doctype=None, profile_name=None):
    """
    Updates the logged-in user's phone number across:
      - User.mobile_no / User.phone
      - The calling profile doctype's own `phone` field (Buyer Profile
        or Saler Profile) so both stay consistent.
    """
    try:
        user = frappe.session.user
        if not user or user == "Guest":
            make_response(success=False, message="Session Not Found.", session_success=False)
            return

        if not phone:
            make_response(success=False, message="Please provide a phone number.")
            return

        cleaned = phone.strip()

        existing = frappe.db.get_value("User", {"mobile_no": cleaned}, "name")
        if existing and existing != user:
            make_response(
                success=False,
                message="An account with this phone number already exists. Try logging in instead.",
            )
            return

        # A phone number can only ever belong to ONE person — checked
        # directly against both profile doctypes' own `phone` field (not
        # just User.mobile_no above), same shape as check_email_available's
        # duplicate check. Excludes the caller's OWN records by `user`,
        # not by profile name, so a dual-role account's Buyer Profile and
        # Saler Profile — which legitimately share the same phone from
        # registration — never conflict with each other; only a genuinely
        # different account's profile blocks the save.
        existing_buyer = frappe.db.get_value(
            BUYER_PROFILE_DOCTYPE, {"phone": cleaned, "user": ["!=", user]}, "name"
        )
        if existing_buyer:
            make_response(
                success=False,
                message="This phone number is already in use on another account.",
            )
            return

        existing_saler = frappe.db.get_value(
            SALER_PROFILE_DOCTYPE, {"phone": cleaned, "user": ["!=", user]}, "name"
        ) or frappe.db.get_value(AUCTION_PROFILE_DOCTYPE, {"phone": cleaned, "user": ["!=", user]}, "name")
        if existing_saler:
            make_response(
                success=False,
                message="This phone number is already in use on another account.",
            )
            return

        if profile_doctype not in (BUYER_PROFILE_DOCTYPE, SALER_PROFILE_DOCTYPE, AUCTION_PROFILE_DOCTYPE):
            make_response(success=False, message="Invalid profile type.")
            return

        if not profile_name or not frappe.db.exists(profile_doctype, profile_name):
            make_response(success=False, message="Profile not found.")
            return

        profile_doc = frappe.get_doc(profile_doctype, profile_name)
        if profile_doc.user != user:
            make_response(success=False, message="You don't have permission to update this profile.")
            return

        user_doc = frappe.get_doc("User", user)
        user_doc.flags.ignore_permissions = True
        user_doc.mobile_no = cleaned
        user_doc.phone = cleaned
        user_doc.save()

        profile_doc.flags.ignore_permissions = True
        profile_doc.phone = cleaned
        profile_doc.save()

        frappe.db.commit()
        make_response(success=True, message="Phone number updated.", data={"phone": cleaned})
    except Exception as e:
        frappe.db.rollback()
        frappe.clear_messages()
        create_log("update_phone_number", f"{e}\n{frappe.get_traceback()}")
        make_response(success=False, message=clean_error_message(e))