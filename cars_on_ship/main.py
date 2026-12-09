import frappe

def create_saler_profile(doc, method):
    frappe.log_error("Function Triggered", "DEBUG")

    # Log user
    frappe.log_error(f"User: {doc.name}", "DEBUG")

    # Get roles
    roles = frappe.get_roles(doc.name)
    frappe.log_error(f"Roles: {roles}", "DEBUG")

    # Check for Sales User role
    if "Sales User" in roles:
        frappe.log_error("Sales User role FOUND", "DEBUG")

        # Check existing profile
        if frappe.db.exists("Saler Profile", {"user": doc.name}):
            frappe.log_error("Saler Profile already exists", "DEBUG")
        else:
            frappe.log_error("Creating Saler Profile...", "DEBUG")

            sales_profile = frappe.get_doc({
                "doctype": "Saler Profile",
                "user": doc.name,
                "full_name": doc.full_name,
                "email": doc.email
            })

            sales_profile.insert(ignore_permissions=True)
            frappe.log_error("Saler Profile CREATED", "DEBUG")

    # Check for Buyer role
    elif "Buyer" in roles:
        frappe.log_error("Buyer role FOUND", "DEBUG")

        # Check existing profile
        if frappe.db.exists("Buyer Profile", {"user": doc.name}):
            frappe.log_error("Buyer Profile already exists", "DEBUG")
        else:
            frappe.log_error("Creating Buyer Profile...", "DEBUG")

            buyer_profile = frappe.get_doc({
                "doctype": "Buyer Profile",
                "user": doc.name,
                "full_name": doc.full_name,
                "email": doc.email
            })

            buyer_profile.insert(ignore_permissions=True)
            frappe.log_error("Buyer Profile CREATED", "DEBUG")

    else:
        frappe.log_error("No matching role (Sales User / Buyer) found", "DEBUG")