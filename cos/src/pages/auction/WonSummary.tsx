import { ArrowLeft, ArrowRight } from "lucide-react"
import CarImage from "@/components/ui/CarImage"
import { spaced } from "@/lib/auctionFormat"

export interface RouteStop {
  city: string
  port: string
}

// "You've won the auction!": the orange banner with the car card laid over it, the sold price and the
// car's journey. Used on My Bids (with a counter to page through the won cars) and on the Winning Bid page.
export default function WonSummary({
  title,
  soldPrice,
  photo,
  route,
  counter,
  onOpen,
}: {
  title: string
  soldPrice: number
  photo?: string
  route: RouteStop[]
  counter?: { index: number; total: number; onPrev: () => void; onNext: () => void }
  onOpen?: () => void
}) {
  const last = route.length - 1
  const round = "flex size-[24px] items-center justify-center rounded-full"
  return (
    <section>
      <div className="relative flex h-[110px] items-start justify-center rounded-[14px] bg-[#ff8c27] px-3 pt-[46px] sm:h-[104px] sm:pt-[20px]">
        <p className="flex items-center gap-[8px] whitespace-nowrap text-[16px] font-bold uppercase leading-none text-white min-[360px]:text-[20px] sm:gap-[16px] sm:text-[30px] lg:text-[34px]">
          You’ve
          <span className="flex h-[1.25em] items-center rounded-full bg-white px-[0.6em] text-[#ff8c27]">won</span>
          the auction!
        </p>
        {counter && counter.total > 1 && (
          <div className="absolute right-[14px] top-[12px] flex items-center gap-[6px] text-[15px] text-white sm:right-[20px] sm:top-[16px]">
            <button type="button" onClick={counter.onPrev} aria-label="Previous won car" className={`${round} border border-white`}>
              <ArrowLeft className="size-[14px]" />
            </button>
            <span>
              {counter.index + 1}/{counter.total}
            </span>
            <button type="button" onClick={counter.onNext} aria-label="Next won car" className={`${round} bg-white text-[#212123]`}>
              <ArrowRight className="size-[14px]" />
            </button>
          </div>
        )}
      </div>

      <div
        role={onOpen ? "link" : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={onOpen ? (e) => e.key === "Enter" && onOpen() : undefined}
        className={`relative z-0 mx-3 -mt-[26px] rounded-[12px] border border-[#e3e3e3] bg-white px-5 pb-6 pt-6 sm:mx-[3%] lg:h-[232px] lg:p-0 ${onOpen ? "cursor-pointer" : ""}`}
      >
        <CarImage
          src={photo}
          className="mx-auto block h-[140px] w-[210px] rounded-[8px] object-cover lg:absolute lg:left-[36%] lg:top-[24px] lg:mx-0 lg:aspect-[6/5] lg:h-auto lg:w-[9.4%]"
          iconClassName="h-14 w-14"
        />
        <div className="mt-3 text-center lg:absolute lg:left-[47.7%] lg:top-[28px] lg:mt-0 lg:text-left">
          <p className="mx-auto max-w-[210px] text-[16px] font-bold leading-[20px] text-[#212123] lg:mx-0">{title}</p>
          <p className="mt-[12px] text-[13px] leading-[16px] text-[#9898a2]">Sold Price</p>
          <p className="mt-[2px] text-[18px] font-medium leading-[24px] text-[#f0652e]">{spaced(soldPrice)} ¥</p>
        </div>

        <div className="relative mx-[12%] mb-[60px] mt-[70px] h-[2px] bg-[#f0652e] lg:absolute lg:left-[19.5%] lg:right-[20.5%] lg:top-[170px] lg:mx-0 lg:mb-0 lg:mt-0">
          {route.map((stop, i) => (
            <div key={stop.city + i} className="absolute top-1/2" style={{ left: `${last > 0 ? (i / last) * 100 : 0}%` }}>
              <span className="absolute left-0 top-0 block size-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f0652e]" />
              <div className="absolute left-0 top-[14px] -translate-x-1/2 whitespace-nowrap text-center">
                <p className="text-[15px] font-medium leading-[20px] text-[#212123] sm:text-[16px]">{stop.city}</p>
                <p className="mt-[2px] text-[12px] leading-[16px] text-[#9898a2] sm:text-[13px]">{stop.port || "-"}</p>
              </div>
              {i === last && (
                <span className="absolute bottom-[14px] left-0 flex h-[28px] -translate-x-[85%] items-center whitespace-nowrap rounded-[8px] border border-[#e6e6e6] bg-white px-[14px] text-[12px] font-medium text-[#212123] shadow-[0_2px_6px_rgba(0,0,0,0.12)] lg:-translate-x-[42%]">
                  Set Arrival alert
                  <span className="absolute -bottom-[5px] left-[85%] size-[9px] rotate-45 border-b border-r border-[#e6e6e6] bg-white lg:left-[42%]" />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
