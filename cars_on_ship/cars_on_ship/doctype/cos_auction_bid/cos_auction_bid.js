// Copyright (c) 2026, Codes Soft and contributors
// For license information, please see license.txt

frappe.ui.form.on("COS Auction Bid", {
	refresh(frm) {
		// only a won car is invoiced; the invoice is made as a Draft for the accounts team to check and submit
		if (frm.is_new() || frm.doc.status !== "Won") return;
		frm.add_custom_button(__("Create Invoice"), () => create_invoice(frm), __("Create"));
		// the second invoice of the car: opens a new Sales Invoice with the car's details filled in; the rate is left
		// for you to enter. Nothing is saved until you save it.
		frm.add_custom_button(
			__("Extra Charges Invoice"),
			() =>
				frappe.model.open_mapped_doc({
					method: "cars_on_ship.invoicing.make_extra_charges_invoice",
					frm: frm,
				}),
			__("Create")
		);
	},
});

function create_invoice(frm) {
	frappe.call({
		method: "cars_on_ship.invoicing.invoice_defaults",
		args: { bid: frm.doc.name },
		callback: ({ message: d }) => {
			const cur = d.currency || "";
			frappe.prompt(
				[
					// fixed: the vehicle invoice is always for this Item (the server uses it whatever is sent)
					{ fieldname: "item", label: __("Item"), fieldtype: "Link", options: "Item", reqd: 1, read_only: 1, default: "Vehicle Purchase (Auction)" },
					{
						fieldname: "rate",
						label: __("Price of the car {0}", [cur ? "(" + cur + ")" : ""]),
						fieldtype: "Currency",
						reqd: 1,
						default: d.rate || undefined,
						description: d.rate ? __("The bid in yen at the rate the deposit was held at. You can change it.") : __("There is no held rate on this bid, so enter the price."),
					},
					{
						fieldname: "note",
						fieldtype: "HTML",
						options: `<p class="text-muted">${__("The held amount of this bid ({0}) is put in the invoice's Advances table from the customer's deposits. The invoice is saved as a Draft.", [format_currency(d.held, cur)])}</p>`,
					},
				],
				(v) =>
					frappe.call({
						method: "cars_on_ship.invoicing.create_invoice",
						args: { bid: frm.doc.name, item: v.item, rate: v.rate },
						freeze: true,
						freeze_message: __("Creating the invoice..."),
						callback: ({ message: r }) => {
							if (r.allocated < r.held) {
								frappe.msgprint({
									title: __("Check the advances"),
									indicator: "orange",
									message: __("Only {0} of the {1} held could be taken from the customer's deposits.", [format_currency(r.allocated, r.currency), format_currency(r.held, r.currency)]),
								});
							}
							frappe.set_route("Form", "Sales Invoice", r.name);
						},
					}),
				__("Create Invoice"),
				__("Create")
			);
		},
	});
}
