from . import __version__ as app_version

app_name = "cars_on_ship"
app_title = "Cars on Ship"
app_publisher = "Codes Soft"
app_description = "Car import platform"
app_email = "Info@codessoft.com"
app_license = "MIT"

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/cars_on_ship/css/cars_on_ship.css"
# app_include_js = "/assets/cars_on_ship/js/cars_on_ship.js"

# include js, css files in header of web template
# web_include_css = "/assets/cars_on_ship/css/cars_on_ship.css"
# web_include_js = "/assets/cars_on_ship/js/cars_on_ship.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "cars_on_ship/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
#	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Jinja
# ----------

# add methods and filters to jinja environment
jinja = {"methods": ["cars_on_ship.invoicing.cos_secondary"]}  # print formats: {{ cos_secondary(doc, doc.grand_total) }}

# Installation
# ------------

# before_install = "cars_on_ship.install.before_install"
# after_install = "cars_on_ship.install.after_install"

# Uninstallation
# ------------

# before_uninstall = "cars_on_ship.uninstall.before_uninstall"
# after_uninstall = "cars_on_ship.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "cars_on_ship.utils.before_app_install"
# after_app_install = "cars_on_ship.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "cars_on_ship.utils.before_app_uninstall"
# after_app_uninstall = "cars_on_ship.utils.after_app_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "cars_on_ship.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
#	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
#	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# DocType Class
# ---------------
# Override standard doctype classes

# override_doctype_class = {
#	"ToDo": "custom_app.overrides.CustomToDo"
# }

# Document Events
# ---------------
# Hook on document methods and events

doc_events = {
    # a Sales Invoice made by hand for a won car is added to that COS Auction Bid when it is submitted (cars_on_ship/invoicing.py)
    "Sales Invoice": {
        "validate": "cars_on_ship.invoicing.set_customer_currency",
        "on_submit": ["cars_on_ship.invoicing.link_invoice", "cars_on_ship.auctioneer.invoice_changed"],
        "on_cancel": ["cars_on_ship.invoicing.unlink_invoice", "cars_on_ship.auctioneer.invoice_changed"],
        "on_update_after_submit": "cars_on_ship.auctioneer.invoice_changed",
    },
    # a confirmed customer payment tells the customer (and the Auctioneers when it settles a won car's invoice)
    "Payment Entry": {
        "on_submit": ["cars_on_ship.invoicing.payment_confirmed", "cars_on_ship.auctioneer.invoice_changed"],
        "on_cancel": "cars_on_ship.auctioneer.invoice_changed",
    },
    # a journal entry (e.g. a credit note settlement) can also pay an invoice: re-check the car's Payment Confirmed stage
    "Journal Entry": {
        "on_submit": "cars_on_ship.auctioneer.invoice_changed",
        "on_cancel": "cars_on_ship.auctioneer.invoice_changed",
    },
    "Ad": {
        "before_insert": "cars_on_ship.ad_expiry.set_ad_defaults",
        "validate": ["cars_on_ship.ad_expiry.protect_ad_lifecycle_fields", "cars_on_ship.auction_verification.protect_verified", "cars_on_ship.currency_rates.set_price_pkr"],
        "after_insert": "cars_on_ship.cos_notify.notify_followers_of_new_ad",
        "on_update": "cars_on_ship.auction_verification.invoice_verification",
    },
    "Activity Log": {
        "after_insert": "cars_on_ship.cos_notify.push_activity_log",
    },
    # a buyer's call back request tells the seller of that car
    "Request Call": {
        "after_insert": "cars_on_ship.cos_notify.notify_call_back_request",
    },
    # "User": {
    #     "on_update": "cars_on_ship.main.create_saler_profile",
    # },
    # Disabled: this fired on every User.save() (including the first one
    # inside authentication.create_user) and raced ahead of
    # authentication._create_profile_if_missing, creating a bare
    # Buyer/Saler Profile with no phone/whatsapp before that function got
    # a chance to run — since a profile already existed by then,
    # _create_profile_if_missing just skipped, so phone/whatsapp were
    # never set. _create_profile_if_missing is the complete, current
    # implementation (phone, whatsapp, verification, 2FA, single-profile-
    # for-sellers); this hook is superseded by it, not complementary.
}

