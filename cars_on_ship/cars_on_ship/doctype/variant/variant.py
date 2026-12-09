# Copyright (c) 2026, Codes Soft and contributors
# For license information, please see license.txt

# import frappe
import frappe
from frappe.model.document import Document

class Variant(Document):
    def autoname(self):
        self.name = f"{self.model}-{self.variant}-{self.year}"
