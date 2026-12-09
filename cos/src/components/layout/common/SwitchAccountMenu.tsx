import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ChevronDown } from "lucide-react"
import { useAuthStore } from "@/store/auth"
import { useSwitchToBuyer } from "@/hooks/useAuth"

type Account = "auction" | "buyer" | "seller"

const OPTIONS: { account: Account; role: string; label: string; to: string }[] = [
  { account: "auction", role: "Auction User", label: "Switch to Auction", to: "/auction" },
  { account: "buyer", role: "Buyer", label: "Switch to Buyer", to: "/buyer" },
  { account: "seller", role: "Sales User", label: "Switch to Seller", to: "/seller" },
]

/**
 * The "Switch Account" drop-down in the header of the Auction, Buyer and Seller dashboards. It lists every other
 * dashboard this login can use (decided by the account's roles), and goes there when one is picked. Shows nothing when
 * there is nowhere to switch to.
 */
export default function SwitchAccountMenu({ current, className = "" }: { current: Account; className?: string }) {
  const navigate = useNavigate()
  const roles: string[] = useAuthStore((s) => s.user?.roles) ?? []
  const switchToBuyer = useSwitchToBuyer()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  // The header rows scroll sideways and would cut off a menu drawn inside them, so the menu is placed on the screen itself
  // (fixed) under the button. The page may be drawn scaled (CSS zoom), so the position is divided by that scale.
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const place = () => {
    const b = btnRef.current
    if (!b) return
    const r = b.getBoundingClientRect()
    const k = b.offsetWidth ? r.width / b.offsetWidth : 1
    setPos({ top: (r.bottom + 6) / k, right: (window.innerWidth - r.right) / k })
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    window.addEventListener("resize", place)
    window.addEventListener("scroll", place, true)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", esc)
      window.removeEventListener("resize", place)
      window.removeEventListener("scroll", place, true)
    }
  }, [open])

  // A seller can always switch to Buyer (the first time it sets the buyer side up), the others need the role
  const options = OPTIONS.filter((o) => o.account !== current && (roles.includes(o.role) || (current === "seller" && o.account === "buyer")))
  if (options.length === 0) return null

  const pick = (o: (typeof OPTIONS)[number]) => {
    setOpen(false)
    if (current === "seller" && o.account === "buyer") switchToBuyer.mutate()
    else navigate(o.to)
  }

  return (
    <div ref={ref} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        ref={btnRef}
        onClick={() => {
          place()
          setOpen((v) => !v)
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={switchToBuyer.isPending}
        className="inline-flex h-9 items-center justify-center gap-3 whitespace-nowrap rounded-xl border border-border bg-white px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60 md:h-[37px] lg:px-5 lg:text-[14px]"
      >
        {switchToBuyer.isPending ? "Switching…" : "Switch Account"}
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && pos && (
        <div role="menu" style={{ position: "fixed", top: pos.top, right: pos.right }} className="z-[9999] min-w-[170px] overflow-hidden rounded-xl border border-border bg-white py-1 shadow-lg">
          {options.map((o) => (
            <button
              key={o.account}
              type="button"
              role="menuitem"
              onClick={() => pick(o)}
              className="block w-full whitespace-nowrap px-4 py-2.5 text-left text-[14px] text-foreground transition-colors hover:bg-[#fff1ea] hover:text-[#f0652e] focus-visible:bg-[#fff1ea] focus-visible:text-[#f0652e] focus-visible:outline-none"
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
