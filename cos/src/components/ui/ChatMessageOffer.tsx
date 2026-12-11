import { useNavigate } from "react-router-dom"
import { useOfferMoney } from "@/lib/useMoney"
import CarImage from "@/components/ui/CarImage"
import type { ChatOffer } from "../../api/useChat"

// "1st", "2nd", "3rd", "4th"...
function ordinalLabel(n: number): string {
  const s = ["th", "st", "nd", "rd"]
  const v = n % 100
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`
}

// An offer as a full-width card inside the chat: who is bidding (Priority /
// Backup Buyer), the car, and the amount. It is posted automatically when the
// offer is made, so there is no Send button. Clicking it: the buyer who made
// the offer opens the car's page; the seller who received it opens their
// Offers page with that car's offers expanded.
//
// Same frame as ChatAdCard (fixed height, 4px orange border, 88px photo), so
// the two chat cards always match.
export default function ChatMessageOffer({ offer, isMine }: { offer: ChatOffer; isMine: boolean }) {
  const offerMoney = useOfferMoney()
  const navigate = useNavigate()
  const rank = offer.rank ?? null
  const isPriority = rank === 1

  const open = () =>
    navigate(isMine ? `/buyer/car/${offer.ad.name}` : `/seller/offers?ad=${encodeURIComponent(offer.ad.name)}`)

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && open()}
      className="box-border flex h-[112px] w-full cursor-pointer items-center gap-3 rounded-[14px] border-4 border-[#F0652E] bg-white p-2 text-left transition-shadow hover:shadow-md sm:gap-4"
    >
      <div className="flex h-[88px] shrink-0 flex-col justify-center rounded-[10px] border border-[#E4E4E7] px-3 sm:min-w-[150px]">
        {rank !== null && (
          <>
            <div className="flex items-center gap-2">
              <span className={`h-4 w-4 shrink-0 rounded-full ${isPriority ? "bg-[#22C55E]" : "bg-[#FACC15]"}`} />
              <span className="text-[13px] font-medium leading-tight text-[#212123] sm:text-[15px]">
                {isPriority ? "Priority Buyer" : "Backup Buyer"}
              </span>
            </div>
            <p className="ml-6 text-[12px] leading-tight text-[#6B6B73] sm:text-[14px]">({ordinalLabel(rank)} Offer)</p>
          </>
        )}
        <p className="mt-1 text-[12px] font-medium leading-tight text-[#212123] sm:text-[14px]">
          Status: <span className="text-[#22C55E]">{offer.status}</span>
        </p>
      </div>

      <div className="flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-[#E8E8E8]">
        <CarImage
          src={offer.ad.image}
          alt={`${offer.ad.make} ${offer.ad.model}`}
          className="h-full w-full object-contain"
          iconClassName="h-9 w-9"
        />
      </div>

      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-[15px] font-medium uppercase leading-[1.15] text-[#212123] sm:text-[20px]">
          {offer.ad.make} {offer.ad.model}
        </p>
        <p className="mt-1.5 text-[16px] font-medium text-[#F0652E] sm:text-[22px]">
          {offerMoney(offer)}
        </p>
      </div>
    </div>
  )
}
