import { useState } from "react"
import { CancelBidDialog } from "./BidDialogs"
import { Link, useNavigate } from "react-router-dom"
import { AlarmClock, Lock } from "lucide-react"
import FigIcon from "@/components/layout/auction-view/FigIcon"
import toast from "react-hot-toast"
import { useWallet, yenLine } from "@/api/payments"
import { useAuctionDashboard, useCancelBid, type DashboardBid } from "@/api/auctionBids"
import { useCounters, useMakes } from "@/api/japanAuction"
import { useAuthStore } from "@/store/auth"
import { useRecentlyWatchedLots } from "@/store/useRecentlyWatchedLots"
import ferryIcon from "@/assets/auction/c-ferry.svg"
import carIcon from "@/assets/auction/c-car01.svg"
import eyeIcon from "@/assets/auction/c-eye.svg"
import heartIcon from "@/assets/auction/c-heart.svg"
import checkIcon from "@/assets/auction/c-check.svg"
import walletIcon from "@/assets/auction/c-wallet.svg"
import bidPrevIcon from "@/assets/auction/bid-prev-bg.svg"
import bidNextBg from "@/assets/auction/bid-next-bg.svg"
import bidNextLine from "@/assets/auction/bid-next-line.svg"
import CarImage from "@/components/ui/CarImage"
import bidCancelIcon from "@/assets/auction/bid-cancel-x.svg"
import japaneseCar from "@/assets/auction/mode-japanese.png"
import japaneseIcon from "@/assets/auction/mode-icon-japanese.png"
import statsCar from "@/assets/auction/mode-stats.png"
import statsIcon from "@/assets/auction/mode-icon-stats.png"
import fixedMixCar from "@/assets/auction/mode-fixed-mix.png"
import fixedMixIcon from "@/assets/auction/mode-icon-fixed-mix.png"
import fixedCar from "@/assets/auction/mode-fixed.png"
import fixedIcon from "@/assets/auction/mode-icon-fixed.png"

const number = (n: number) => n.toLocaleString("en-US")
const yen = (n: number) => `${number(n)} ¥`

const IconBox = ({ children }: { children: React.ReactNode }) => (
  <span className="flex size-[47px] shrink-0 items-center justify-center rounded-[10px] bg-[#f4f4f4]">{children}</span>
)

// The small car with a badge (eye / heart / check) used on three stat cards.
function CarWithBadge({ badge, w, h }: { badge: string; w: number; h: number }) {
  return (
    <span className="relative block size-[24px]">
      <FigIcon src={carIcon} size={24} inset="12.5% 8.33%" pad="-4.17% -3.75%" flipY />
      <img src={badge} alt="" className="absolute -right-[3px] top-[2px] block" style={{ width: w, height: h }} />
    </span>
  )
}

