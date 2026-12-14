import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { dialogPanelStyle, useDesktopZoom } from "@/hooks/useDesktopZoom"
import { CircleCheck, Minus, Pencil, Plus, X, XCircle } from "lucide-react"
import toast from "react-hot-toast"
import { useQueryClient } from "@tanstack/react-query"
import { useUpdateBid, type AuctionBid } from "@/api/auctionBids"
import { DASH, spaced } from "@/lib/auctionFormat"
import { modeLogo, rateText, sendManualDeposit, useConvert, usePaymentOptions, useWallet, yenOf } from "@/api/payments"
import type { InvoicePayInfo } from "@/api/invoices"
import ReceiptPicker from "./ReceiptPicker"
import deposit from "@/data/auctionDeposit.json"


// How much the + / − buttons of the edit-bid popup move the amount.
export const BID_STEP = 5000

// A pop-up above the page. It is drawn in document.body (outside the scaled dashboard, so it always covers the
// whole screen) and scrolls inside itself when it is taller than the screen. With a `title`, the header stays at
// the top and the optional `footer` (the main button) stays at the bottom while the middle scrolls.
export function Modal({
  label,
  onClose,
  className = "",
  title,
  footer,
  children,
}: {
  label: string
  onClose: () => void
  className?: string
  title?: string
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const zoom = useDesktopZoom()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-3 backdrop-blur-md sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        style={dialogPanelStyle(zoom)}
        className={`relative w-full rounded-[16px] bg-white shadow-2xl ${title ? "flex flex-col overflow-hidden" : "overflow-y-auto"} ${className}`}
      >
        {title ? (
          <>
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#ececec] px-5 py-[14px] sm:px-6">
              <h2 className="text-[16px] font-semibold leading-[22px] text-[#212123]">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="flex size-8 shrink-0 items-center justify-center rounded-full text-[#212123] transition-colors hover:bg-[#f4f4f4]">
                <X className="size-[18px]" strokeWidth={2.2} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
            {footer && <div className="shrink-0 border-t border-[#ececec] bg-white px-5 py-[14px] sm:px-6">{footer}</div>}
          </>
        ) : (
          children
        )}
      </div>
    </div>,
    document.body,
  )
}

// ── Deposit to your wallet ───────────────────────────────────────────────
function Points({ items }: { items: string[] }) {
  return (
    <ul className="space-y-[14px] pl-[4px]">
      {items.map((t) => (
        <li key={t} className="flex items-center gap-[14px] text-[13px] text-[#212123]">
          <CircleCheck className="size-[20px] shrink-0 text-[#34c759]" strokeWidth={1.5} />
          {t}
        </li>
      ))}
    </ul>
  )
}

export function Field({ label, prefix, value, onChange, numeric = false, readOnly = false }: { label: string; prefix?: string; value: string; onChange: (v: string) => void; numeric?: boolean; readOnly?: boolean }) {
  return (
    <div>
      <p className="text-[14px] font-semibold text-[#212123]">{label}</p>
      <div className="mt-[8px] flex h-[40px] overflow-hidden rounded-[6px] border border-[#dcdcdc] bg-white">
        {prefix && <span className="flex w-[50px] shrink-0 items-center justify-center border-r border-[#dcdcdc] bg-[#f5f5f5] text-[14px] font-medium text-[#212123]">{prefix}</span>}
        <input
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(numeric ? e.target.value.replace(/\D/g, "") : e.target.value)}
          inputMode={numeric ? "numeric" : undefined}
          aria-label={label}
          className={`min-w-0 flex-1 px-4 text-[14px] font-medium text-[#212123] outline-none ${readOnly ? "cursor-default bg-[#f5f5f5]" : "bg-transparent"}`}
        />
      </div>
    </div>
  )
}

