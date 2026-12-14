import { useState } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, CircleCheck, CreditCard } from "lucide-react"
import toast from "react-hot-toast"
import { useQueryClient } from "@tanstack/react-query"
import FigIcon from "@/components/layout/auction-view/FigIcon"
import walletIcon from "@/assets/auction/c-wallet.svg"
import deposit from "@/data/auctionDeposit.json"
import { modeLogo, rateText, sendManualDeposit, useConvert, usePaymentOptions, useWallet, yenLine, yenOf } from "@/api/payments"
import ReceiptPicker from "./ReceiptPicker"
import { ConfirmDepositDialog, DepositSubmittedDialog, type SentDeposit } from "./BidDialogs"
import PaymentCards from "./PaymentCards"

const Card = ({ className = "", children }: { className?: string; children: React.ReactNode }) => (
  <section className={`rounded-[10px] bg-white ${className}`}>{children}</section>
)

function Points({ items }: { items: string[] }) {
  return (
    <ul className="mt-[39px] space-y-[16px] pl-0 sm:pl-[24px]">
      {items.map((t) => (
        <li key={t} className="flex min-h-[24px] items-start gap-[15px] text-[15px] leading-[24px] text-[#212123]">
          <CircleCheck className="mt-[2px] size-[20px] shrink-0 text-[#34c759]" strokeWidth={1.5} />
          {t}
        </li>
      ))}
    </ul>
  )
}

function AmountField({ value, onChange, currency }: { value: string; onChange: (v: string) => void; currency?: string }) {
  return (
    <div className="mt-[8px] flex h-[46px] overflow-hidden rounded-[8px] border border-[#dcdcdc] bg-white">
      <span className="flex w-[65px] shrink-0 items-center justify-center border-r border-[#dcdcdc] bg-[#f5f5f5] text-[15px] font-medium text-[#212123]">{currency || "-"}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        inputMode="numeric"
        aria-label="Amount"
        className="min-w-0 flex-1 bg-transparent pl-[22px] text-[18px] font-medium text-[#212123] outline-none"
      />
    </div>
  )
}

function BalanceCard() {
  const { data: wallet } = useWallet()
  return (
    <Card className="relative h-[185px] min-w-0">
      <span className="absolute left-[22px] top-[27px] flex size-[64px] sm:size-[71px] items-center justify-center rounded-[14px] bg-[#f4f4f4]">
        <FigIcon src={walletIcon} size={30} inset="8.33%" pad="-3.75%" />
      </span>
      <p className="absolute left-[104px] top-[33px] whitespace-nowrap text-[24px] sm:left-[122px] sm:text-[30px] font-semibold leading-[36px] text-[#212123]">{wallet ? `${wallet.currency} ${wallet.available.toLocaleString("en-US")}` : "-"}</p>
      <p className="absolute left-[104px] top-[76px] text-[16px] sm:left-[122px] sm:text-[18px] font-semibold leading-[22px] text-[#212123]">Wallet Balance</p>
      {wallet && yenLine(wallet.available_yen, wallet.currency) && (
        <p className="absolute left-[104px] top-[100px] whitespace-nowrap text-[13px] leading-[18px] text-[#6b6b6b] sm:left-[122px]">{yenLine(wallet.available_yen, wallet.currency)}</p>
      )}
      <Link
        to="/auction/wallet"
        className="absolute left-[22px] top-[130px] flex items-center gap-[12px] text-[16px] leading-[22px] text-[#3d53a0] hover:underline"
      >
        View Transactions
        <ArrowRight className="size-[16px]" strokeWidth={1.6} />
      </Link>
    </Card>
  )
}

function OnlinePayment() {
  const [amount, setAmount] = useState("")
  const { online } = deposit
  const { data: options } = usePaymentOptions()

  return (
    <Card className="min-w-0 px-4 pb-[34px] pt-[37px] sm:px-[25px]">
      <h2 className="pl-[9px] text-[22px] font-medium leading-[28px] text-[#212123]">Deposit to your wallet</h2>

      <div className="mt-[41px] rounded-[10px] bg-[#eff5ff] px-4 sm:px-[23px] pb-[20px] pt-[20px]">
        <h3 className="text-[16px] font-medium leading-[22px] text-[#212123]">{online.title}</h3>
        <p className="mt-[20px] text-[15px] leading-[24px] text-[#212123]">
          {online.lines.map((l, i) => (
            <span key={i} className="block">{l}</span>
          ))}
        </p>
      </div>

      <Points items={online.points} />

      <p className="mt-[48px] text-[15px] font-medium leading-[22px] text-[#212123]">Select Card</p>
      <div className="mt-[13px]">
        <PaymentCards compact />
      </div>

      <p className="mt-[27px] text-[18px] font-medium leading-[24px] text-[#212123]">Amount</p>
      <AmountField value={amount} onChange={setAmount} currency={options?.currency} />

      <button
        type="button"
        disabled
        title="Online payment is not available yet"
        className="mt-[28px] flex h-[46px] w-full cursor-not-allowed items-center justify-center gap-[12px] rounded-[8px] bg-[#f0652e] text-[17px] font-medium text-white opacity-50"
      >
        <CreditCard className="size-[20px]" strokeWidth={1.5} />
        Pay Now
      </button>
      <p className="mt-[10px] text-center text-[13px] text-[#6b6b6b]">Online payment is not available yet. Please use Manual Deposit.</p>
    </Card>
  )
}