function StatCard({
  icon,
  value,
  label,
  note,
  noteClass,
  to,
}: {
  icon: React.ReactNode
  value: number | string
  label: string
  note: string
  noteClass: string
  to?: string
}) {
  const body = (
    <>
      <IconBox>{icon}</IconBox>
      <div className="mt-auto">
        <p className="text-[36px] font-medium leading-tight text-black">{typeof value === "number" ? number(value) : value}</p>
        <p className="mt-1 text-[14px] font-medium text-black">{label}</p>
        <p className={`text-[12px] ${noteClass}`}>{note}</p>
      </div>
    </>
  )
  const cls = "flex min-h-[232px] flex-col rounded-[10px] bg-white p-4 text-left"
  return to ? (
    <Link to={to} className={`${cls} transition-shadow hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)]`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

// The wallet: what live bids hold and what is left, from the user's own wallet. The whole card opens the Wallet page.
function WalletCard() {
  const { data: w, isLoading } = useWallet()
  const money = (n?: number) => (w ? `${number(Math.round(n ?? 0))} ${w.currency}`.trim() : isLoading ? "…" : "-")
  return (
    <Link
      to="/auction/wallet"
      className="col-span-2 flex min-h-[232px] flex-col rounded-[10px] bg-white p-4 transition-shadow hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)] sm:col-span-1"
    >
      <IconBox>
        <FigIcon src={walletIcon} size={24} inset="8.33%" pad="-3.75%" />
      </IconBox>
      <div className="mt-auto">
        <p className="flex items-start gap-0.5 break-words text-[24px] font-medium leading-tight text-black">
          {money(w?.on_hold)}
          <Lock className="mt-1.5 size-2.5 shrink-0 text-[#9898a2]" aria-hidden />
        </p>
        {w && yenLine(w.on_hold_yen, w.currency) && <p className="text-[12px] text-[#6b6b6b]">{yenLine(w.on_hold_yen, w.currency)}</p>}
        <p className="mt-0.5 text-[14px] font-medium text-black">On-hold advances</p>
        <p className="mt-4 break-words text-[28px] font-medium leading-tight text-black">{money(w?.balance)}</p>
        {w && yenLine(w.balance_yen, w.currency) && <p className="text-[12px] text-[#6b6b6b]">{yenLine(w.balance_yen, w.currency)}</p>}
        <p className="mt-1 text-[14px] font-medium text-black">Wallet Balance</p>
      </div>
    </Link>
  )
}

const spaced = (n: number) => number(n).replace(/,/g, " ")
// "2026-01-17 10:00" -> "17.01.2026"
const dotted = (s: string) => (s ? s.slice(0, 10).split("-").reverse().join(".") : "-")

// The "you won" state of an Active Bids slide: a banner with the car card
// overlapping it, the sold price and the car's journey home.
function WonBid({ bid }: { bid: DashboardBid }) {
  const navigate = useNavigate()
  const route = ["Japan", "Pakistan"]
  const open = () => navigate(`/auction/winning-bids/${bid.name}`)
  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={`${bid.title} — view winning bid`}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && open()}
      className="cursor-pointer"
    >
      <div className="mt-[8px] flex h-[84px] items-start justify-center rounded-[9px] bg-[#ff8c27] pt-[12px]">
        <p className="flex h-[25px] items-center gap-[7px] text-[19px] font-bold uppercase leading-none text-white">
          You’ve
          <span className="flex h-[25px] items-center rounded-full bg-white px-[9px] text-[#ff8c27]">won</span>
          the auction!
        </p>
      </div>

      <div className="relative mx-2 -mt-[38px] rounded-[12px] border border-[#dcdcdc] bg-white px-[14px] pb-[8px] pt-[12px] sm:mx-[14px]">
        <div className="flex items-start gap-3">
          <CarImage src={bid.photo} className="h-[48px] w-[76px] shrink-0 rounded-[4px] object-cover" iconClassName="h-7 w-10" />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-bold leading-[19px] text-[#212123]">{bid.title}</p>
            <p className="mt-[2px] text-[11.5px] font-medium leading-[15px] text-[#9898a2]">Sold Price</p>
            <p className="mt-[2px] whitespace-nowrap text-[15.5px] font-medium leading-[20px] text-[#f0652e]">{spaced(bid.sold_price)} ¥</p>
          </div>
        </div>

        <div className="relative mx-6 mb-[20px] mt-[26px] h-[2px] bg-[#f0652e]">
          {route.map((stop, i) => {
            const left = route.length > 1 ? `${(i / (route.length - 1)) * 100}%` : "0%"
            const isLast = i === route.length - 1
            return (
              <span key={stop} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left }}>
                <span className="block size-[5px] rounded-full bg-[#f0652e]" />
                <span className="absolute left-1/2 top-[6px] -translate-x-1/2 whitespace-nowrap text-[10px] font-medium leading-[15px] text-[#212123]">
                  {stop}
                </span>
                {isLast && (
                  <span className="absolute bottom-[10px] left-1/2 z-10 flex h-[23px] -translate-x-[75%] items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#e6e6e6] bg-white px-2 text-[9px] font-medium text-[#212123] shadow-[0_2px_6px_rgba(0,0,0,0.12)]">
                    <AlarmClock className="size-[11px] text-[#34c759]" strokeWidth={2.4} aria-hidden />
                    Set Arrival alert
                  </span>
                )}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ActiveBidsCard({ bids, loading, failed }: { bids: DashboardBid[]; loading: boolean; failed: boolean }) {
  const [index, setIndex] = useState(0)
  const current = bids[Math.min(index, Math.max(bids.length - 1, 0))]
  const won = current?.status === "won"
  const cancel = useCancelBid(current?.lot_id ?? "")
  const [cancelling, setCancelling] = useState(false)
  const navigate = useNavigate()

  return (
    <div
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button, [role=link]")) navigate("/auction/bids") }}
      className={`cursor-pointer transition-shadow hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)] col-span-2 flex min-h-[232px] flex-col rounded-[10px] bg-white sm:col-span-3 ${won ? "px-[22px] pb-[17px] pt-[13px]" : "p-5"} xl:col-span-1`}>
      <div className="flex h-[22px] items-center justify-between">
        <p className="text-[18px] font-medium text-[#212123]">Active Bids</p>
        {bids.length > 1 && (
          <div className="flex items-center gap-[5px] text-[12px] text-[#212123]">
            <button type="button" onClick={() => setIndex((i) => (i - 1 + bids.length) % bids.length)} aria-label="Previous bid">
              <img src={bidPrevIcon} alt="" className="block" />
            </button>
            <span>{Math.min(index, bids.length - 1) + 1}/{bids.length}</span>
            <button type="button" onClick={() => setIndex((i) => (i + 1) % bids.length)} aria-label="Next bid" className="relative flex size-[19px] items-center justify-center">
              <img src={bidNextBg} alt="" className="absolute inset-0 block" />
              <img src={bidNextLine} alt="" className="relative block" />
            </button>
          </div>
        )}
      </div>

      {current && won ? (
        <WonBid bid={current} />
      ) : current ? (
        <>
          <div className="mt-4 flex items-center gap-3 rounded-[8px] bg-[#3d53a0] p-2.5">
            <span className="flex h-[80px] w-[91px] shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-white">
              <CarImage src={current.photo} className="size-full object-cover" iconClassName="h-7 w-10" />
            </span>
            <div className="min-w-0 text-white">
              <p className="text-[16px] font-medium uppercase leading-[21px]">{current.title}</p>
              <p className="mt-1 text-[14px] font-bold leading-5">Auction Date:</p>
              <p className="text-[14px] leading-5">{dotted(current.auction_date)} {current.auction_house}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 text-[15.75px] text-black">
            <p className="leading-[22.5px]">My Bid: <span className="block font-bold">{yen(current.my_bid)}</span></p>
            <p className="leading-[22.5px]">Average Price: <span className="block font-bold text-[#f0652e]">{current.average_price ? yen(current.average_price) : "-"}</span></p>
            {current.can_change && (
              <button
                type="button"
                onClick={() => setCancelling(true)}
                className="ml-auto flex h-6 items-center gap-2 rounded-[6px] bg-[#f0f0f0] px-2.5 text-[12px] text-black hover:bg-[#e6e6e6]"
              >
                Cancel bid
                <img src={bidCancelIcon} alt="" className="block" />
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="m-auto text-[14px] text-[#9898a2]">{loading ? "Loading…" : failed ? "Your bids could not be loaded." : "No active bids"}</p>
      )}
      {cancelling && current && (
        <CancelBidDialog
          busy={cancel.isPending}
          onClose={() => setCancelling(false)}
          onConfirm={() =>
            cancel.mutate(current.name, {
              onSuccess: () => {
                setCancelling(false)
                setIndex(0)
                toast.success("Your bid was cancelled", { duration: 2500 })
              },
              onError: (e) => {
                setCancelling(false)
                toast.error(e.message, { duration: 2500 })
              },
            })
          }
        />
      )}
    </div>
  )
}

// A market card: the icon and title, then the picture (the car with its round icon, one image from the design) and the caption.
function ModeCard({
  icon,
  title,
  caption,
  image,
  active,
  to,
}: {
  icon: string
  title: string
  caption: React.ReactNode
  image: string
  active: boolean
  to?: string
}) {
  const navigate = useNavigate()
  const open = () => (active && to ? navigate(to) : void toast("Coming soon", { duration: 2500 }))
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && open()}
      className="flex cursor-pointer flex-col overflow-hidden rounded-[10px] bg-white transition-shadow hover:shadow-[0_8px_24px_rgba(0,0,0,0.1)]"
    >
      <div className="flex items-center gap-4 p-5 pb-0">
        <img src={icon} alt="" className="block size-[47px] shrink-0 rounded-[10px]" />
        <p className={`text-[18px] font-medium ${active ? "text-[#5a75d7]" : "text-[#7a7a7a]"}`}>{title}</p>
      </div>
      <img src={image} alt="" className="mt-1 block w-full" />
      <p className={`mx-auto mb-6 w-[255px] max-w-[90%] text-center text-[14px] leading-5 ${active ? "text-black" : "text-[#8a8a8a]"}`}>{caption}</p>
    </div>
  )
}

export default function AuctionDashboard() {
  // The design is one row of six cards (five counters and Active Bids), whether the menu is open or not.
  const sixAcross = "xl:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,2fr)]"

  // Makes that currently have lots, and the vehicle counters, come live from the auction service.
  const { data: makeList = [] } = useMakes()
  const makes = ["Any", ...makeList.map((m) => m.name.toUpperCase())]
  const counters = useCounters()
  const marketplace = {
    japaneseAuctionVehicles: counters.data ? number(counters.data.japaneseAuctionVehicles) : "…",
    pastAuctionVehicles: counters.data ? number(counters.data.pastAuctionVehicles) : "…",
    pastAuctionsDate: counters.data?.pastAuctionsDate ?? "…",
  }

  // Everything about the user's own bids and cars comes from our own server.
  const summary = useAuctionDashboard()
  const d = summary.data
  const userName = useAuthStore((st) => st.user?.name) ?? ""
  const watched = useRecentlyWatchedLots((st) => st.byUser[userName])
  const dash = (n?: number) => (d ? n ?? 0 : "-")

  return (
    <div className="mx-auto w-full max-w-none space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ModeCard
          active
          to="/auction/lots"
          icon={japaneseIcon}
          title="Japan Auction"
          image={japaneseCar}
          caption={`Currently on sale ${marketplace.japaneseAuctionVehicles} vehicles`}
        />
        <ModeCard
          active
          to="/auction/sales-statistics"
          icon={statsIcon}
          title="Sales Statistics"
          image={statsCar}
          caption={
            <>
              Past auction prices on {marketplace.pastAuctionsDate}
              <br />
              {marketplace.pastAuctionVehicles} vehicles
            </>
          }
        />
        <ModeCard
          active={false}
          icon={fixedMixIcon}
          title="Fixed Price mix"
          image={fixedMixCar}
          caption="Coming soon"
        />
        <ModeCard
          active={false}
          icon={fixedIcon}
          title="Fixed Price"
          image={fixedCar}
          caption="Coming soon"
        />
      </div>

      <div className={`grid grid-cols-2 gap-4 sm:grid-cols-3 ${sixAcross}`}>
        <StatCard
          icon={<FigIcon src={ferryIcon} size={26} inset="8.33%" pad="-3.75%" />}
          value={dash(d?.cars_won)}
          label="Cars Won"
          note="Winning Cars"
          noteClass="text-[#34c759]"
          to="/auction/bids"
        />
        <StatCard
          icon={<CarWithBadge badge={eyeIcon} w={10.5} h={7.5} />}
          value={watched?.ids.length ?? 0}
          label="Recently Watched"
          note="View your watch list"
          noteClass="text-[#9898a2]"
          to="/auction/recently-watched"
        />
        <StatCard
          icon={<CarWithBadge badge={heartIcon} w={10.5} h={9.5} />}
          value={dash(d?.favourites)}
          label="My Favorite Cars"
          note="View favorite cars"
          noteClass="text-[#9898a2]"
          to="/auction/favorites"
        />
        <StatCard
          icon={<CarWithBadge badge={checkIcon} w={10.5} h={10.5} />}
          value={dash(d ? d.in_shipping + d.departed : undefined)}
          label="My Tracking"
          note={d ? `${d.in_shipping} on the way, ${d.departed} shipped` : "-"}
          noteClass="text-[#f0652e]"
          to="/auction/tracking"
        />
        <WalletCard />
        <ActiveBidsCard bids={d?.bids ?? []} loading={summary.isLoading} failed={summary.isError} />
      </div>

      <section className="rounded-[10px] bg-white p-6 sm:p-8">
        <h2 className="text-[18px] font-medium text-[#212123]">Auction by Make</h2>
        <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {makes.map((make) => (
            <li key={make}>
              <Link
                to={make === "Any" ? "/auction/lots" : `/auction/lots?make=${encodeURIComponent(make)}`}
                className="text-[16px] text-black hover:text-[#f0652e]"
              >
                {make}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
