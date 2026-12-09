import { ClipboardCheck, FileText, Receipt, ScrollText } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"
import { authGet } from "@/api/auth"
import { textOr } from "@/lib/auctionFormat"

// The welcome banner at the top of every account page (Account Summary, General Purchase, Payments & Invoice and
// Profile & Settings). It is the same everywhere: the tabs always show all the options and the current one is orange.

export type AccountTab = "summary" | "purchase" | "payments" | "profile"

interface Props {
  active: AccountTab
  /** Profile & Settings swaps its own sections in place; every other page leaves this out and the tabs open the page. */
  onSelect?: (tab: "summary" | "purchase" | "profile") => void
}

const PAGE = "/auction/profile-settings"
const PROFILE_KEY = ["saler-profile"] // the same query Profile & Settings uses, so it is only asked once

export default function AccountHeader({ active, onSelect }: Props) {
  const navigate = useNavigate()
  const profile = useQuery({
    queryKey: PROFILE_KEY,
    queryFn: () => authGet<{ full_name: string; email: string }>("/api/method/cars_on_ship.api.get_my_profile"),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const p = profile.data
  const lastWord = (p?.full_name ?? "").trim().split(/\s+/).pop() || ""
  const lastName = lastWord.charAt(0).toUpperCase() + lastWord.slice(1)

  const go = (tab: "summary" | "purchase" | "profile") => (onSelect ? onSelect(tab) : navigate(`${PAGE}?view=${tab}`))
  const tab = (on: boolean) => `flex items-center gap-2 hover:opacity-80 ${on ? "text-[#ff7a3d]" : ""}`

  return (
    <section className="relative overflow-hidden rounded-[14px] bg-[#34437f] px-4 pb-[20px] pt-[20px] text-white sm:px-[24px] lg:min-h-[190px]">
      <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1000 244" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="hero-fade" x1="0" x2="1">
            <stop offset="0" stopColor="#2e3b78" />
            <stop offset="1" stopColor="#52609c" />
          </linearGradient>
        </defs>
        <rect width="1000" height="244" fill="url(#hero-fade)" />
        <path d="M0 244C180 205 360 175 520 150C650 128 760 95 840 40L1000 0V244Z" fill="#fff" opacity=".06" />
        <path d="M0 244C180 215 380 195 560 170C690 150 790 118 880 60" fill="none" stroke="#fff" strokeWidth="2.5" opacity=".18" />
        <path d="M120 244C300 225 500 205 650 175C760 152 860 110 930 50" fill="none" stroke="#fff" strokeWidth="2" opacity=".12" />
      </svg>
      <div className="relative">
        <h2 className="text-[20px] font-medium leading-[26px]">Dear {lastName || "member"} welcome</h2>
        <p className="mt-[8px] max-w-[520px] text-[13px] sm:text-[14px] leading-[21px] text-white/90">
          Keep your account details, shipping information and security settings up to date in one place.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:mt-[26px]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-[14px] sm:gap-x-[24px] sm:text-[14px]">
            <button type="button" onClick={() => go("summary")} className={`${tab(active === "summary" || active === "profile")} whitespace-nowrap`}>
              <FileText className="size-[20px]" strokeWidth={1.5} /> Account summery
            </button>
            <span className="flex items-center gap-2 whitespace-nowrap"><ClipboardCheck className="size-[20px]" strokeWidth={1.5} /> Account Report</span>
            <button type="button" onClick={() => go("purchase")} className={`${tab(active === "purchase")} whitespace-nowrap`}>
              <ScrollText className="size-[20px]" strokeWidth={1.5} /> {active === "purchase" ? "General Purchase (Cars)" : "General Purchase"}
            </button>
            <button type="button" onClick={() => navigate("/auction/payments")} className={`${tab(active === "payments")} whitespace-nowrap`}>
              <Receipt className="size-[20px]" strokeWidth={1.5} /> Payments &amp; Invoice
            </button>
          </div>
          <div className="flex min-w-0 items-center gap-x-5 sm:ml-auto sm:gap-x-[20px] max-sm:w-full max-sm:flex-wrap">
            <span className="min-w-0 break-all text-[13px] sm:text-[14px]">{textOr(p?.email)}</span>
            <button
              type="button"
              onClick={() => go("profile")}
              className="h-[38px] shrink-0 rounded-[8px] bg-[#f0652e] px-4 text-[14px] sm:px-[20px] sm:text-[14px] font-medium text-white hover:bg-[#d9561f]"
            >
              Account Information
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
