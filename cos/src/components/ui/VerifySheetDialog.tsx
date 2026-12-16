import { useState } from "react"
import { X, Upload, Loader2 } from "lucide-react"
import toast from "react-hot-toast"
import { useVerificationQuote } from "@/api/auctionVerification"
import { usePaymentOptions, modeLogo } from "@/api/payments"

const MAX_PROOF_FILES = 5
const MAX_PROOF_SIZE = 5 * 1024 * 1024

export interface VerificationPayment {
  mode?: string // the account paid into (only when the wallet was short)
  files: File[] // the proof of that transfer
}

const money = (n: number, currency: string) => `${currency} ${Math.round(n).toLocaleString()}`

// Shown when a seller saves an ad with "Verified Auction Sheet" ticked (and the car did not come from the auction
// service). The fee is held in their wallet; if the free balance is short, they pick the account they transferred the
// difference to and attach the proof.
export default function VerifySheetDialog({
  open,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean
  busy: boolean
  onCancel: () => void
  onConfirm: (payment: VerificationPayment) => void
}) {
  const quoteQuery = useVerificationQuote(open)
  const optionsQuery = usePaymentOptions()
  const [mode, setMode] = useState("")
  const [files, setFiles] = useState<File[]>([])

  if (!open) return null

  const quote = quoteQuery.data
  const modes = optionsQuery.data?.modes ?? []
  const needsTransfer = !!quote && quote.shortfall > 0
  const ready = !!quote && (!needsTransfer || (!!mode && files.length > 0))

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const next = [...files]
    for (const f of Array.from(list)) {
      if (!/^image\//.test(f.type)) {
        toast.error(`"${f.name}" is not an image. Please attach a screenshot or photo.`, { duration: 2500 })
        continue
      }
      if (f.size > MAX_PROOF_SIZE) {
        toast.error(`"${f.name}" is too large (max 5MB).`, { duration: 2500 })
        continue
      }
      if (next.length >= MAX_PROOF_FILES) {
        toast.error(`You can attach up to ${MAX_PROOF_FILES} images.`, { duration: 2500 })
        break
      }
      next.push(f)
    }
    setFiles(next)
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={busy ? undefined : onCancel}>
      <div
        className="relative max-h-[90vh] w-full max-w-[460px] overflow-y-auto rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
          aria-label="Close dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="space-y-4 px-6 pb-6 pt-8">
          <div className="text-center">
            <h3 className="text-base font-semibold text-gray-900">Verify your auction sheet</h3>
            <p className="mt-1.5 text-sm text-gray-500">
              Our team checks your auction report and marks the ad <span className="font-medium text-[#1E7B34]">Verified</span> for buyers.
            </p>
          </div>

          {quoteQuery.isLoading || !quote ? (
            <div className="flex justify-center py-6">
              {quoteQuery.isError ? (
                <p className="text-sm text-red-600">We could not load the fee. Please close this and try again.</p>
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-[#FC7844]" />
              )}
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-[#F4F4F4] p-4 text-sm text-[#212123]">
                <div className="flex justify-between">
                  <span>Verification fee</span>
                  <span className="font-semibold">{money(quote.fee, quote.currency)}</span>
                </div>
                <div className="mt-1.5 flex justify-between">
                  <span>Free in your wallet</span>
                  <span className="font-semibold">{money(Math.max(quote.available, 0), quote.currency)}</span>
                </div>
                {needsTransfer && (
                  <div className="mt-1.5 flex justify-between text-[#B3261E]">
                    <span>Still to transfer</span>
                    <span className="font-semibold">{money(quote.shortfall, quote.currency)}</span>
                  </div>
                )}
              </div>

              {!needsTransfer ? (
                <p className="text-sm text-gray-600">
                  Your wallet covers the fee. {money(quote.fee, quote.currency)} will be held from your wallet while we verify the sheet. If
                  we cannot verify it, the amount is released back to you.
                </p>
              ) : (
                <>
                  <p className="text-sm text-gray-600">
                    Your wallet is short. Transfer <span className="font-semibold">{money(quote.shortfall, quote.currency)}</span> to one of
                    these accounts, then attach a screenshot of the payment. The fee is held from your wallet once our accounts team confirms it.
                  </p>

                  <div className="space-y-2">
                    {optionsQuery.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#FC7844]" />}
                    {modes.map((m) => {
                      const logo = modeLogo(m.name)
                      const selected = mode === m.name
                      return (
                        <label
                          key={m.name}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                            selected ? "border-[#FC7844] bg-orange-50" : "border-[#E4E4E4] hover:border-[#FC7844]"
                          }`}
                        >
                          <input type="radio" name="verify-account" checked={selected} onChange={() => setMode(m.name)} className="mt-1 accent-[#FC7844]" />
                          <span className="min-w-0 flex-1 text-sm text-[#212123]">
                            <span className="flex items-center gap-2 font-semibold">
                              {logo && <img src={logo} alt="" className="h-5 w-auto object-contain" />}
                              {m.name}
                            </span>
                            {m.title && <span className="block truncate">{m.title}</span>}
                            {m.account && <span className="block break-all">{m.account}</span>}
                            {m.iban && <span className="block break-all text-gray-500">IBAN: {m.iban}</span>}
                          </span>
                        </label>
                      )
                    })}
                    {!optionsQuery.isLoading && modes.length === 0 && (
                      <p className="text-sm text-red-600">No payment accounts are set up right now. Please try again later.</p>
                    )}
                  </div>

                  <div>
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#999DA5] px-4 py-2.5 text-sm text-[#2E2E2E] transition hover:border-[#FC7844]">
                      <span className="truncate">{files.length ? `${files.length} image${files.length > 1 ? "s" : ""} attached` : "Attach payment proof"}</span>
                      <Upload className="h-4 w-4 shrink-0 text-gray-500" />
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = "" }} />
                    </label>
                    {files.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {files.map((f, i) => (
                          <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-1.5 text-xs text-gray-700">
                            <span className="truncate">{f.name}</span>
                            <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-red-500 hover:text-red-600" aria-label="Remove image">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="h-10 flex-1 rounded-xl bg-gray-100 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!ready || busy}
              onClick={() => onConfirm({ mode: needsTransfer ? mode : undefined, files: needsTransfer ? files : [] })}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#FC7844] text-sm font-semibold text-white transition-colors hover:bg-[#E8632F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {needsTransfer ? "Submit proof & save ad" : "Pay from wallet & save ad"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
