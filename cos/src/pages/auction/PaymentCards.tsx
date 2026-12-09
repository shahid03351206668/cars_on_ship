import { useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import wallet from "@/data/auctionWallet.json"

export function VisaLogo() {
  return (
    <svg viewBox="0 0 45 30" className="block h-[30px] w-[45px]" aria-label="Visa">
      <text x="22.5" y="19" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontStyle="italic" fontWeight="900" fontSize="17" fill="#1a1f71">VISA</text>
      <rect x="3" y="22" width="39" height="3.4" fill="#f7a823" />
    </svg>
  )
}

// The saved bank cards with their "Add New Card" button, shared by the Wallet
// and Deposit pages. `compact` is the slightly smaller Deposit-page sizing.
// Selecting and removing only change what is shown here (nothing is saved).
export default function PaymentCards({ compact = false }: { compact?: boolean }) {
  const [cards, setCards] = useState(wallet.cards)
  const [selected, setSelected] = useState(wallet.cards[0]?.id)

  return (
    <div className={compact ? "space-y-[18px]" : "space-y-[24px]"}>
      {cards.map((c) => (
        <div
          key={c.id}
          className={`relative flex items-center rounded-[8px] border border-[#dcdcdc] bg-white pl-4 pr-12 sm:pl-[22px] ${compact ? "h-[84px]" : "h-[91px]"}`}
        >
          <button
            type="button"
            onClick={() => setSelected(c.id)}
            role="radio"
            aria-checked={selected === c.id}
            aria-label={c.name}
            className="flex size-[29px] shrink-0 items-center justify-center rounded-full border border-[#cfcfcf]"
          >
            {selected === c.id && <span className="size-[15px] rounded-full bg-[#212123]" />}
          </button>
          <span className="ml-3 shrink-0 sm:ml-[28px]">
            <VisaLogo />
          </span>
          <div className="ml-3 min-w-0 sm:ml-[24px]">
            <p className={`truncate font-semibold leading-[22px] text-[#212123] ${compact ? "text-[15px]" : "text-[16px]"}`}>{c.name}</p>
            <p className={`leading-[20px] text-[#9898a2] ${compact ? "text-[15px]" : "text-[16px]"}`}>Expires {c.expires}</p>
          </div>
          <button
            type="button"
            onClick={() => setCards((prev) => prev.filter((x) => x.id !== c.id))}
            aria-label={`Remove ${c.name}`}
            className="absolute right-4 top-1/2 sm:right-[25px] -translate-y-1/2 text-[#212123]"
          >
            <Trash2 className="size-[20px]" strokeWidth={1.6} />
          </button>
        </div>
      ))}

      <button
        type="button"
        className={`flex w-full items-center justify-center gap-[12px] rounded-[6px] border border-dashed border-[#b3c6e8] bg-[#f1f6fc] font-semibold text-[#212123] ${
          compact ? "h-[60px] text-[16px]" : "h-[54px] text-[17px]"
        }`}
      >
        <Plus className="size-[20px]" strokeWidth={1.6} />
        Add New Card
      </button>
    </div>
  )
}
