import { useState } from "react"
import { CircleCheck } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { payInvoiceFromWallet, useInvoicePayInfo } from "@/api/invoices"
import { DASH } from "@/lib/auctionFormat"
import { DepositDialog, Modal } from "./BidDialogs"

const money = (n: number) => n.toLocaleString("en-US")

// "Pay" on an invoice. The server works out what the invoice still needs and how much of it the wallet can cover:
//  - the wallet does not cover it all: the deposit dialog opens with the amount still to pay (fixed). The wallet part is
//    applied to the invoice and the deposit becomes a Draft Payment Entry against it, which our team confirms;
//  - the wallet covers it all: the person only confirms, and nothing is deposited.
export default function PayInvoice({ invoice, onClose }: { invoice: string; onClose: () => void }) {
  const qc = useQueryClient()
  const { data: info, isLoading, error } = useInvoicePayInfo(invoice)
  const [busy, setBusy] = useState(false)
  const [paid, setPaid] = useState<{ amount: number; currency: string } | null>(null)
  const [failed, setFailed] = useState(false)

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["payments-invoices"] })
    qc.invalidateQueries({ queryKey: ["general-purchase"] })
    qc.invalidateQueries({ queryKey: ["wallet"] })
  }

  // while paying, and on the finished dialog, a refetch of the invoice info must never replace what the person sees
  const settled = busy || !!paid
  if (!settled && (isLoading || error || !info)) {
    return (
      <Modal label="Pay invoice" title={`Pay invoice ${invoice}`} onClose={onClose} className="max-w-[420px]">
        <p className="py-6 text-center text-[14px] text-[#212123]">{error ? (error as Error).message || "This invoice could not be opened right now." : "Checking your wallet…"}</p>
        {error && (
          <button type="button" onClick={onClose} className="h-[44px] w-full rounded-[10px] bg-[#3d53a0] text-[15px] font-medium text-white">
            Close
          </button>
        )}
      </Modal>
    )
  }

  if (!settled && info && info.extra > 0) {
    return <DepositDialog invoice={info} onClose={onClose} onDone={() => { refresh(); onClose() }} />
  }

  // The whole payment happens inside this dialog: confirm → processing (cannot be closed) → success or a clear failure.
  // Nothing is shown as a toast, and the page behind is only refreshed when the person closes the finished dialog.
  const pay = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const r = await payInvoiceFromWallet(invoice)
      setPaid({ amount: r.paid, currency: r.currency })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const closeDone = () => {
    refresh()
    onClose()
  }

  if (busy) {
    return (
      <Modal label="Processing payment" onClose={() => {}} className="max-w-[420px] overflow-hidden rounded-[18px]">
        <div className="flex flex-col items-center px-[24px] pb-[32px] pt-[36px] text-center" role="status" aria-live="polite">
          <span className="size-[56px] animate-spin rounded-full border-[5px] border-[#e3e6f2] border-t-[#3d53a0]" aria-hidden />
          <h2 className="mt-[18px] text-[20px] font-semibold text-[#212123]">Processing your payment...</h2>
          <p className="mt-[8px] text-[14px] leading-[22px] text-[#6b6b6b]">Please keep this window open. This only takes a moment.</p>
        </div>
      </Modal>
    )
  }

  if (paid) {
    return (
      <Modal label="Payment completed" onClose={closeDone} className="max-w-[420px] overflow-hidden rounded-[18px]">
        <div className="flex flex-col items-center px-[24px] pb-[24px] pt-[28px] text-center">
          <span className="flex size-[60px] items-center justify-center rounded-full bg-[#34c759]">
            <CircleCheck className="size-[34px] text-white" strokeWidth={1.8} aria-hidden />
          </span>
          <h2 className="mt-[14px] text-[22px] font-semibold text-[#212123]">Payment Completed Successfully!</h2>
          <p className="mt-[8px] text-[14px] leading-[22px] text-[#212123]">
            {money(paid.amount)} {paid.currency} was paid towards invoice {invoice}.
          </p>
          <button type="button" onClick={closeDone} className="mt-[20px] h-[44px] w-full rounded-[10px] bg-[#3d53a0] text-[15px] font-medium text-white">
            Done
          </button>
        </div>
      </Modal>
    )
  }

  if (!info) return null

  return (
    <Modal label="Pay from your wallet" title={`Pay invoice ${invoice}`} onClose={onClose} className="max-w-[420px]"
      footer={
        <button type="button" onClick={pay} className="flex h-[44px] w-full items-center justify-center rounded-[10px] bg-[#34c759] text-[15px] font-medium text-white">
          {failed ? "Try again" : `Pay ${money(info.wallet)} ${info.currency} from my wallet`}
        </button>
      }
    >
      {failed && (
        <p role="alert" className="mb-[14px] rounded-[8px] bg-[#fdecec] px-[14px] py-[10px] text-[13px] leading-[20px] text-[#b42318]">
          We could not complete your payment, so nothing was paid. Please try again. If it keeps happening, contact us.
        </p>
      )}
      <p className="text-[14px] leading-[22px] text-[#212123]">Your wallet has enough money to pay this invoice, so you do not need to deposit anything.</p>
      <dl className="mt-[16px] space-y-[10px] rounded-[8px] bg-[#f5f5f5] px-[14px] py-[14px] text-[13px] text-[#6b6b6b]">
        {[
          ["Remaining amount", `${money(info.due)} ${info.currency}`],
          ["Paid from your wallet", `${money(info.wallet)} ${info.currency}`],
          ["Wallet money you can use", info.usable ? `${money(info.usable)} ${info.currency}` : DASH],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center gap-[12px]">
            <dt className="shrink-0">{label}</dt>
            <span className="h-px flex-1 bg-[#d8d8d8]" />
            <dd className="shrink-0 text-[15px] font-bold text-[#3d53a0]">{value}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  )
}
