import { useEffect, useRef, useState } from "react"
import SwitchAccountMenu from "../common/SwitchAccountMenu"
import { useNavigate } from "react-router-dom"
import { ChevronDown, Globe, LogOut, Search, User, X } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { authGet } from "@/api/auth"
import { useLotSuggestions, type AuctionLot } from "@/api/japanAuction"
import { useLotNav } from "@/store/lotNav"
import { useAuthStore } from "@/store/auth"
import BellMenu from "@/components/notifications/BellMenu"
import { useLogoutConfirm } from "@/store/logoutConfirm"
import { useUnreadCount } from "@/hooks/useUnreadCount"
import CarsOnShip from "../../../assets/icons/CarsOnShip.svg"
import Message from "../../../assets/icons/Message.svg"
import Message2 from "../../../assets/icons/Message2.svg"

const BASE_URL = import.meta.env.VITE_API_BASE_URL as string

export default function AuctionHeader() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const askLogout = useLogoutConfirm((s) => s.ask)
  const unread = useUnreadCount(user?.name ?? "")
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

  const roles = user?.roles ?? []
  // Every other dashboard this account can use.
  const switchTargets = [
    roles.includes("Sales User") && { label: "Switch to Seller", to: "/seller" },
    roles.includes("Buyer") && { label: "Switch to Buyer", to: "/buyer" },
  ].filter((t): t is { label: string; to: string } => !!t)

  // The picture uploaded on the Profile & Settings page. It shares that page's query, so a new picture shows here
  // the moment it is saved. Until there is one, the name's initials are drawn instead.
  const profile = useQuery({
    queryKey: ["saler-profile"],
    queryFn: () => authGet<{ image: string | null; full_name: string }>("/api/method/cars_on_ship.api.get_my_profile"),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const photo = profile.data?.image || user?.user_image
  const avatar = photo
    ? photo.startsWith("http") ? photo : `${BASE_URL}${photo}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.data?.full_name || user?.username || "User")}&background=f97316&color=fff`

  // The search box: as the person types, the auction service is asked (after a short pause) for the cars that match.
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
  const found = useLotSuggestions(text)
  const matches = found.data?.lots ?? []
  const typed = query.trim()

  const search = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    if (!typed) return
    setOpen(false)
    navigate(`/auction/lots?q=${encodeURIComponent(typed)}`)
  }
  const openLot = (lot: AuctionLot) => {
    setOpen(false)
    useLotNav.getState().setIds(matches.map((l) => l.lot_id))
    navigate(`/auction/lots/${lot.lot_id}`)
  }

  return (
    <header className="z-30 flex h-[65px] shrink-0 items-center gap-x-3 border-b border-border bg-white px-3 sm:px-6 lg:gap-x-4">
      <button type="button" onClick={() => navigate("/auction")} className="mr-auto shrink-0" aria-label="Cars on Ship — home">
        <img src={CarsOnShip} alt="Cars on Ship" className="h-8 w-auto sm:h-9" />
      </button>

      <div ref={searchRef} className="relative hidden lg:block">
        <form onSubmit={search} className="relative flex h-9 w-[240px] items-center md:h-[37px] lg:w-[310px]">
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            onFocus={() => typed && setOpen(true)}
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
          <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-[340px] overflow-hidden rounded-[10px] border border-[#e8e8e8] bg-white shadow-lg">
            {found.isLoading && <p className="px-4 py-3 text-[13px] text-[#9898a2]">Searching…</p>}
            {found.isError && <p className="px-4 py-3 text-[13px] text-[#ff2d55]">{(found.error as Error).message}</p>}
            {!found.isLoading && !found.isError && matches.length === 0 && <p className="px-4 py-3 text-[13px] text-[#9898a2]">No cars found</p>}
            {matches.map((lot) => (
              <button
                key={lot.lot_id}
                type="button"
                onClick={() => openLot(lot)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#f4f4f4]"
              >
                {lot.photos[0] ? (
                  <img src={lot.photos[0].medium} alt="" className="h-[36px] w-[54px] shrink-0 rounded-[3px] bg-[#eceef0] object-cover" />
                ) : (
                  <span className="h-[36px] w-[54px] shrink-0 rounded-[3px] bg-[#eceef0]" />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-[#212123]">
                    {[lot.make, lot.model, lot.year || ""].filter(Boolean).join(" ")}
                  </span>
                  <span className="block truncate text-[12px] text-[#767676]">
                    Lot {lot.lot_number}
                    {lot.auction_house ? ` · ${lot.auction_house}` : ""}
                  </span>
                </span>
              </button>
            ))}
            {matches.length > 0 && (
              <button
                type="button"
                onClick={search}
                className="w-full border-t border-[#eee] px-4 py-2.5 text-left text-[13px] font-medium text-[#f0652e] hover:bg-[#fff5f1]"
              >
                See all results for “{typed}”
              </button>
            )}
          </div>
        )}
      </div>

      <SwitchAccountMenu current="auction" className="hidden xl:block" />

      <div className="flex items-center gap-0">
        <button type="button" onClick={() => navigate("/auction/messages")} className="relative flex h-9 w-8 items-center justify-center rounded-[10px] transition-colors hover:bg-muted md:h-[37px] md:w-9" aria-label="Messages">
          <img src={unread > 0 ? Message : Message2} alt="" className="h-[23px] w-[23px] lg:h-[27px] lg:w-[27px]" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#FC7844] px-0.5 text-[9px] font-bold leading-none text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
        <BellMenu viewAllPath="/auction/notifications" />
      </div>

      <div ref={menuRef} className="relative">
        <button type="button" onClick={() => setMenuOpen((o) => !o)} className="flex cursor-pointer items-center gap-2 transition-opacity hover:opacity-80 lg:gap-[12px]" aria-label="Account menu">
          <img src={avatar} alt="" className="h-9 w-9 rounded-full object-cover md:h-[37px] md:w-[37px]" />
          <span className="hidden min-w-0 flex-col text-left leading-none sm:flex">
            <span className="whitespace-nowrap text-[9px] text-muted-foreground lg:text-[11px]">Welcome</span>
            <span className="max-w-[110px] truncate text-[13px] font-semibold text-foreground lg:text-[16px]">{user?.username ?? ""}</span>
          </span>
          <ChevronDown className={`h-4 w-4 text-black transition-transform ${menuOpen ? "rotate-180" : ""}`} />
        </button>
        {menuOpen && (
          <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-[200px] overflow-hidden rounded-[10px] border border-[#e8e8e8] bg-white py-1 shadow-lg">
            <button
              type="button"
              onClick={() => { setMenuOpen(false); navigate("/auction/profile-settings") }}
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
            {switchTargets.map((target) => (
              <button
                key={target.to}
                type="button"
                onClick={() => { setMenuOpen(false); navigate(target.to) }}
                className="flex w-full items-center px-4 py-2.5 text-left text-[14px] text-[#f0652e] hover:bg-[#f4f4f4] xl:hidden"
              >
                {target.label}
              </button>
            ))}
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