function ManualDeposit() {
  const [amount, setAmount] = useState("")
  const { manual } = deposit
  const { data: options, isLoading } = usePaymentOptions()
  const accounts = options?.modes ?? []
  const [mode, setMode] = useState("")
  const [receipts, setReceipts] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<SentDeposit | null>(null)
  const [confirming, setConfirming] = useState(false)
  const qc = useQueryClient()
  const convert = useConvert()
  // the amount is entered in the currency of the account paid into (yen for Bank JPY, pounds for Bank UK ...)
  const entryCur = accounts.find((a) => a.name === mode)?.currency || options?.currency

  // first the checks, then the final "are you sure" pop-up; the deposit is only sent from there
  const ask = () => {
    const fail = (m: string) => toast.error(m, { duration: 2500 })
    if (!mode) return fail("Choose the account you paid into.")
    if (!Number(amount)) return fail("Enter the amount you transferred.")
    if (!receipts.length) return fail("Attach a screenshot of your payment.")
    setConfirming(true)
  }

  const send = async () => {
    const value = Number(amount)
    const fail = (m: string) => toast.error(m, { duration: 2500 })
    setBusy(true)
    try {
      const res = await sendManualDeposit({ mode, amount: value, files: receipts })
      qc.invalidateQueries({ queryKey: ["wallet"] })
      setSent({ entry: res.name, amount: value, mode, currency: entryCur })
      setMode("")
      setReceipts([])
      setAmount("")
    } catch (e) {
      fail(e instanceof Error ? e.message : "Your deposit could not be submitted.")
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <Card className="min-w-0 px-4 pb-[34px] pt-[29px] sm:px-[27px]">
      <h2 className="pl-[10px] text-[22px] font-medium leading-[28px] text-[#212123]">Deposit to your wallet</h2>

      <div className="mt-[50px] rounded-[10px] bg-[#f3f8f6] px-4 sm:px-[23px] pb-[20px] pt-[20px]">
        <h3 className="text-[15px] font-medium leading-[22px] text-[#212123]">{manual.title}</h3>
        <p className="mt-[20px] text-[13px] leading-[24px] text-[#212123]">
          {manual.lines.map((l, i) => (
            <span key={i} className="block">{l}</span>
          ))}
        </p>
      </div>

      <Points items={manual.points} />

      <div className="mt-[54px] rounded-[8px] bg-[#f6f6f6] px-[16px] pb-[16px] pt-[13px]">
        <h3 className="pl-[6px] text-[15px] font-semibold leading-[22px] text-[#212123]">Our Payment Details</h3>
        <div className="mt-[12px] grid grid-cols-1 gap-[16px] min-[480px]:grid-cols-2 sm:gap-[24px]">
          {accounts.map((a) => {
            const logo = modeLogo(a.name)
            return (
              <div
                key={a.name}
                role="radio"
                aria-checked={mode === a.name}
                tabIndex={0}
                onClick={() => setMode(a.name)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode(a.name) } }}
                className={`flex min-h-[207px] min-w-0 cursor-pointer flex-col items-center rounded-[6px] border bg-white px-3 pb-[16px] pt-[24px] text-center outline-none ${mode === a.name ? "border-[#34c759] ring-2 ring-[#34c759]/30" : "border-[#e6e6e6] hover:border-[#bdbdbd]"}`}
              >
                {logo ? (
                  <img src={logo} alt={a.name} className="block h-[92px] w-auto max-w-[90%] object-contain" />
                ) : (
                  <p className="flex h-[92px] items-center text-[20px] font-semibold text-[#212123]">{a.name}</p>
                )}
                {a.title && (
                  <>
                    <p className="mt-[21px] text-[12px] leading-[16px] text-[#6b6b6b]">Account title</p>
                    <p className="mt-[3px] break-words text-[15px] font-medium leading-[20px] text-[#212123]">{a.title}</p>
                  </>
                )}
                <p className={`${a.title ? "mt-[10px]" : "mt-[21px]"} text-[12px] leading-[16px] text-[#6b6b6b]`}>Account number</p>
                <p className="mt-[3px] break-all text-[16px] font-medium leading-[22px] text-[#212123]">{a.account || "-"}</p>
                {a.iban && (
                  <>
                    <p className="mt-[10px] text-[12px] leading-[16px] text-[#6b6b6b]">IBAN</p>
                    <p className="mt-[3px] break-all text-[14px] font-medium leading-[20px] text-[#212123]">{a.iban}</p>
                  </>
                )}
              </div>
            )
          })}
          {!isLoading && accounts.length === 0 && (
            <p className="text-[14px] text-[#6b6b6b]">No deposit accounts are available right now.</p>
          )}
        </div>
      </div>

      <div className="mt-[12px] rounded-[8px] border border-[#cfe3f7] bg-[#f1f7fe] px-[22px] pb-[24px] pt-[21px]">
        <h3 className="text-[15px] font-semibold leading-[22px] text-[#212123]">How it works?</h3>
        <ol className="mt-[11px] max-w-[310px] list-decimal pl-[20px] text-[13px] leading-[24px] text-[#212123]">
          {manual.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>

      <p className="mt-[22px] text-[13px] text-[#6b6b6b]">Tap the account you paid into above.</p>

      <p className="mt-[16px] text-[18px] font-medium leading-[24px] text-[#212123]">Amount you transferred</p>
      <AmountField value={amount} onChange={setAmount} currency={entryCur} />
      <p className="mt-[6px] text-[12px] text-[#6b6b6b]">
        {rateText(options)}
        {entryCur === options?.currency
          ? yenOf(options, Number(amount)) > 0 && <> · about {yenOf(options, Number(amount)).toLocaleString("en-US")} JPY</>
          : Number(amount) > 0 && convert(Number(amount), entryCur ?? "", options?.currency ?? "") !== null && (
              <> · about {Math.round(convert(Number(amount), entryCur ?? "", options?.currency ?? "") ?? 0).toLocaleString("en-US")} {options?.currency} in your wallet</>
            )}
      </p>

      <p className="mt-[18px] text-[15px] font-medium leading-[22px] text-[#212123]">Payment screenshots <span className="text-[13px] font-normal text-[#6b6b6b]">(up to 5)</span></p>
      <ReceiptPicker files={receipts} onChange={setReceipts} />

      <button
        type="button"
        onClick={ask}
        disabled={busy}
        className="mt-[28px] flex h-[46px] w-full items-center justify-center gap-[12px] rounded-[8px] bg-[#34c759] text-[17px] font-medium text-white transition-colors hover:bg-[#2db04f] disabled:opacity-60"
      >
        <CircleCheck className="size-[20px]" strokeWidth={1.5} />
        {busy ? "Submitting…" : "I have made the payment"}
      </button>
      {confirming && (
        <ConfirmDepositDialog
          confirm={{
            mode,
            amount: Number(amount),
            currency: entryCur ?? "",
            inWallet: convert(Number(amount), entryCur ?? "", options?.currency ?? ""),
            walletCurrency: options?.currency ?? "",
            files: receipts.length,
          }}
          busy={busy}
          onClose={() => setConfirming(false)}
          onConfirm={send}
        />
      )}
      {sent && <DepositSubmittedDialog sent={sent} onClose={() => setSent(null)} />}
    </Card>
  )
}

export default function AuctionDeposit() {
  return (
    <div className="mx-auto w-full max-w-none space-y-[22px]">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Deposit</h1>

      <div className="grid gap-[16px] min-[1280px]:grid-cols-[851fr_387fr] [&>*]:min-w-0">
        <Card className="min-h-[185px] px-5 pb-5 pt-[24px] sm:pl-[26px]">
          <h2 className="text-[24px] font-medium leading-[30px] text-[#212123] sm:text-[30px] sm:leading-[36px]">Add money to Wallet</h2>
          <p className="mt-[21px] text-[14px] leading-[24px] text-[#212123]">
            <span className="block">Choose your preferred method to deposit funds into your Cars on Ship wallet.</span>
            <span className="block">Your wallet balance can be used for payments, fees and other transactions on the platform.</span>
          </p>
        </Card>
        <BalanceCard />
      </div>

      <div className="grid gap-[24px] min-[1280px]:grid-cols-2 [&>*]:min-w-0">
        <OnlinePayment />
        <ManualDeposit />
      </div>
    </div>
  )
}
