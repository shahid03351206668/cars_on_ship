import { useMemo, useRef, useState } from "react"
import { Check, ChevronDown } from "lucide-react"
import toast from "react-hot-toast"
import { openInvoicePdf, usePaymentsInvoices, type Invoice, type PayStatus, type PaymentCar } from "@/api/invoices"
import AccountHeader from "@/components/profile/AccountHeader"
import PayInvoice from "./PayInvoice"
import { Filters, type Filter } from "./PaymentsShell"
import { DASH, dmy as dmyRaw, money, textOr } from "@/lib/auctionFormat"

const TOAST = { duration: 2500 }

const dmy = (iso: string) => dmyRaw(iso) || DASH
const longDate = (iso: string) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : DASH)

const FILTERS = ["All", "Paid", "Partially Paid", "Unpaid"] as const

const PILL: Record<string, string> = {
  Paid: "bg-[#34c759]/10 text-[#34c759]",
  "Partially Paid": "bg-[#f0652e]/10 text-[#d67128]",
  Unpaid: "bg-[#f0652e]/10 text-[#d67128]",
  "No invoice": "bg-[#eceef0] text-[#656565]",
}

const Pill = ({ status, className = "" }: { status: string; className?: string }) => (
  <span className={`inline-flex h-[34px] min-w-[104px] shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] px-3 text-[14px] font-semibold sm:text-[16px] ${PILL[status] ?? PILL["No invoice"]} ${className}`}>{status}</span>
)

// ── One invoice ──────────────────────────────────────────────────────────
function InvoiceBlock({ invoice, heading, payLabel, onPay, children }: { invoice: Invoice; heading: string; payLabel: string; onPay: () => void; children?: React.ReactNode }) {
  const [busy, setBusy] = useState(false)
  const view = async () => {
    setBusy(true)
    try {
      await openInvoicePdf(invoice.name)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The invoice could not be opened.", TOAST)
    } finally {
      setBusy(false)
    }
  }
  const cur = invoice.currency
  const row = "flex items-center justify-between gap-4 px-[23px] text-[14px] sm:text-[16px]"
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[18px] font-bold text-[#212123]">{heading}</p>
          <p className="mt-2 text-[14px] text-[#656565] sm:text-[16px]">Issued: {longDate(invoice.date)}</p>
        </div>
        <Pill status={invoice.status} />
      </div>

      <div className="mt-4 overflow-hidden rounded-[3px] border border-[#eceef0]">
        <div className={`${row} h-[44px] bg-[#eceef0]/50 font-bold text-[#212123]`}>
          <span>Description</span>
          <span>Amount</span>
        </div>
        {invoice.items.map((it, i) => (
          <div key={i} className={`${row} min-h-[48px] border-b border-[#eceef0] py-2 text-[#212123]`}>
            <span className="min-w-0 break-words">{textOr(it.description)}</span>
            <span className="whitespace-nowrap">{money(it.amount, cur)}</span>
          </div>
        ))}
        {invoice.payments.map((p, i) => (
          <div key={i} className={`${row} min-h-[48px] border-b border-[#eceef0] py-2 text-[#212123]`}>
            <span className="min-w-0 break-words">Payment received{p.date ? ` · ${dmy(p.date)}` : ""}</span>
            <span className="flex items-center gap-1 whitespace-nowrap text-[#34c759]">
              <Check className="size-[13px]" strokeWidth={2.5} /> {money(p.amount, cur)}
            </span>
          </div>
        ))}
        <div className={`${row} min-h-[52px] py-2 text-[#212123]`}>
          <span>Outstanding</span>
          <span className="whitespace-nowrap">
            <b>{Math.round(invoice.outstanding).toLocaleString("en-US")}</b> {cur}
          </span>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {invoice.outstanding > 0 && (
          <button type="button" onClick={onPay} className="h-[52px] w-full rounded-[8.7px] bg-[#111113] text-[18px] font-medium text-white sm:text-[20px]">
            {payLabel}
          </button>
        )}
        <button type="button" disabled={busy} onClick={view} className="h-[52px] w-full rounded-[8.7px] border border-[#d8d8d8] text-[18px] font-medium text-[#656565] disabled:opacity-60 sm:text-[20px]">
          {busy ? "Opening…" : "View/Download Invoice"}
        </button>
        {children}
      </div>
    </div>
  )
}

