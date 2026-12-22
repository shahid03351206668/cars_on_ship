"""Which profile doctype holds a person's details.

- an Auction User keeps ALL of their details in the "Auction User Profile";
- a Seller (Sales User) keeps them in the "Saler Profile";
- everyone else (a Buyer) in the "Buyer Profile".

An Auction User also holds the Sales User and Buyer roles, so the Auction User role is looked at first.
"""

import frappe

AUCTION = "Auction User Profile"
SALER = "Saler Profile"
BUYER = "Buyer Profile"
AUCTION_ROLE = "Auction User"


def own_doctype(user=None, roles=None):
    """The profile doctype of this user (the logged-in user when none is given)."""
    roles = roles if roles is not None else frappe.get_roles(user or frappe.session.user)
    if AUCTION_ROLE in roles:
        return AUCTION
    if "Sales User" in roles:
        return SALER
    return BUYER


def auction_profile(user, fields):
    """This user's Auction User Profile values (a dict), or None when they have none (not an Auction User)."""
    return frappe.db.get_value(AUCTION, {"user": user}, fields, as_dict=True) if user else None
