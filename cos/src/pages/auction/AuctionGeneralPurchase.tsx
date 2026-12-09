import { useMemo, useState, type ReactNode } from "react"
import { FileText } from "lucide-react"
import toast from "react-hot-toast"
import { openBillOfLading, openInvoicePdf, useGeneralPurchase, type Invoice, type PurchaseCar } from "@/api/invoices"
import { DASH, dmy, money, textOr } from "@/lib/auctionFormat"
import { Filters, type Filter } from "./PaymentsShell"
import PayInvoice from "./PayInvoice"

const TOAST = { duration: 2500 }
const DISPLAY = ["Purchase", "Pending Invoice", "Purchase History", "Arriving Vehicles"] as const

const sum = (list: Invoice[], key: "total" | "paid" | "outstanding") => list.reduce((a, i) => a + i[key], 0)
const invoicesOf = (c: PurchaseCar) => (c.main ? [c.main, ...c.extra] : [])
const thousands = (n: number) => `${Math.round(n / 1000).toLocaleString("en-US")} K`
const date = (iso: string) => dmy(iso) || DASH
// MXPK11-2156035 -> the model code MXPK11 (the part of the chassis number before the dash)
const modelCode = (chassis: string) => (chassis.includes("-") ? chassis.split("-")[0] : "")
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

// ── Table ────────────────────────────────────────────────────────────────
interface Col {
  head: string
  cell: (c: PurchaseCar) => ReactNode
  className?: string // on every cell of the column
}