// ── One car ──────────────────────────────────────────────────────────────
function CarCard({ car, index, open, onToggle, onPay }: { car: PaymentCar; index: number; open: boolean; onToggle: () => void; onPay: (invoice: string) => void }) {
  const extraRef = useRef<HTMLDivElement>(null)
  const main = car.main
  const percent = main && main.total > 0 ? Math.min(100, Math.round((main.paid / main.total) * 100)) : 0
  return (
    <article className="overflow-hidden rounded-[15px] border border-[#d9d9d9]">
      <button type="button" onClick={onToggle} aria-expanded={open} className={`flex w-full items-center gap-3 px-4 py-[18px] text-left sm:gap-5 sm:px-[17px] ${open ? "bg-[#eceef0]/50" : ""}`}>
        <span className="relative block h-[60px] w-[82px] shrink-0 overflow-hidden rounded-[10px] bg-[#eceef0] sm:h-[80px] sm:w-[108px]">
          {car.photo && <img src={car.photo} alt="" className="size-full object-cover" />}
          <span className="absolute left-[10px] top-[11px] rounded-[6px] bg-white px-[6px] py-[3px] text-[12px] font-semibold leading-none text-[#111113]">#{String(index + 1).padStart(2, "0")}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] text-[#656565] sm:text-[16px]">
            {[car.lot_number && `COS-${car.lot_number}`, car.year].filter(Boolean).join(" · ") || DASH}
          </span>
          <span className="block truncate text-[20px] font-medium leading-[1.2] text-[#212123] sm:text-[32px]">{textOr(car.title)}</span>
          <span className="block truncate text-[14px] text-[#656565] sm:text-[16px]">Chassis: {textOr(car.chassis)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-4 self-stretch sm:justify-between">
          <Pill status={car.status} />
          <ChevronDown className={`size-[22px] text-[#212123] transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={1.5} />
        </span>
      </button>

      {open && (
        <div className="space-y-10 px-4 pb-8 pt-6 sm:px-[24px]">
          {!main ? (
            <p className="rounded-[10px] bg-[#eceef0]/50 px-4 py-8 text-center text-[15px] text-[#656565]">No invoice has been issued for this car yet. It will appear here as soon as our team issues it.</p>
          ) : (
            <>
              <section>
                <h3 className="text-[20px] font-semibold text-[#212123] sm:text-[24px]">Payment Overview</h3>
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <div className="sm:pl-5">
                    <p className="text-[16px] text-[#212123] sm:text-[18px]">Vehicle price</p>
                    <p className="mt-2 text-[24px] font-medium text-[#212123] sm:text-[32px]">{money(main.total, main.currency)}</p>
                  </div>
                  <div className="sm:border-l sm:border-[#d9d9d9] sm:pl-8">
                    <p className="text-[16px] text-[#212123] sm:text-[18px]">Paid so far</p>
                    <p className="mt-2 text-[24px] font-medium text-[#00c8b3] sm:text-[32px]">{money(main.paid, main.currency)}</p>
                  </div>
                </div>
                <div className="mt-6 rounded-[15px] bg-[#eceef0]/50 px-5 py-6 sm:px-8">
                  <p className="text-[16px] text-[#212123] sm:text-[18px]">Remaining amount</p>
                  <p className="mt-2 text-[24px] font-bold text-[#f0652e] sm:text-[32px]">{money(main.outstanding, main.currency)}</p>
                  <div className="mt-5 h-[13px] overflow-hidden rounded-[48px] bg-[#d9d9d9]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-[48px] bg-[#3d53a0]" style={{ width: `${percent}%` }} />
                  </div>
                  <div className="mt-3 flex justify-between text-[16px] text-[#212123] sm:text-[18px]">
                    <span>{percent}% Paid</span>
                    <span>{100 - percent}% Remaining</span>
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-5 text-[20px] font-semibold text-[#212123] sm:text-[24px]">1. Main Vehicle Invoice</h3>
                <InvoiceBlock invoice={main} heading={`Invoice #${main.name}`} payLabel="Pay remaining Amount" onPay={() => onPay(main.name)}>
                  {car.extra.length > 0 && (
                    <button type="button" onClick={() => extraRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="h-[52px] w-full rounded-[8.7px] border border-[#d8d8d8] text-[18px] font-medium text-[#656565] sm:text-[20px]">
                      View/other charges Invoice
                    </button>
                  )}
                </InvoiceBlock>
              </section>

              {car.extra.length > 0 && (
                <section ref={extraRef} className="scroll-mt-4 space-y-10">
                  <h3 className="text-[20px] font-semibold text-[#212123] sm:text-[24px]">2. Additional Charges</h3>
                  {car.extra.map((inv) => (
                    <InvoiceBlock key={inv.name} invoice={inv} heading={`Invoice #${inv.name}`} payLabel="Pay Other Charges" onPay={() => onPay(inv.name)} />
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </article>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────
export default function AuctionPayments() {
  const { data, isLoading, isError, refetch } = usePaymentsInvoices()
  const [filter, setFilter] = useState<Filter>({ chassis: "", all: true, from: "", to: "", display: "All" })
  const [open, setOpen] = useState<string | null>(null) // every car starts closed
  const [payFor, setPayFor] = useState<string | null>(null) // the invoice being paid

  const cars = useMemo(() => {
    const q = filter.chassis.trim().toLowerCase()
    return (data?.cars ?? []).filter((c) => {
      if (q && !c.chassis.toLowerCase().includes(q)) return false
      if (!filter.all) {
        if (filter.from && c.date < filter.from) return false
        if (filter.to && c.date > filter.to) return false
      }
      return filter.display === "All" || c.status === (filter.display as PayStatus)
    })
  }, [data, filter])

  return (
    <div className="mx-auto w-full max-w-none space-y-[16px]">
      <h1 className="text-[18px] font-bold leading-[22px] text-[#212529]">Car Payment &amp; Invoice Management</h1>
      <AccountHeader active="payments" />
      <Filters options={FILTERS} onSearch={setFilter} />

      <section className="space-y-4 rounded-[10px] bg-white px-4 pb-8 pt-6 sm:px-[24px]">
        <h2 className="text-[18px] font-bold text-[#212123]">Vehicle Payment</h2>
        {isLoading && <p className="py-10 text-center text-[15px] text-[#656565]">{DASH}</p>}
        {isError && (
          <p className="py-10 text-center text-[15px] text-[#656565]">
            Your payments could not be loaded.{" "}
            <button type="button" onClick={() => refetch()} className="font-medium text-[#f0652e] underline">
              Try again
            </button>
          </p>
        )}
        {data && cars.length === 0 && <p className="py-10 text-center text-[15px] text-[#656565]">{data.cars.length ? "No car matches these filters." : "You have no won cars yet."}</p>}
        {cars.map((c, i) => (
          <CarCard key={c.name} car={c} index={i} open={open === c.name} onToggle={() => setOpen(open === c.name ? null : c.name)} onPay={setPayFor} />
        ))}
      </section>
      {payFor && <PayInvoice invoice={payFor} onClose={() => setPayFor(null)} />}
    </div>
  )
}