// The deposit screen. Online payment is switched off for now, so it opens on Manual Deposit: the person picks the
// account they paid into, enters the amount and attaches screenshots; that becomes a Draft Payment Entry. When the
// deposit is for a bid (`bidAmount`), the server works out from the wallet what it still needs (20% of the bid plus
// what the live bids already hold, minus the balance). `onDone` runs once the deposit was saved.
export function DepositDialog({ onClose, onDone, busy = false, bidAmount, lotId, invoice }: { onClose: () => void; onDone: () => void; busy?: boolean; bidAmount?: number; lotId?: string; invoice?: InvoicePayInfo }) {
  const [tab, setTab] = useState<"online" | "manual">("manual")
  const qc = useQueryClient()
  const { data: wallet } = useWallet(bidAmount, lotId)
  // for a bid: what the wallet still lacks (the server works it out from the ledger); otherwise the usual minimum
  const minimum = bidAmount ? (wallet?.bid?.shortfall ?? 0) : 0
  const [typed, setTyped] = useState<string | null>(null)
  const amount = invoice ? String(invoice.extra) : (typed ?? (minimum ? String(minimum) : "")) // an invoice has a fixed amount
  const setAmount = (v: string) => setTyped(v)
  const [mode, setMode] = useState("")
  const [receipts, setReceipts] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<SentDeposit | null>(null)
  const { online, manual } = deposit
  const { data: payOptions, isLoading } = usePaymentOptions()
  const currency = payOptions?.currency
  // what is entered is in the currency of the account paid into (an invoice is always paid in its own currency)
  // an invoice is paid into an account in the invoice's own currency (yen for a car invoice), so only those are offered
  const accounts = (payOptions?.modes ?? []).filter((m) => !invoice || m.account_currency === invoice.currency)
  const entryCur = invoice ? invoice.currency : accounts.find((m) => m.name === mode)?.currency || currency
  const convert = useConvert()
  const money = (n: number) => n.toLocaleString("en-US")

  const tabBtn = (key: typeof tab, label: string, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setTab(key)}
      className={`h-[34px] flex-1 rounded-[6px] text-[13px] font-semibold ${tab === key ? "bg-[#3d53a0] text-white" : "text-[#212123]"} disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {label}
    </button>
  )

  const send = async () => {
    const fail = (m: string) => toast.error(m, { duration: 2500 })
    const value = invoice ? invoice.extra : Number(amount)
    if (!mode) return fail("Choose the account you paid into.")
    if (bidAmount && !wallet?.bid) return fail("Please wait a moment and try again.")
    const inWallet = invoice || !entryCur || !currency ? value : convert(value, entryCur, currency) ?? value // the minimum is in the wallet currency
    if (!value || inWallet < Math.max(minimum, 1)) return fail(minimum ? `The deposit must be at least ${minimum.toLocaleString()} for this bid.` : "Enter the amount you transferred.")
    if (!receipts.length) return fail("Attach a screenshot of your payment.")
    setSending(true)
    try {
      const res = await sendManualDeposit({ mode, amount: value, files: receipts, bidAmount, lotId, invoice: invoice?.invoice })
      qc.invalidateQueries({ queryKey: ["wallet"] })
      qc.invalidateQueries({ queryKey: ["payments-invoices"] })
      qc.invalidateQueries({ queryKey: ["general-purchase"] })
      setSent({ entry: res.name, amount: value, mode, currency: entryCur, invoice: invoice?.invoice, fromWallet: invoice?.wallet })
    } catch (e) {
      fail(e instanceof Error ? e.message : "Your deposit could not be submitted.")
    } finally {
      setSending(false)
    }
  }

  // the main button stays visible at the bottom while the rest scrolls
  const footer = (
    <button
      type="button"
      disabled={busy || sending}
      onClick={send}
      className="flex h-[44px] w-full items-center justify-center gap-[10px] rounded-[10px] bg-[#34c759] text-[15px] font-medium text-white transition-colors hover:bg-[#2db04f] disabled:opacity-60"
    >
      <CircleCheck className="size-[18px]" strokeWidth={1.6} />
      {busy || sending ? "Please wait…" : "I have made the payment"}
    </button>
  )

  if (sent) return <DepositSubmittedDialog sent={sent} forBid={!!bidAmount} onClose={onDone} />

  const title = invoice ? `Pay invoice ${invoice.invoice}` : "Deposit to your wallet"
  return (
    <Modal label={title} title={title} footer={tab === "manual" ? footer : undefined} onClose={onClose} className="max-w-[440px]">
      <dl className="space-y-[10px] rounded-[8px] bg-[#f5f5f5] px-[14px] py-[14px] text-[13px] text-[#6b6b6b]">
        {(invoice
          ? [
              ["Remaining amount", `${money(invoice.due)} ${invoice.currency}`],
              ["Paid from your wallet", `${money(invoice.wallet)} ${invoice.currency}`],
              ["You pay now", `${money(invoice.extra)} ${invoice.currency}`],
            ]
          : [
              // what is free to use: the balance minus what the user's other bids hold
              ["Current Balance", wallet ? money(bidAmount && wallet.bid ? wallet.bid.available : wallet.available) : DASH],
              ["Required Balance for this bid", wallet?.bid ? money(wallet.bid.required) : DASH],
              ["Minimum Deposit required", wallet?.bid ? money(wallet.bid.shortfall) : DASH],
            ]
        ).map(([label, value]) => (
          <div key={label} className="flex items-center gap-[12px]">
            <dt className="shrink-0">{label}</dt>
            <span className="h-px flex-1 bg-[#d8d8d8]" />
            <dd className="shrink-0 text-[15px] font-bold text-[#3d53a0]">{value}</dd>
          </div>
        ))}
      </dl>

      {!invoice && wallet && wallet.on_hold > 0 && (
        <p className="mt-[8px] text-[12px] leading-[18px] text-[#6b6b6b]">
          Your wallet balance is {money(wallet.balance)}; {money(wallet.on_hold)} of it is held for your other bids until they are settled.
        </p>
      )}

      <div className="mt-[18px] flex gap-[6px] rounded-[8px] border border-[#dcdcdc] p-[4px]">
        {tabBtn("online", "Online payment (soon)", true)}
        {tabBtn("manual", "Manual Deposit")}
      </div>

      {tab === "online" ? (
        <div className="mt-[16px] rounded-[8px] bg-[#eff5ff] px-[16px] py-[14px]">
          <h3 className="text-[14px] font-semibold text-[#212123]">{online.title}</h3>
          <p className="mt-[10px] text-[12px] leading-[20px] text-[#212123]">Online payment is not available yet.</p>
        </div>
      ) : (
        <>
          <div className="mt-[16px] rounded-[8px] bg-[#f3f8f6] px-[16px] py-[14px]">
            <h3 className="text-[14px] font-semibold text-[#212123]">{manual.title}</h3>
            <p className="mt-[10px] text-[12px] leading-[20px] text-[#212123]">{manual.lines.join(" ")}</p>
          </div>
          <div className="mt-[18px]"><Points items={manual.points} /></div>

          <div className="mt-[22px] rounded-[8px] bg-[#f6f6f6] p-[12px]">
            <h3 className="text-[13px] font-semibold text-[#212123]">Our Payment Details</h3>
            <p className="mt-[2px] text-[11px] text-[#6b6b6b]">Tap the account you paid into.</p>
            <div className="mt-[10px] grid grid-cols-2 gap-[12px]" role="radiogroup">
              {accounts.map((a) => {
                const logo = modeLogo(a.name)
                const on = mode === a.name
                return (
                  <div
                    key={a.name}
                    role="radio"
                    aria-checked={on}
                    tabIndex={0}
                    onClick={() => setMode(a.name)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode(a.name) } }}
                    className={`flex min-w-0 cursor-pointer flex-col items-center rounded-[6px] border bg-white px-[8px] pb-[14px] pt-[14px] text-center outline-none ${on ? "border-[#34c759] ring-2 ring-[#34c759]/30" : "border-[#e6e6e6] hover:border-[#bdbdbd]"}`}
                  >
                    {logo ? (
                      <img src={logo} alt={a.name} className="block h-[64px] w-auto" />
                    ) : (
                      <p className="flex h-[64px] items-center text-[15px] font-semibold text-[#212123]">{a.name}</p>
                    )}
                    {a.title && <p className="mt-[10px] break-words text-[12px] font-medium text-[#212123]">{a.title}</p>}
                    <p className="mt-[8px] text-[11px] text-[#6b6b6b]">Account number</p>
                    <p className="mt-[3px] break-all text-[13px] font-medium text-[#212123]">{a.account || DASH}</p>
                    {a.iban && (
                      <>
                        <p className="mt-[8px] text-[11px] text-[#6b6b6b]">IBAN</p>
                        <p className="mt-[3px] break-all text-[12px] font-medium text-[#212123]">{a.iban}</p>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
            {!isLoading && !accounts.length && <p className="mt-[8px] text-[12px] text-[#6b6b6b]">No deposit accounts are available right now.</p>}
          </div>

          <div className="mt-[12px] rounded-[8px] border border-[#cfe3f7] bg-[#f1f7fe] px-[16px] py-[14px]">
            <h3 className="text-[13px] font-semibold text-[#212123]">How it works?</h3>
            <ol className="mt-[8px] list-decimal pl-[18px] text-[11px] leading-[20px] text-[#212123]">
              <li>Transfer the amount from your account to the account above.</li>
              <li>Attach a screenshot of the payment.</li>
              <li>Click on “I have made the payment” below.</li>
            </ol>
          </div>

          <div className="mt-[20px] space-y-[14px]">
            <Field label={invoice ? "Amount to transfer (fixed)" : bidAmount ? "Amount you transferred (at least the minimum above)" : "Amount you transferred"} prefix={entryCur || DASH} value={invoice ? money(invoice.extra) : amount} onChange={setAmount} numeric={!invoice} readOnly={!!invoice} />
            <p className="-mt-[6px] text-[12px] text-[#6b6b6b]">
              {rateText(payOptions)}
              {yenOf(payOptions, Number(amount)) > 0 && <> · about {yenOf(payOptions, Number(amount)).toLocaleString("en-US")} JPY</>}
            </p>
            <div>
              <p className="text-[14px] font-semibold text-[#212123]">Payment screenshots <span className="text-[12px] font-normal text-[#6b6b6b]">(up to 5)</span></p>
              <ReceiptPicker files={receipts} onChange={setReceipts} />
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}

// ── Deposit submitted ────────────────────────────────────────────────────
// Shown after a manual deposit was saved (a toast is too easy to miss). `entry` is the name of the draft Payment Entry.
export type SentDeposit = { entry: string; amount: number; mode: string; currency?: string; invoice?: string; fromWallet?: number }

export function DepositSubmittedDialog({ sent, forBid = false, onClose }: { sent: SentDeposit; forBid?: boolean; onClose: () => void }) {
  const rows: [string, string][] = [
    ["Payment Entry", sent.entry || DASH],
    ...(sent.invoice ? ([["Invoice", sent.invoice]] as [string, string][]) : []),
    ["Amount", `${sent.amount.toLocaleString("en-US")}${sent.currency ? ` ${sent.currency}` : ""}`],
    ["Paid into", sent.mode || DASH],
  ]
  return (
    <Modal label="Deposit submitted" onClose={onClose} className="max-w-[440px] overflow-hidden rounded-[18px]">
      <div className="flex flex-col items-center bg-[#eaf8ef] px-[24px] pb-[20px] pt-[26px]">
        <span className="flex size-[60px] items-center justify-center rounded-full bg-[#34c759]">
          <CircleCheck className="size-[34px] text-white" strokeWidth={1.8} aria-hidden />
        </span>
        <h2 className="mt-[14px] text-[22px] font-semibold leading-[28px] text-[#212123]">Deposit submitted</h2>
        <p className="mt-[4px] text-[14px] text-[#4a4a4a]">Thank you! We have received your payment details.</p>
      </div>

      <div className="px-[24px] pb-[24px] pt-[20px]">
        <p className="text-[14px] leading-[22px] text-[#212123]">
          Our team will verify your payment proof and the amount against our account statement.{" "}
          {sent.invoice
            ? `As soon as it is confirmed, it will be counted against invoice ${sent.invoice}.${sent.fromWallet ? ` The ${sent.fromWallet.toLocaleString("en-US")}${sent.currency ? ` ${sent.currency}` : ""} from your wallet has already been applied to it.` : ""}`
            : "As soon as it is confirmed, the amount will be added to your wallet, and we will respond as quickly as we can."}
          {forBid && " You can place your bid once your payment is confirmed."}
        </p>

        <dl className="mt-[18px] space-y-[10px] rounded-[10px] bg-[#f5f5f5] px-[16px] py-[14px] text-[14px]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-4">
              <dt className="shrink-0 text-[#6b6b6b]">{k}</dt>
              <dd className="min-w-0 break-all text-right font-semibold text-[#212123]">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-[10px] text-[12px] leading-[17px] text-[#6b6b6b]">Please keep the Payment Entry number. You can quote it if you contact us about this payment.</p>

        <button type="button" onClick={onClose} className="mt-[20px] h-[44px] w-full rounded-[10px] bg-[#3d53a0] text-[15px] font-medium text-white transition-colors hover:bg-[#33468a]">
          Done
        </button>
      </div>
    </Modal>
  )
}

// ── Bid placed ───────────────────────────────────────────────────────────
// ── Confirm a deposit ────────────────────────────────────────────────────
// Asked before a manual deposit is sent, so a wrong account or amount is caught first.
export type DepositConfirm = { mode: string; amount: number; currency: string; inWallet: number | null; walletCurrency: string; files: number }

export function ConfirmDepositDialog({ confirm, busy = false, onClose, onConfirm }: { confirm: DepositConfirm; busy?: boolean; onClose: () => void; onConfirm: () => void }) {
  const rows: [string, string][] = [
    ["Paid into", confirm.mode],
    ["Amount you transferred", `${confirm.amount.toLocaleString("en-US")} ${confirm.currency}`],
    ...(confirm.inWallet !== null && confirm.walletCurrency && confirm.walletCurrency !== confirm.currency
      ? ([["About, in your wallet currency", `${Math.round(confirm.inWallet).toLocaleString("en-US")} ${confirm.walletCurrency}`]] as [string, string][])
      : []),
    ["Screenshots attached", String(confirm.files)],
  ]
  return (
    <Modal label="Confirm your payment" title="Confirm your payment" onClose={busy ? () => {} : onClose} className="max-w-[420px]"
      footer={
        <div className="flex gap-[10px]">
          <button type="button" disabled={busy} onClick={onClose} className="h-[44px] flex-1 rounded-[10px] border border-[#dcdcdc] text-[15px] font-medium text-[#212123] hover:bg-[#f4f4f4] disabled:opacity-60">
            Go back
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className="h-[44px] flex-1 rounded-[10px] bg-[#34c759] text-[15px] font-medium text-white hover:bg-[#2db04f] disabled:opacity-60">
            {busy ? "Submitting…" : "Yes, submit"}
          </button>
        </div>
      }
    >
      <p className="text-[14px] leading-[22px] text-[#212123]">Please check that the account and the amount are exactly what you transferred.</p>
      <dl className="mt-[14px] space-y-[10px] rounded-[8px] bg-[#f5f5f5] px-[14px] py-[14px] text-[13px] text-[#6b6b6b]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center gap-[12px]">
            <dt className="shrink-0">{k}</dt>
            <span className="h-px flex-1 bg-[#d8d8d8]" />
            <dd className="min-w-0 break-all text-right text-[15px] font-bold text-[#3d53a0]">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-[10px] text-[12px] leading-[18px] text-[#6b6b6b]">Our team will verify it against our account statement. A wrong amount or account delays your deposit.</p>
    </Modal>
  )
}

// ── Confirm a bid ────────────────────────────────────────────────────────
// Always asked before a bid is placed, even when the wallet already covers it. `hold` is what the bid will hold in the
// wallet (0 when another bid is higher, because only the highest bid holds money).
export type BidConfirm = { amount: number; hold: number; free: number; currency: string }

export function ConfirmBidDialog({ confirm, busy = false, onClose, onConfirm }: { confirm: BidConfirm; busy?: boolean; onClose: () => void; onConfirm: () => void }) {
  const money = (n: number) => `${n.toLocaleString("en-US")} ${confirm.currency}`
  const rows: [string, string][] = [
    ["Your bid", `${confirm.amount.toLocaleString("en-US")} ¥`],
    ["Held from your wallet (20%)", money(confirm.hold)],
    ["Wallet balance now", money(confirm.free)],
    ["Wallet balance after", money(Math.max(confirm.free - confirm.hold, 0))],
  ]
  return (
    <Modal label="Confirm your bid" title="Confirm your bid" onClose={busy ? () => {} : onClose} className="max-w-[420px]"
      footer={
        <div className="flex gap-[10px]">
          <button type="button" disabled={busy} onClick={onClose} className="h-[44px] flex-1 rounded-[10px] border border-[#dcdcdc] text-[15px] font-medium text-[#212123] hover:bg-[#f4f4f4] disabled:opacity-60">
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className="h-[44px] flex-1 rounded-[10px] bg-[#34c759] text-[15px] font-medium text-white hover:bg-[#2db04f] disabled:opacity-60">
            {busy ? "Placing…" : "Confirm bid"}
          </button>
        </div>
      }
    >
      <p className="text-[14px] leading-[22px] text-[#212123]">Please check your bid before it is placed.</p>
      <dl className="mt-[14px] space-y-[10px] rounded-[8px] bg-[#f5f5f5] px-[14px] py-[14px] text-[13px] text-[#6b6b6b]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center gap-[12px]">
            <dt className="shrink-0">{k}</dt>
            <span className="h-px flex-1 bg-[#d8d8d8]" />
            <dd className="shrink-0 text-[15px] font-bold text-[#3d53a0]">{v}</dd>
          </div>
        ))}
      </dl>
      {confirm.hold > 0 && <p className="mt-[10px] text-[12px] leading-[18px] text-[#6b6b6b]">This amount stays held while your bid is the highest and is released if you are outbid or lose.</p>}
    </Modal>
  )
}

export function BidPlacedDialog({ amount, onClose, onMyBids }: { amount: number; onClose: () => void; onMyBids: () => void }) {
  return (
    <Modal label="Bid placed" onClose={onClose} className="max-w-[420px] overflow-hidden rounded-[18px]">
      <div className="relative flex h-[150px] flex-col items-center justify-center bg-[#263468]">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-[16px] top-[14px] text-white hover:opacity-70">
          <X className="size-[20px]" strokeWidth={2.2} />
        </button>
        <span className="flex size-[62px] items-center justify-center rounded-full bg-white">
          <svg viewBox="0 0 32 32" className="size-[30px]" fill="none" stroke="#a9a7e8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 17l7 7L26 8" />
          </svg>
        </span>
        <p className="mt-[12px] bg-gradient-to-r from-[#c48bff] to-[#68c4ff] bg-clip-text text-[26px] font-bold leading-[32px] text-transparent">Congratulations!</p>
      </div>

      <div className="px-[34px] pb-[28px] pt-[26px] text-center">
        <p className="text-[15px] leading-[22px] text-[#212123]">
          You have successfully placed
          <br />
          your bid
        </p>
        <p className="mt-[8px] text-[12px] text-[#212123]">COS team will contact you soon</p>

        <div className="mt-[22px] rounded-[8px] bg-[#f4f6f5] px-[16px] py-[14px]">
          <p className="text-[12px] font-medium text-[#212123]">Your Bid</p>
          <p className="mt-[6px] text-[24px] font-bold leading-[30px] text-[#f0652e]">{spaced(amount)} ¥</p>
        </div>

        <div className="mt-[28px] flex gap-[16px]">
          <button type="button" onClick={onClose} className="h-[38px] flex-1 rounded-[6px] bg-[#eceef0] text-[14px] font-medium text-[#212123] hover:bg-[#e0e2e4]">
            Close
          </button>
          <button type="button" onClick={onMyBids} className="h-[38px] flex-1 rounded-[6px] bg-[#5a75d7] text-[14px] font-medium text-white hover:bg-[#4a65c5]">
            My Bids
          </button>
        </div>
      </div>
    </Modal>
  )
}

// ── Edit your bid ────────────────────────────────────────────────────────
export function EditBidDialog({ current, onClose, onSave, busy = false }: { current: number; onClose: () => void; onSave: (amount: number) => void; busy?: boolean }) {
  const [amount, setAmount] = useState(current)
  const round = "flex size-[36px] items-center justify-center rounded-full border"

  return (
    <Modal label="Edit your bid" onClose={onClose} className="max-w-[560px] px-[28px] pb-[28px] pt-[26px]">
      <button type="button" onClick={onClose} aria-label="Close" className="absolute right-[22px] top-[20px] text-[#212123] hover:opacity-70">
        <X className="size-[26px]" strokeWidth={2.2} />
      </button>
      <h2 className="flex items-center gap-[12px] text-[24px] font-semibold leading-[30px] text-[#212123]">
        <Pencil className="size-[20px]" strokeWidth={1.8} />
        Edit your bid
      </h2>
      <p className="mt-[22px] text-[14px] text-[#212123]">Your bid will increase by {spaced(BID_STEP)} ¥.</p>

      <p className="mt-[22px] text-[14px] font-semibold text-[#212123]">Your current bid amount</p>
      <div className="mt-[10px] flex h-[64px] items-center rounded-[10px] border border-[#dcdcdc] bg-white pl-[28px] pr-[16px]">
        <span className="mr-auto text-[28px] font-medium text-[#08f]">{spaced(amount)} ¥</span>
        <span className="mr-[18px] text-[14px] font-semibold text-[#212123]">{spaced(BID_STEP)} ¥</span>
        <button
          type="button"
          disabled={amount - BID_STEP < current}
          onClick={() => setAmount((a) => a - BID_STEP)}
          aria-label="Decrease"
          className={`${round} mr-[10px] border-[#d8d8d8] text-[#9898a2] enabled:border-[#5a5a60] enabled:text-[#212123]`}
        >
          <Minus className="size-[18px]" strokeWidth={1.6} />
        </button>
        <button type="button" onClick={() => setAmount((a) => a + BID_STEP)} aria-label="Increase" className={`${round} border-[#5a5a60] text-[#212123]`}>
          <Plus className="size-[18px]" strokeWidth={1.6} />
        </button>
      </div>

      <button
        type="button"
        disabled={busy || amount === current}
        onClick={() => onSave(amount)}
        className="mt-[24px] h-[54px] w-full rounded-[10px] bg-[#f0652e] text-[20px] font-medium text-white hover:bg-[#d9561f] disabled:opacity-60"
      >
        {busy ? "Updating…" : "Update your Bid"}
      </button>
    </Modal>
  )
}

// The "Edit your bid" popup for a row, so a bid can be raised without opening the lot page.
export function RowBidEditor({ lotId, bid, onClose }: { lotId: string; bid: AuctionBid; onClose: () => void }) {
  const update = useUpdateBid(lotId)
  return (
    // the popup sits inside the clickable row, so its clicks must not open the lot
    <div onClick={(e) => e.stopPropagation()}>
      <EditBidDialog
        current={bid.amount}
        busy={update.isPending}
        onClose={onClose}
        onSave={(amount) =>
          update.mutate(
            { name: bid.name, amount },
            {
              onSuccess: () => {
                onClose()
                toast.success("Your bid was updated", { duration: 2500 })
              },
              onError: (e) => toast.error(e.message, { duration: 2500 }),
            },
          )
        }
      />
    </div>
  )
}

// ── Cancel your bid ──────────────────────────────────────────────────────
// Every "Cancel bid" button asks this first.
export function CancelBidDialog({ onClose, onConfirm, busy = false }: { onClose: () => void; onConfirm: () => void; busy?: boolean }) {
  return (
    <Modal label="Cancel your bid" onClose={onClose} className="max-w-[560px] !overflow-visible">
      <div className="flex items-center justify-between border-b border-[#e6e6e6] px-[26px] py-[22px]">
        <h2 className="flex items-center gap-[12px] text-[24px] font-semibold leading-[30px] text-[#212123]">
          <XCircle className="size-[24px]" strokeWidth={1.8} />
          Cancel your bid
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="text-[#212123] hover:opacity-70">
          <X className="size-[26px]" strokeWidth={2.2} />
        </button>
      </div>
      <div className="px-[26px] pb-[30px] pt-[40px] text-center">
        <p className="text-[22px] leading-[28px] text-[#212123]">Are you sure you want to cancel your bid?</p>
        <p className="mt-[10px] text-[14px] text-[#767676]">This action cannot be undone.</p>
        <div className="mt-[56px] flex gap-[16px] px-[8px]">
          <button
            type="button"
            onClick={onClose}
            className="h-[50px] flex-1 rounded-[10px] border-2 border-[#9898a2] bg-white text-[18px] font-medium text-[#212123] hover:bg-[#f7f7f7]"
          >
            Keep my bid
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="h-[50px] flex-1 rounded-[10px] bg-[#f0652e] text-[18px] font-medium text-white hover:bg-[#d9561f] disabled:opacity-60"
          >
            Yes, cancel bid
          </button>
        </div>
      </div>
    </Modal>
  )
}
