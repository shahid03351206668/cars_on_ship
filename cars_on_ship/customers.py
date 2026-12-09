"""One ERPNext Customer, and the Customer role, for every Seller, Buyer and Auction User.

Payments (Payment Entry, invoices, the account statement) in ERPNext are made against a Customer, so every person
who registers gets one. The Customer is tied to the website user by a custom field, `cos_user` (the User's email), so
it can always be found again whatever the person's name is.

- `ensure_customer(...)` is idempotent: it returns the person's Customer and only creates it when there is none.
- `create_user` (authentication.py) calls it right after the account is made. If ERPNext fails or is not installed,
  the sign-up still succeeds; the problem is written to the Error Log and `create_missing_customers` (below) or the
  next call of `ensure_customer` makes the Customer later.
- `setup` runs after every `bench migrate` and adds the `cos_user` field to Customer.
- To make Customers for the accounts that already exist:
      bench --site carsonship.com execute cars_on_ship.customers.create_missing_customers
"""

import frappe

CUSTOMER = "Customer"
LINK_FIELD = "cos_user"
ROLES = ("Sales User", "Buyer", "Auction User")  # Seller, Buyer, Auction User
CUSTOMER_ROLE = "Customer"  # ERPNext's own role; every one of them carries it


def available():
    """True when ERPNext's Customer exists on this site and carries our link field."""
    return bool(frappe.db.exists("DocType", CUSTOMER)) and frappe.get_meta(CUSTOMER).has_field(LINK_FIELD)


def setup():
    """after_migrate: the field that ties a Customer to its website user."""
    if not frappe.db.exists("DocType", CUSTOMER):
        print("Cars on Ship: ERPNext's Customer doctype was not found, so no Customer link field was added.")
        return
    if frappe.get_meta(CUSTOMER).has_field(LINK_FIELD):
        return
    from frappe.custom.doctype.custom_field.custom_field import create_custom_field

    create_custom_field(
        CUSTOMER,
        {
            "fieldname": LINK_FIELD,
            "label": "Cars on Ship User",
            "fieldtype": "Link",
            "options": "User",
            "insert_after": "customer_name",
            "read_only": 1,
            "no_copy": 1,
            "search_index": 1,
            "description": "The website account (Seller, Buyer or Auction User) this Customer belongs to",
        },
    )
    frappe.clear_cache(doctype=CUSTOMER)


def get_customer(user):
    """The Customer of a website user (their email), or None."""
    return frappe.db.get_value(CUSTOMER, {LINK_FIELD: user}, "name") if available() else None


def _default(settings_field, doctype, fallback):
    value = frappe.db.get_single_value("Selling Settings", settings_field)
    if value and frappe.db.exists(doctype, value):
        return value
    if frappe.db.exists(doctype, fallback):
        return fallback
    # any real group/territory (not a folder) so the Customer can still be saved
    return frappe.db.get_value(doctype, {"is_group": 0}, "name")


def ensure_customer(user, full_name, email=None, phone=None, company_name=None):
    """The Customer of this website user; made now when there is none. Returns its name, or None when ERPNext
    cannot make one (the reason is in the Error Log)."""
    if not available():
        frappe.log_error(
            "ERPNext's Customer (or its Cars on Ship User field) is missing. Run bench migrate; if ERPNext is not "
            "installed on this site it has to be installed first.",
            "Customer creation",
        )
        return None

    existing = get_customer(user)
    if existing:
        return existing

    # a failed insert must not spoil the sign-up that is running around it
    frappe.db.savepoint("cos_customer")
    try:
        customer = frappe.new_doc(CUSTOMER)
        customer.customer_name = (full_name or user).strip()[:140]
        customer.customer_type = "Individual"
        customer.customer_group = _default("customer_group", "Customer Group", "Individual")
        customer.territory = _default("territory", "Territory", "All Territories")
        customer.set(LINK_FIELD, user)
        if email:
            customer.email_id = email  # ERPNext turns these two into the Customer's primary Contact
        if phone:
            customer.mobile_no = phone
        if company_name:
            customer.customer_details = f"Company: {company_name}"
        customer.flags.ignore_permissions = True
        customer.insert()
        return customer.name
    except Exception:
        frappe.db.rollback(save_point="cos_customer")
        frappe.log_error(frappe.get_traceback(), "Customer creation")
        return None


def give_customer_role(user):
    """Adds the Customer role to a user that lacks it. Returns True when it was added.
    The row is inserted directly so none of the User form's own checks run."""
    if not frappe.db.exists("Role", CUSTOMER_ROLE):
        frappe.get_doc({"doctype": "Role", "role_name": CUSTOMER_ROLE, "desk_access": 0}).insert(ignore_permissions=True)
    if frappe.db.exists("Has Role", {"parent": user, "parenttype": "User", "role": CUSTOMER_ROLE}):
        return False
    frappe.get_doc(
        {"doctype": "Has Role", "parent": user, "parenttype": "User", "parentfield": "roles", "role": CUSTOMER_ROLE}
    ).insert(ignore_permissions=True)
    frappe.clear_cache(user=user)
    return True


def create_missing_customers():
    """Makes a Customer for every existing Seller, Buyer and Auction User that has none. Safe to run again."""
    if not frappe.db.exists("DocType", CUSTOMER):
        print("ERPNext is not installed on this site (there is no Customer doctype). Install it first: bench get-app erpnext, then bench --site <site> install-app erpnext.")
        return
    if not available():
        print("The Customer doctype exists, but its Cars on Ship User field does not yet. Run: bench --site carsonship.com migrate")
        return
    users = frappe.get_all(
        "User",
        filters={
            "enabled": 1,
            "name": ["not in", ("Administrator", "Guest")],
            "user_type": "Website User",
        },
        fields=["name", "full_name", "email", "mobile_no"],
        limit_page_length=0,
    )
    with_role = {r.parent for r in frappe.get_all("Has Role", filters={"role": ["in", ROLES], "parenttype": "User"}, fields=["parent"], limit_page_length=0)}
    made = skipped = failed = roles = 0
    for u in users:
        if u.name not in with_role:
            continue
        if give_customer_role(u.name):
            roles += 1
        if get_customer(u.name):
            skipped += 1
            continue
        if ensure_customer(u.name, u.full_name, u.email, u.mobile_no):
            made += 1
        else:
            failed += 1
        frappe.db.commit()
    frappe.db.commit()
    print(f"Customers made: {made}, already had one: {skipped}, failed (see Error Log): {failed}; Customer role added to {roles} users")
