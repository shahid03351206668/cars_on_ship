import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"
import { dialogPanelStyle, useDesktopZoom } from "@/hooks/useDesktopZoom"
import selectChevron from "../../assets/auctioneer/select-chevron.svg"

export type ResultKind = "won" | "lost" | "unsold" | "negotiation"

export type RecordedResult = { result: ResultKind; price: number; reference: string; notes: string }

const OPTIONS: { value: ResultKind; label: string }[] = [
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "unsold", label: "Unsold" },
  { value: "negotiation", label: "Negotiation" },
]

const FIELD = "w-full rounded-[10px] border border-[#d8d8d8] bg-white px-[18px] text-[15px] outline-none transition-colors focus:border-[#3d53a0]"
const LABEL = "text-[14px] font-medium text-[#212123]"

const money = (digits: string) => (digits ? `${Number(digits).toLocaleString("en-US")} ¥` : "")

type Props = {
  title: string
  chassis: string
  /** What the dialog starts with. */
  initial: { result: ResultKind; price: number }
  onSave: (r: RecordedResult) => void
  /** True while the result is being saved. */
  saving?: boolean
  onClose: () => void
}

// The "Record Result" pop-up: what happened to the car at the actual auction.
export default function AuctioneerRecordResultDialog({ title, chassis, initial, onSave, onClose, saving = false }: Props) {
  const [result, setResult] = useState<ResultKind>(initial.result)
  const [digits, setDigits] = useState(String(initial.price))
  const [reference, setReference] = useState("")
  const [notes, setNotes] = useState("")
  const [error, setError] = useState("")
  const first = useRef<HTMLSelectElement>(null)
  const zoom = useDesktopZoom()

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  const priceLabel = result === "won" ? "Winning price" : "Sold Price"
  const shown = money(digits)

  const onPrice = (value: string) => {
    let next = value.replace(/\D/g, "")
    // Backspace on the trailing "¥" only removes that symbol, so take a digit off instead.
    if (next === digits && value.length < shown.length) next = digits.slice(0, -1)
    setDigits(next.slice(0, 12))
    setError("")
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const price = Number(digits)
    if ((result === "won" || result === "lost") && !(price > 0)) {
      setError(`Enter the ${priceLabel.toLowerCase()}.`)
      return
    }
    onSave({ result, price, reference: reference.trim(), notes: notes.trim() })
  }

  // drawn in document.body, outside the scaled dashboard, so it always covers the whole screen
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-3 sm:p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={`Record result — ${title}`}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        style={dialogPanelStyle(zoom)}
        className="relative w-full max-w-[560px] overflow-y-auto rounded-[20px] bg-white px-6 pb-7 pt-7 shadow-2xl sm:px-[34px]"
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-6 top-6 text-[#212123] transition-opacity hover:opacity-70">
          <X className="size-6" strokeWidth={2} />
        </button>

        <h2 className="pr-10 text-[26px] font-medium leading-tight text-[#212123] sm:text-[30px]">{title}</h2>
        <p className="mt-[8px] pl-[3px] text-[14px] text-[#767676]">{chassis}</p>

        <label className="mt-[30px] block">
          <span className={LABEL}>Auction Result</span>
          <span className="relative mt-[8px] block">
            <select
              ref={first}
              value={result}
              onChange={(e) => {
                setResult(e.target.value as ResultKind)
                setError("")
              }}
              className={`${FIELD} h-[54px] cursor-pointer appearance-none pr-12 text-[20px] font-medium text-[#f0652e]`}
            >
              {OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <img src={selectChevron} alt="" className="pointer-events-none absolute right-[20px] top-1/2 -translate-y-1/2" />
          </span>
        </label>

        <label className="mt-[22px] block">
          <span className={LABEL}>{priceLabel}</span>
          <input
            value={shown}
            onChange={(e) => onPrice(e.target.value)}
            inputMode="numeric"
            aria-invalid={!!error}
            className={`${FIELD} mt-[8px] h-[54px] text-[20px] font-semibold text-[#0088ff] ${error ? "border-[#ff383c]" : ""}`}
          />
          {error && <span className="mt-1 block text-[13px] text-[#ff383c]">{error}</span>}
        </label>

        <label className="mt-[22px] block">
          <span className={LABEL}>Auction reference</span>
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Reference Number" maxLength={60} className={`${FIELD} mt-[8px] h-[54px] text-[#212123]`} />
        </label>

        <label className="mt-[22px] block">
          <span className={LABEL}>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add Note" maxLength={500} rows={4} className={`${FIELD} mt-[8px] resize-none py-[14px] text-[#212123]`} />
        </label>

        <div className="mt-[26px] flex justify-end gap-[14px]">
          <button type="button" onClick={onClose} className="h-[52px] w-[150px] rounded-[10px] bg-[#eceef0] text-[16px] font-semibold text-[#656565] transition-colors hover:bg-[#e0e2e5]">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="h-[52px] w-[160px] rounded-[10px] bg-[#f0652e] text-[16px] font-semibold text-white transition-colors hover:bg-[#d9561f] disabled:opacity-60">
            {saving ? "Saving…" : "Save result"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
