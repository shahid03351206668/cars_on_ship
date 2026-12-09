import frappe

def get_default_path():
    # Only redirect logged-in (non-guest) users
    if frappe.session.user != "Guest":
        return "/app/cars-on-ship"