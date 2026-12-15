frappe.pages["erp-admin-dashboard"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({ parent: wrapper, title: __("ERP Admin Dashboard"), single_column: true });
	new ErpAdminDashboard(page);
};

class ErpAdminDashboard {
	constructor(page) {
		this.page = page;
		this.$body = $(page.body);
		this.make_style();
		this.make_filters();
		this.refresh();
	}

	make_style() {
		if ($("#erp-admin-dashboard-style").length) return;
		$(`<style id="erp-admin-dashboard-style">
			.ead-wrap { background: #eceef1; border-radius: 14px; padding: 16px; }
			.ead-bar { background: #fff; border: 1px solid #e1e3e8; border-radius: 12px; padding: 14px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; }
			.ead-search { flex: 1 1 280px; position: relative; }
			.ead-search input { width: 100%; height: 38px; border: 1px solid #d9dce1; border-radius: 8px; padding: 0 38px 0 14px; font-size: 13px; background: #fff; }
			.ead-search svg { position: absolute; right: 12px; top: 11px; width: 16px; height: 16px; stroke: #656565; fill: none; }
			.ead-date { width: 160px; }
			.ead-date .frappe-control, .ead-date .form-group { margin: 0 !important; }
			.ead-date .clearfix, .ead-date .control-label, .ead-date .help-box { display: none !important; }
			.ead-bar > * { margin: 0; align-self: center; }
			.ead-date input { height: 38px; border-radius: 8px; background: #fff; border: 1px solid #d9dce1; }
			.ead-clear { font-size: 12px; color: #656565; cursor: pointer; background: none; border: 0; }
			.ead-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
			@media (max-width: 1400px) { .ead-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
			@media (max-width: 1100px) { .ead-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
			@media (max-width: 800px) { .ead-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
			@media (max-width: 480px) { .ead-grid { grid-template-columns: 1fr; } }
			.ead-card { background: #fff; border: 1px solid #e1e3e8; border-radius: 12px; min-height: 100px; padding: 14px 16px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 2px 6px rgba(20,24,40,.08); }
			.ead-title { font-size: 14px; font-weight: 600; line-height: 1.25; }
			.ead-sub { font-size: 11px; color: #656565; margin-top: 3px; }
			.ead-value { font-size: 22px; font-weight: 700; color: #212123; text-align: right; line-height: 1.1; margin-top: 8px; }
			.ead-loading { opacity: .5; pointer-events: none; }
		</style>`).appendTo("head");
	}

	make_filters() {
		this.$wrap = $('<div class="ead-wrap"></div>').appendTo(this.$body);
		this.$bar = $(`<div class="ead-bar">
			<div class="ead-search">
				<input type="text" placeholder="${__("Search Car, Lot ID, Chassis No, Bidder")}">
				<svg viewBox="0 0 24 24" stroke-width="2"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>
			</div>
			<div class="ead-date ead-from"></div>
			<div class="ead-date ead-to"></div>
			<button class="ead-clear">${__("Clear")}</button>
		</div>`).appendTo(this.$wrap);
		this.$grid = $('<div class="ead-grid"></div>').appendTo(this.$wrap);

		this.$search = this.$bar.find(".ead-search input");
		let timer;
		this.$search.on("input", () => {
			clearTimeout(timer);
			timer = setTimeout(() => this.refresh(), 400);
		});

		const make_date = (selector, label) =>
			frappe.ui.form.make_control({
				parent: this.$bar.find(selector),
				df: { fieldtype: "Date", fieldname: label, placeholder: label, change: () => this.refresh() },
				render_input: true,
			});
		this.from = make_date(".ead-from", __("From Date"));
		this.to = make_date(".ead-to", __("To Date"));

		this.$bar.find(".ead-clear").on("click", () => {
			this.$search.val("");
			this.from.set_value("");
			this.to.set_value("");
			this.refresh();
		});
	}

	refresh() {
		const from_date = this.from.get_value() || "";
		const to_date = this.to.get_value() || "";
		if (from_date && to_date && from_date > to_date) {
			frappe.show_alert({ message: __("From Date cannot be after To Date"), indicator: "red" }, 3);
			return;
		}
		const call = (this.last = (this.last || 0) + 1);
		this.$grid.addClass("ead-loading");
		frappe.call({
			method: "cars_on_ship.admin_dashboard.get_dashboard",
			args: { search: this.$search.val(), from_date, to_date },
			callback: (r) => {
				if (call !== this.last) return; // an older answer arriving late
				this.render(r.message || { cards: [], currency: "" });
			},
			always: () => call === this.last && this.$grid.removeClass("ead-loading"),
		});
	}

	render(data) {
		const money = (v) => `${data.currency} ${Math.round(v).toLocaleString("en-US")}`;
		this.$grid.empty();
		data.cards.forEach((c) => {
			const value = c.value === null ? "-" : c.money ? money(c.value) : Number(c.value).toLocaleString("en-US");
			$(`<div class="ead-card">
				<div>
					<div class="ead-title" style="color:${c.color}">${frappe.utils.escape_html(c.title)}</div>
					<div class="ead-sub">${frappe.utils.escape_html(c.sub)}</div>
				</div>
				<div class="ead-value">${value}</div>
			</div>`).appendTo(this.$grid);
		});
	}
}