# Scheduled Tasks
# ---------------

# scheduler_events = {
#	"all": [
#		"cars_on_ship.tasks.all"
#	],
#	"daily": [
#		"cars_on_ship.tasks.daily"
#	],
#	"hourly": [
#		"cars_on_ship.tasks.hourly"
#	],
#	"weekly": [
#		"cars_on_ship.tasks.weekly"
#	],
#	"monthly": [
#		"cars_on_ship.tasks.monthly"
#	],
# }

# adds the field that ties an ERPNext Customer to its website user (cars_on_ship/customers.py)
after_migrate = ["cars_on_ship.customers.setup", "cars_on_ship.auction_bids.after_migrate", "cars_on_ship.auctioneer.after_migrate", "cars_on_ship.auctioneer.fill_auction_houses", "cars_on_ship.invoicing.setup", "cars_on_ship.currency_rates.after_migrate", "cars_on_ship.deposits.setup"]

scheduler_events = {
    "hourly": ["cars_on_ship.auctioneer.sync_all_payment_stages"],  # safety net for Payment Confirmed (e.g. Payment Reconciliation)
    "daily": [
        "cars_on_ship.ad_expiry.deactivate_expired_ads",
        "cars_on_ship.currency_rates.refresh_ad_prices",
        "cars_on_ship.currency_rates.update_currency_exchange",
        "cars_on_ship.cos_notify.cleanup_old_notifications",
        "cars_on_ship.auction_access.disable_expired",
    ],
}

# Testing
# -------

# before_tests = "cars_on_ship.install.before_tests"

# Overriding Methods
# ------------------------------
#
# override_whitelisted_methods = {
#	"frappe.desk.doctype.event.event.get_events": "cars_on_ship.event.get_events"
# }
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
#	"Task": "cars_on_ship.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["cars_on_ship.utils.before_request"]
before_request = ["cars_on_ship.authentication.set_session_from_header"]
# after_request = ["cars_on_ship.utils.after_request"]

# Job Events
# ----------
# before_job = ["cars_on_ship.utils.before_job"]
# after_job = ["cars_on_ship.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
#	{
#		"doctype": "{doctype_1}",
#		"filter_by": "{filter_by}",
#		"redact_fields": ["{field_1}", "{field_2}"],
#		"partial": 1,
#	},
#	{
#		"doctype": "{doctype_2}",
#		"filter_by": "{filter_by}",
#		"partial": 1,
#	},
#	{
#		"doctype": "{doctype_3}",
#		"strict": False,
#	},
#	{
#		"doctype": "{doctype_4}"
#	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
#	"cars_on_ship.auth.validate"
# ]
get_default_path = "cars_on_ship.cars_on_ship.utils.get_default_path"
website_redirect_all_to_index = 0
blocked_default_pages = ["about", "faq", "login"]

react_routes = ["cars","seller","buyer","aboutus","how-to-buy","update","contact","terms"]

website_route_rules = [
    # Dev Route (Points to cos.html)
    {"from_route": "/cos/<path:app_path>", "to_route": "cos"},
    {"from_route": "/cos", "to_route": "cos"},
    # Production Route (Points to cos_app.html)
    {"from_route": "/cos_app/<path:app_path>", "to_route": "cos_app"},
    {"from_route": "/cos_app", "to_route": "cos_app"},
]

for rr in react_routes:
    website_route_rules.append({"from_route": f"/{rr}/<path:app_path>", "to_route": "cos_app"})
    website_route_rules.append({"from_route": f"/{rr}", "to_route": "cos_app"})

for bdp in blocked_default_pages:
    website_route_rules.append({"from_route": f"/{bdp}/<path:app_path>", "to_route": "cos_app"})
    website_route_rules.append({"from_route": f"/{bdp}", "to_route": "cos_app"})

# home_page = "cos_app"