function DataTable({ cols, rows, min }: { cols: Col[]; rows: PurchaseCar[]; min: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full border-collapse text-left text-[13px] text-[#212123] ${min}`}>
        <thead>
          <tr className="bg-[#f4f5f5]">
            {cols.map((c, i) => (
              <th key={c.head} className={`h-[42px] px-[7px] align-middle text-[13px] font-semibold leading-[17px] ${i ? "border-l border-[#dcdcdc]" : ""}`}>
                {c.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t border-[#e3e3e3] even:bg-[#f4f5f5]">
              {cols.map((c, i) => (
                <td key={c.head} className={`px-[7px] py-[10px] align-middle ${i ? "border-l border-[#dcdcdc]" : ""} ${c.className ?? ""}`}>
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const Photo = ({ car }: { car: PurchaseCar }) => (
  <span className="block h-[30px] w-[38px] overflow-hidden rounded-[3px] bg-[#eceef0]">{car.photo && <img src={car.photo} alt="" className="size-full object-cover" />}</span>
)

// the small orange document button that opens an invoice (or the bill of lading)
function DocButton({ label, onOpen, disabled }: { label: string; onOpen: () => Promise<void>; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true)
        try {
          await onOpen()
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "The document could not be opened.", TOAST)
        } finally {
          setBusy(false)
        }
      }}
      className="flex size-[28px] items-center justify-center rounded-[5px] text-[#f0652e] disabled:text-[#c9c9c9]"
    >
      <FileText className="size-[18px]" strokeWidth={1.6} />
    </button>
  )
}
const invoiceDoc = (label: string, inv?: Invoice | null) => <DocButton label={label} disabled={!inv} onOpen={() => openInvoicePdf(inv!.name)} />

function PayButton({ disabled, onPay }: { disabled?: boolean; onPay: () => void }) {
  return (
    <button type="button" disabled={disabled} onClick={onPay} className="h-[24px] min-w-[39px] rounded-[5px] bg-[#f0652e] px-[8px] text-[12px] font-medium text-white disabled:bg-[#9a9a9a]">
      Pay
    </button>
  )
}

const Orange = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap font-semibold text-[#f0652e]">{children}</span>

// ── Sections ─────────────────────────────────────────────────────────────
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[10px] bg-white">
      <h2 className="px-5 py-[18px] text-[16px] font-bold leading-[22px] text-[#212123] sm:px-[26px]">{title}</h2>
      {children}
    </section>
  )
}

function Footer({ period, label, total, note }: { period: string; label: string; total: string; note?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 bg-[#f4f5f5] px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-[26px]">
      <div className="text-[14px] leading-[28px] text-[#212123] sm:max-w-[60%] sm:text-[15px]">{note}</div>
      <div className="text-left sm:text-right">
        <p className="text-[13px] text-[#212123] sm:text-[14px]">({period})</p>
        <p className="mt-1 text-[14px] text-[#212123] sm:text-[16px]">
          {label} <span className="whitespace-nowrap text-[18px] font-semibold text-[#f0652e] sm:text-[22px]">{total}</span>
        </p>
      </div>
    </div>
  )
}

const Empty = ({ text }: { text: string }) => <p className="border-t border-[#e3e3e3] px-5 py-10 text-center text-[15px] text-[#656565]">{text}</p>

// ── Page ─────────────────────────────────────────────────────────────────
export default function AuctionGeneralPurchase() {
  const { data, isLoading, isError, refetch } = useGeneralPurchase()
  const [filter, setFilter] = useState<Filter>({ chassis: "", all: true, from: "", to: "", display: DISPLAY[0] })
  const [payFor, setPayFor] = useState<string | null>(null) // the invoice being paid

  const cars = useMemo(() => {
    const q = filter.chassis.trim().toLowerCase()
    return (data?.cars ?? []).filter((c) => {
      if (q && !c.chassis.toLowerCase().includes(q)) return false
      if (!filter.all) {
        if (filter.from && c.won_on < filter.from) return false
        if (filter.to && c.won_on > filter.to) return false
      }
      return true
    })
  }, [data, filter])

  const cur = (c: PurchaseCar) => c.main?.currency || ""
  // all amounts in a table are in the invoices' currency; every invoice of a customer is in the company currency
  const currency = cars.map(cur).find(Boolean) ?? ""
  const pending = cars.filter((c) => sum(invoicesOf(c), "outstanding") > 0)
  // a car is in the purchase history only once its main invoice has been issued (a won car with no invoice yet is not a purchase)
  const history = cars.filter((c) => !!c.main)
  const arriving = cars.filter((c) => c.departed && (!c.eta || c.eta >= today()))
  const from = !filter.all && filter.from ? filter.from : cars.map((c) => c.won_on).filter(Boolean).sort()[0] || ""
  const to = !filter.all && filter.to ? date(filter.to) : "Present"
  const period = `Period: ${from ? date(from) : DASH} to ${to}`
  const show = (section: string) => filter.display === DISPLAY[0] || filter.display === section

  const photoCol: Col = { head: "Photo", cell: (c) => <Photo car={c} /> }
  const ident: Col[] = [
    { head: "Code No", cell: (c) => textOr(c.lot_number) },
    { head: "Maker", cell: (c) => textOr(c.make) },
    { head: "Car Name", cell: (c) => textOr(c.model) },
  ]

  const pendingCols: Col[] = [
    photoCol,
    ...ident,
    { head: "Year", cell: (c) => textOr(c.year) },
    { head: "Model", cell: (c) => textOr(modelCode(c.chassis)) },
    { head: "Deposit Amount", cell: (c) => <span className="whitespace-nowrap font-semibold text-[#00c8b3]">{c.main ? money(c.main.paid, c.main.currency) : DASH}</span> },
    { head: "Pending Amount", cell: (c) => (c.main ? <Orange>{money(c.main.outstanding, c.main.currency)}</Orange> : DASH) },
    {
      head: "1st Invoice",
      cell: (c) => (
        <span className="flex items-center gap-2">
          {invoiceDoc("Open the 1st invoice", c.main)}
          <PayButton disabled={!c.main || c.main.outstanding <= 0} onPay={() => setPayFor(c.main!.name)} />
        </span>
      ),
    },
    { head: "Other Charges", cell: (c) => (c.extra.length ? <Orange>{money(sum(c.extra, "outstanding"), c.extra[0].currency)}</Orange> : DASH) },
    {
      head: "2nd Invoice",
      cell: (c) => (
        <span className="flex items-center gap-2">
          {invoiceDoc("Open the 2nd invoice", c.extra[0])}
          <PayButton disabled={!c.extra.length || c.extra[0].outstanding <= 0} onPay={() => setPayFor(c.extra[0].name)} />
        </span>
      ),
    },
    { head: "Status", cell: () => <span className="inline-flex h-[30px] min-w-[86px] items-center justify-center rounded-[10px] bg-[#f0652e]/10 px-3 text-[15px] font-semibold text-[#d67128]">Pending</span> },
    {
      head: "Total Pending Amount",
      cell: (c) => {
        const owing = sum(invoicesOf(c), "outstanding")
        const open = invoicesOf(c).filter((i) => i.outstanding > 0)
        // one Pay pays one invoice: with a single unpaid invoice it can pay it, otherwise each invoice has its own Pay button
        return (
          <span className="flex items-center gap-3">
            <Orange>{money(owing, currency)}</Orange>
            <PayButton disabled={open.length !== 1} onPay={() => setPayFor(open[0].name)} />
          </span>
        )
      },
    },
  ]

  const historyCols: Col[] = [
    photoCol,
    { head: "Code No", cell: (c) => textOr(c.lot_number) },
    { head: "Docs", cell: (c) => invoiceDoc("Open the invoice", c.main) },
    { head: "Maker", cell: (c) => textOr(c.make) },
    { head: "Car Name", cell: (c) => textOr(c.model) },
    { head: "Model", cell: (c) => textOr(modelCode(c.chassis)) },
    { head: "Chassis No", cell: (c) => <span className="break-all">{textOr(c.chassis)}</span> },
    { head: "Auction Date", cell: (c) => <span className="whitespace-nowrap">{date(c.auction_date)}</span> },
    { head: "ETD", cell: (c) => <span className="whitespace-nowrap">{date(c.etd)}</span> },
    { head: "ETA", cell: (c) => <span className="whitespace-nowrap">{date(c.eta)}</span> },
    { head: "Location", cell: (c) => textOr(c.location.toUpperCase()) },
    {
      head: "Ship Name",
      cell: (c) =>
        c.vessel || c.booking_no || c.bl_no ? (
          <span className="block min-w-[100px] leading-[20px]">
            {c.vessel && <span className="block">{c.vessel}</span>}
            {c.booking_no && <span className="block">bkg {c.booking_no}</span>}
            {c.bl_no && <span className="block text-[12px]">(bill of lading {c.bl_no})</span>}
          </span>
        ) : (
          DASH
        ),
    },
    { head: "Term", cell: () => DASH },
    {
      head: "Price / Paid / Balance",
      cell: (c) => {
        const inv = invoicesOf(c)
        const total = sum(inv, "total")
        if (!inv.length) return DASH
        return (
          <span className="block text-right leading-[20px]">
            <span className="block">{thousands(total)}</span>
            <span className="block">{total > 0 ? Math.round((sum(inv, "paid") / total) * 100) : 0} %</span>
            <span className="block">{thousands(sum(inv, "outstanding"))}</span>
          </span>
        )
      },
    },
    { head: "Auction House", cell: (c) => textOr(c.auction_house) },
  ]

  const arrivingCols: Col[] = [
    photoCol,
    ...ident,
    { head: "Invoice", cell: (c) => invoiceDoc("Open the invoice", c.main) },
    { head: "Fright / Mescaline", cell: (c) => invoiceDoc("Open the freight / additional charges invoice", c.extra[0]) },
    { head: "Year", cell: (c) => textOr(c.year) },
    { head: "Model", cell: (c) => textOr(modelCode(c.chassis)) },
    { head: "Chassis No", cell: (c) => <span className="break-all">{textOr(c.chassis)}</span> },
    { head: "ETD", cell: (c) => <span className="whitespace-nowrap">{date(c.etd)}</span> },
    {
      head: "Vessel Name",
      cell: (c) =>
        c.vessel || c.booking_no ? (
          <span className="block min-w-[100px] leading-[20px]">
            {c.vessel && <span className="block">{c.vessel}</span>}
            {c.booking_no && <span className="block">BKG {c.booking_no}</span>}
          </span>
        ) : (
          DASH
        ),
    },
    { head: "ETA", cell: (c) => <span className="whitespace-nowrap">{date(c.eta)}</span> },
    {
      head: "B/L",
      cell: (c) =>
        c.has_bl ? (
          <button
            type="button"
            onClick={() => openBillOfLading(c.name).catch((e) => toast.error(e instanceof Error ? e.message : "The document could not be opened.", TOAST))}
            className="whitespace-nowrap font-medium uppercase text-[#1a8cff]"
          >
            Bill of lading
          </button>
        ) : (
          textOr(c.bl_no)
        ),
    },
    { head: "Price", cell: (c) => <span className="whitespace-nowrap">{c.main ? money(sum(invoicesOf(c), "total"), currency) : DASH}</span> },
    { head: "Balance", cell: (c) => (c.main ? <Orange>{money(sum(invoicesOf(c), "outstanding"), currency)}</Orange> : DASH) },
  ]

  return (
    <div className="space-y-[16px]">
      <Filters options={DISPLAY} onSearch={setFilter} />

      {isLoading && <p className="rounded-[10px] bg-white py-10 text-center text-[15px] text-[#656565]">{DASH}</p>}
      {isError && (
        <p className="rounded-[10px] bg-white py-10 text-center text-[15px] text-[#656565]">
          Your purchases could not be loaded.{" "}
          <button type="button" onClick={() => refetch()} className="font-medium text-[#f0652e] underline">
            Try again
          </button>
        </p>
      )}

      {data && show("Pending Invoice") && (
        <Card title="Pending Invoice">
          {pending.length ? <DataTable cols={pendingCols} rows={pending} min="min-w-[1100px]" /> : <Empty text="You have no pending invoices." />}
          <Footer period={period} label="TOTAL Pending Amount (CARS):" total={`${Math.round(sum(pending.flatMap(invoicesOf), "outstanding")).toLocaleString("en-US")} ${currency}`.trim()} />
        </Card>
      )}

      {data && show("Purchase History") && (
        <Card title="Purchase History (Cars)">
          {history.length ? <DataTable cols={historyCols} rows={history} min="min-w-[1100px]" /> : <Empty text={cars.length ? "Your won cars will appear here once our team issues their invoice." : data.cars.length ? "No car matches these filters." : "You have no won cars yet."} />}
          <Footer
            period={period}
            label="Total General Purchases (CARS):"
            total={`${Math.round(sum(history.flatMap(invoicesOf), "total")).toLocaleString("en-US")} ${currency}`.trim()}
            note={
              pending.length ? (
                <>
                  <p>COS is waiting for payment for the cars you ordered.</p>
                  <p>As soon as your full payment is paid, your vehicle will be arranged for shipment right away.</p>
                </>
              ) : undefined
            }
          />
        </Card>
      )}

      {data && show("Arriving Vehicles") && (
        <Card title="Arriving Vehicles Without Balance">
          {arriving.length ? <DataTable cols={arrivingCols} rows={arriving} min="min-w-[1100px]" /> : <Empty text="No vehicles are on their way right now." />}
          <Footer period={period} label="Total General Purchases (CARS):" total={`${Math.round(sum(arriving.flatMap(invoicesOf), "total")).toLocaleString("en-US")} ${currency}`.trim()} />
        </Card>
      )}
      {payFor && <PayInvoice invoice={payFor} onClose={() => setPayFor(null)} />}
    </div>
  )
}
