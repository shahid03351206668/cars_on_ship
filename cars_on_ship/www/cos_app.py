import frappe

def get_context(context):
    context.no_cache = 1
    context.show_sidebar = 0
    context.base_template_path = "templates/web.html"