import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ChevronDown, Globe, LogOut, Search, User, X } from "lucide-react"
import { useSearchCars, type FoundCar, type LotStatus } from "@/api/auctioneer"
import { useAuctioneerProfile } from "@/api/auctioneerProfile"
import { useAuthStore } from "@/store/auth"
import BellMenu from "@/components/notifications/BellMenu"
import { useLogoutConfirm } from "@/store/logoutConfirm"
import CarsOnShip from "../../../assets/icons/CarsOnShip.svg"

const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

const STATUS_LABEL: Record<LotStatus, string> = { awaiting: "Awaiting", won: "Won", lost: "Lost", unsold: "Unsold", negotiation: "Negotiation" }
const STATUS_STYLE: Record<LotStatus, string> = {
  awaiting: "bg-[#ff9500]/10 text-[#ff9500]",
  won: "bg-[#34c759]/10 text-[#2fb856]",
  lost: "bg-[#f0652e]/10 text-[#e8452c]",
  unsold: "bg-[#9898a2]/20 text-[#656565]",
  negotiation: "bg-[#0088ff]/10 text-[#0088ff]",
}

// Same header look as the Auction User dashboard, but every link stays inside
// the Auctioneer's own dashboard.
export default function AuctioneerHeader() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const askLogout = useLogoutConfirm((s) => s.ask)
  const [query, setQuery] = useState("")
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [menuOpen])

  // The search box: as the person types, the cars that have bids are looked up (after a short pause).
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const t = setTimeout(() => setText(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!searchRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])
  const found = useSearchCars(text)
  const matches = found.data ?? []
  // There is no car page yet, so a result opens its auction day in All Auctions, where the car is listed.
  const openCar = (car: FoundCar) => {
    setOpen(false)
    navigate(`/auctioneer/all-auctions?date=${car.date}`)
  }

  // Picture and name come from the Auctioneer's own profile (the same data as the My Profile page).
  const profile = useAuctioneerProfile()
  const name = profile.data?.full_name || user?.username || "User"
  const photo = profile.data?.image || user?.user_image
  const avatar = photo ? (photo.startsWith("http") ? photo : `${BASE_URL}${photo}`) : ""

  return (
    <header className="z-30 flex h-[65px] shrink-0 items-center gap-x-3 border-b border-border bg-white px-3 sm:px-6 lg:gap-x-4">
      <button type="button" onClick={() => navigate("/auctioneer")} className="mr-auto shrink-0" aria-label="Cars on Ship — home">
        <img src={CarsOnShip} alt="Cars on Ship" className="h-8 w-auto sm:h-9" />
      </button>

      <div ref={searchRef} className="relative hidden lg:block">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (matches[0] && text === query.trim()) openCar(matches[0])
          }}
          className="relative flex h-9 w-[240px] items-center md:h-[37px] lg:w-[310px] lg:w-[295px]"
        >
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            onFocus={() => query.trim() && setOpen(true)}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            placeholder="VIN, Model, Auction ID"
            aria-label="Search cars"
            className="h-full w-full rounded-[10px] border border-border bg-[#f5f5f5] pl-3 pr-16 text-xs text-black outline-none transition-colors placeholder:text-gray-500 focus:border-primary/40 md:pl-4 md:pr-20 md:text-[13px]"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("")
                setOpen(false)
              }}
              className="absolute right-9 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 md:right-11"
            >
              <X className="size-4" />
            </button>
          )}
          <button type="submit" aria-label="Search" className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center p-0 md:right-2 md:h-7 md:w-7">
            <Search className="h-4 w-4 text-black" />
          </button>
        </form>

        {open && text.length >= 2 && (
          <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-[360px] overflow-hidden rounded-[10px] border border-[#e8e8e8] bg-white shadow-lg">
            {found.isLoading && <p className="px-4 py-3 text-[13px] text-[#9898a2]">Searching…</p>}
            {found.isError && <p className="px-4 py-3 text-[13px] text-[#ff2d55]">{(found.error as Error).message}</p>}
            {!found.isLoading && !found.isError && matches.length === 0 && <p className="px-4 py-3 text-[13px] text-[#9898a2]">No cars with bids found</p>}
            {matches.map((car) => (
              <button key={car.lot_id} type="button" onClick={() => openCar(car)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#f4f4f4]">
                {car.photo ? (
                  <img src={car.photo} alt="" className="h-[36px] w-[54px] shrink-0 rounded-[3px] bg-[#eceef0] object-cover" />
                ) : (
                  <span className="h-[36px] w-[54px] shrink-0 rounded-[3px] bg-[#eceef0]" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-[#212123]">{car.title || "-"}</span>
                  <span className="block truncate text-[12px] text-[#767676]">
                    {car.id} · {car.bidder || "-"} · {car.auction_date || "-"}
                  </span>
                </span>
                <span className={`shrink-0 rounded-[5px] px-2 py-[2px] text-[11px] font-semibold ${STATUS_STYLE[car.status]}`}>{STATUS_LABEL[car.status]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <BellMenu viewAllPath="/auctioneer/notifications" />

      <div ref={menuRef} className="relative">
        <button type="button" onClick={() => setMenuOpen((o) => !o)} className="flex cursor-pointer items-center gap-2 transition-opacity hover:opacity-80 lg:gap-[12px]" aria-label="Account menu">
          {avatar ? (
            <img src={avatar} alt="" className="h-9 w-9 rounded-full object-cover md:h-[37px] md:w-[37px]" />
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f97316] text-[16px] font-medium text-white md:h-[37px] md:w-[37px]">{name.trim().charAt(0).toUpperCase()}</span>
          )}
          <span className="hidden min-w-0 flex-col text-left leading-none sm:flex">
            <span className="whitespace-nowrap text-[9px] text-muted-foreground lg:text-[11px]">Welcome</span>
            <span className="max-w-[110px] truncate text-[13px] font-semibold text-foreground lg:text-[16px]">{name}</span>
          </span>
          <ChevronDown className={`h-4 w-4 text-black transition-transform ${menuOpen ? "rotate-180" : ""}`} />
        </button>
        {menuOpen && (
          <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-[200px] overflow-hidden rounded-[10px] border border-[#e8e8e8] bg-white py-1 shadow-lg">
            <button
              type="button"
              onClick={() => { setMenuOpen(false); navigate("/auctioneer/profile") }}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[14px] text-[#212123] hover:bg-[#f4f4f4]"
            >
              <User className="size-4" /> View Profile
            </button>
            <button
              type="button"
              onClick={() => { setMenuOpen(false); navigate("/") }}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[14px] text-[#212123] hover:bg-[#f4f4f4]"
            >
              <Globe className="size-4" /> Back to Website
            </button>
            <button
              type="button"
              onClick={() => { setMenuOpen(false); askLogout(logout) }}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[14px] text-[#212123] hover:bg-[#f4f4f4]"
            >
              <LogOut className="size-4" /> Logout
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
