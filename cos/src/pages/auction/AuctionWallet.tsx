import { useNavigate } from "react-router-dom"
import { History, Lock, Plus, Wallet } from "lucide-react"
import FigIcon from "@/components/layout/auction-view/FigIcon"
import walletIcon from "@/assets/auction/c-wallet.svg"
import { useWallet, yenLine, type Wallet as WalletData } from "@/api/payments"

// 4 214 000 — small amounts such as 2000 are shown without the space.
const spaced = (n: number) => (n < 10000 ? String(Math.round(n)) : Math.round(n).toLocaleString("en-US").replace(/,/g, " "))
const DASH = "-"
const dmy = (iso: string) => iso.split("-").reverse().join("-")

const Card = ({ className = "", children }: { className?: string; children: React.ReactNode }) => (
  <section className={`rounded-[10px] bg-white ${className}`}>{children}</section>
)

const IconBox = ({ children }: { children: React.ReactNode }) => (
  <span className="flex size-[56px] shrink-0 items-center justify-center rounded-[14px] sm:size-[60px] xl:size-[76px] xl:rounded-[16px] bg-[#f4f4f4]">{children}</span>
)

function Balance({ wallet }: { wallet?: WalletData }) {
  return (
    <Card className="relative grid min-h-[197px] grid-cols-1 py-6 sm:grid-cols-2 sm:py-0">
      <span className="absolute left-1/2 top-[29px] hidden h-[139px] w-px bg-[#dcdcdc] sm:block" aria-hidden />
      <div className="flex items-center gap-4 px-5 py-2 sm:pl-6 sm:pr-2 xl:gap-[32px] xl:pl-[45px]">
        <IconBox>
          <FigIcon src={walletIcon} size={32} inset="8.33%" pad="-3.75%" />
        </IconBox>
        <div className="min-w-0">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[40px] text-[#f0652e] md:text-[28px] xl:text-[34px]">{wallet ? `${spaced(wallet.available)} ${wallet.currency}` : DASH}</p>
          {wallet && yenLine(wallet.available_yen, wallet.currency) && <p className="text-[14px] leading-[18px] text-[#6b6b6b]">{yenLine(wallet.available_yen, wallet.currency)}</p>}
          <p className="mt-[4px] text-[16px] font-semibold leading-[24px] xl:text-[19px] text-[#212123]">Wallet Balance</p>
        </div>
      </div>
      <div className="flex items-center gap-4 border-t border-[#dcdcdc] px-5 py-2 sm:border-t-0 sm:pl-8 sm:pr-2 xl:gap-[32px] xl:pl-[86px]">
        <IconBox>
          <History className="size-[32px] text-[#212123]" strokeWidth={1.5} />
        </IconBox>
        <div className="min-w-0">
          <p className="flex items-start whitespace-nowrap text-[26px] font-semibold leading-[40px] text-[#f0652e] md:text-[28px] xl:text-[34px]">
            {wallet ? `${spaced(wallet.on_hold)} ${wallet.currency}` : DASH}
            <Lock className="ml-3 mt-[2px] size-[14px] xl:ml-[22px] text-[#212123]" strokeWidth={1.6} />
          </p>
          {wallet && yenLine(wallet.on_hold_yen, wallet.currency) && <p className="text-[14px] leading-[18px] text-[#6b6b6b]">{yenLine(wallet.on_hold_yen, wallet.currency)}</p>}
          <p className="mt-[4px] text-[16px] leading-[24px] xl:text-[19px] text-[#212123]">On-hold advances</p>
        </div>
      </div>
    </Card>
  )
}

function Deposit() {
  const navigate = useNavigate()
  return (
    <Card className="min-h-[197px] px-[23px] pb-6 pt-[20px]">
      <h2 className="text-[18px] font-semibold leading-[20px] text-[#212123]">Deposit</h2>
      <button type="button" onClick={() => navigate("/auction/wallet/deposit")} className="mx-auto mt-[28px] flex flex-col items-center gap-[24px]">
        <span className="relative block size-[52px]">
          <Wallet className="size-[52px] text-[#212123]" strokeWidth={1.2} />
          <Plus className="absolute bottom-[-2px] left-[3px] size-[22px] bg-white text-[#212123]" strokeWidth={1.6} />
        </span>
        <span className="text-[18px] leading-[20px] text-[#212123]">Deposit</span>
      </button>
    </Card>
  )
}

function Payments({ wallet }: { wallet?: WalletData }) {
  const payments = wallet?.payments ?? []
  return (
    <Card className="px-4 pb-[34px] pt-[32px] sm:px-[19px] sm:pr-[27px]">
      <h2 className="text-[18px] font-semibold leading-[22px] text-[#212123]">Payments</h2>

      <div className="mt-[22px] overflow-hidden rounded-[10px] border border-[#dcdcdc]">
        <div className="grid h-[59px] grid-cols-2 items-center bg-[#f4f5f5] text-[15px] sm:text-[18px] font-semibold text-[#212123]">
          <span className="pl-3 sm:pl-[19px]">Receive Date</span>
          <span className="h-full border-l border-[#dcdcdc] pl-3 leading-[59px] sm:pl-[21px]">Amount Paid</span>
        </div>
        {payments.map((p) => (
          <div key={p.name} className="grid h-[55px] grid-cols-2 items-center border-t border-[#e3e3e3] text-[14px] sm:text-[18px]">
            <span className="pl-3 font-semibold text-[#212123] sm:pl-[19px]">{dmy(p.date)}</span>
            <span className="h-full border-l border-[#dcdcdc] pr-3 text-right leading-[54px] sm:pr-[21px] text-[#6b6b6b]">
              {p.status === "Pending" && <span className="mr-2 rounded-full bg-[#fff3e0] px-2 py-[2px] align-middle text-[11px] font-medium text-[#e07b00]">Pending</span>}
              {p.amount.toLocaleString("en-US")} {p.currency || wallet?.currency}
            </span>
          </div>
        ))}
        {!payments.length && (
          <p className="border-t border-[#e3e3e3] px-4 py-6 text-center text-[14px] text-[#6b6b6b]">{wallet ? "No payments yet." : DASH}</p>
        )}
      </div>

      <div className="mt-[38px] text-right text-[15px] sm:pr-[9px] sm:text-[17px] leading-[22px] text-[#212123]">
        <p>
          Total deposits:{" "}
          <span className="whitespace-nowrap text-[20px] font-semibold text-[#f0652e] sm:text-[22px]">{wallet ? `${wallet.total_deposits.toLocaleString("en-US")} ${wallet.currency}` : DASH}</span>
        </p>
        {wallet && yenLine(wallet.total_deposits_yen, wallet.currency) && <p className="text-[13px] text-[#6b6b6b]">{yenLine(wallet.total_deposits_yen, wallet.currency)}</p>}
      </div>
    </Card>
  )
}

export default function AuctionWallet() {
  const { data: wallet } = useWallet()
  return (
    <div className="mx-auto w-full max-w-none space-y-[26px]">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">Wallet and Payments</h1>

      <div className="grid items-start gap-[24px] lg:grid-cols-[679fr_310fr]">
        <div className="min-w-0 space-y-[25px]">
          <Balance wallet={wallet} />
          <Payments wallet={wallet} />
        </div>
        <div className="min-w-0 space-y-[24px]">
          <Deposit />
        </div>
      </div>
    </div>
  )
}
