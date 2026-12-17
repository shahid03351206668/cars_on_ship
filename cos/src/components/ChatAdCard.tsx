import { useNavigate } from "react-router-dom"
import CarImage from "@/components/ui/CarImage"
import { BASE_URL } from "@/api/vehicles"
import { useAuthStore } from "@/store/auth"
import { useMoney } from "@/lib/useMoney"
import type { AdCardData } from "@/lib/adCard"

// The car a conversation is about, as a full-width card. Clicking it opens
// that ad (the seller's own view of it for the seller, the buyer's for anyone
// else).
//
// Same frame as ChatMessageOffer (fixed height, 4px border, 88px photo), but
// with a grey border: the orange one is kept for the offer cards.
export default function ChatAdCard({ data }: { data: AdCardData }) {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const me = typeof user === "string" ? user : (user as { email?: string; name?: string } | null)?.email ?? (user as { name?: string } | null)?.name

  const image = data.image ? (data.image.startsWith("http") ? data.image : `${BASE_URL}${data.image}`) : null
  const money = useMoney()
  const price = data.price != null && data.price !== "" ? money(data.price, data.currency || "PKR") : null
  const path = me && data.seller === me ? `/seller/car/${data.ad}` : `/buyer/car/${data.ad}`

  return (
    <button
      type="button"
      onClick={() => navigate(path)}
      className="box-border flex h-[112px] w-full items-center gap-3 rounded-[14px] border-4 border-[#D8D8D8] bg-white p-2 text-left transition-shadow hover:shadow-md sm:gap-4"
    >
      <div className="flex h-[88px] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-[#E8E8E8]">
        <CarImage src={image} alt={data.title ?? "Car"} className="h-full w-full object-contain" iconClassName="h-9 w-9" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words text-[15px] font-medium uppercase leading-[1.15] text-[#212123] sm:text-[20px]">
          {data.title || "Car"}
        </p>
        {data.variant && (
          <p className="mt-0.5 truncate text-[13px] text-[#9898A2] sm:text-[15px]">{data.variant}</p>
        )}
        {price && <p className="mt-1 text-[16px] font-medium text-[#F0652E] sm:text-[22px]">{price}</p>}
      </div>
    </button>
  )
}
