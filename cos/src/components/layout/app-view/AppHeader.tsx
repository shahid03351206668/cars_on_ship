import { useState, useRef, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import AuthDialog from "@/components/ui/AuthDialog";
import CurrencySwitcher from "@/components/ui/CurrencySwitcher";
import { useAuthStore } from "@/store/auth";
import { useLogout } from "@/hooks/useAuth";
import { useLogoutConfirm } from "@/store/logoutConfirm";
import { getStoredSid, getCsrfToken } from "@/api/auth";
import LOGO from "../../../assets/logo.svg"

// ─── Nav link definitions per role ───────────────────────────

const guestLinks = [
  { label: "Home", href: "/" },
  { label: "About", href: "/aboutus" },
  { label: "How to Buy", href: "/how-to-buy" },
  { label: "Auction Sheet Verification", href: "/auction-sheet", activeBase: "/auction-sheet" },
  { label: "Cars Under Offers", href: "/cars-under-offers" },
  { label: "Update", href: "/update" },
  { label: "Terms", href: "/terms" },
  { label: "Contact Us", href: "/contact" },
];

// const buyerLinks = [
//   { label: "Home", href: "/buyer" },
//   { label: "Catalog", href: "/buyer/catalog" },
//   { label: "My Orders", href: "/buyer/orders" },
//   { label: "How to Buy", href: "/buyer/how-to-buy" },
//   { label: "Contact Us", href: "/buyer/contact" },
// ];

// const salerLinks = [
//   { label: "Dashboard", href: "/seller" },
//   { label: "Listings", href: "/seller/listings" },
//   { label: "Add Vehicle", href: "/seller/add" },
//   { label: "Inquiries", href: "/seller/inquiries" },
//   { label: "Reports", href: "/seller/reports" },
//   { label: "Wallet", href: "/seller/wallet" },
// ];

// ─── User menu (shown when logged in) ────────────────────────
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

// Same profile fetch the Buyer/Seller dashboard Header.tsx uses
// (fetchProfileSnippet / useQuery(['profile-snippet', role])) — get_my_profile
// already resolves Saler Profile vs Buyer Profile server-side, so this reads
// the real uploaded profile photo instead of the bare User.user_image field
// (which is what was broken here before: it's rarely ever set).
interface ProfileSnippet {
  full_name: string;
  image: string | null;
}

async function fetchProfileSnippet(role: "buyer" | "seller"): Promise<ProfileSnippet> {
  const sid = getStoredSid();
  const res = await fetch(
    `${BASE_URL}/api/method/cars_on_ship.api.get_my_profile?role=${role}`,
    {
      method: "GET",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
    }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.message as ProfileSnippet;
}

function useProfileSnippet(enabled: boolean, role: "buyer" | "seller") {
  return useQuery({
    queryKey: ["profile-snippet", role],
    queryFn: () => fetchProfileSnippet(role),
    enabled,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });
}

// ─── Avatar: profile photo, falling back to text initials ─────
// e.g. "Saad Khan" -> "SK". Falls back to initials both when there's no
// image at all AND when the image URL 404s/fails to load.
function initialsFromName(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U"
  );
}

function ProfileAvatar({
  imagePath,
  name,
  className,
}: {
  imagePath: string | null | undefined;
  name: string;
  className: string;
}) {
  const [imgError, setImgError] = useState(false);
  const src = imagePath ? `${BASE_URL}${imagePath}` : null;

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        className={cn("object-cover rounded-full shrink-0", className)}
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full bg-[#FC7844] flex items-center justify-center text-white font-bold shrink-0",
        className
      )}
    >
      {initialsFromName(name)}
    </div>
  );
}

function UserMenu() {
  const user = useAuthStore((s) => s.user);
  const logout = useLogout();
  const askLogout = useLogoutConfirm((s) => s.ask);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const isSeller = (user?.roles ?? []).includes("Sales User");
  const { data: profile } = useProfileSnippet(!!user, isSeller ? "seller" : "buyer");

  if (!user) return null;

  const displayName = profile?.full_name || user.username || "User";

  const items = (user.roles ?? []).includes("Auction User")
    ? [{ label: "My Dashboard", to: "/auction" }]
    : isSeller
    ? [{ label: "My Dashboard", to: "/seller" }]
    : [
        { label: "My Dashboard", to: "/buyer" },
        { label: "My Favourites", to: "/buyer/saved-cars" },
        { label: "Recently Watched", to: "/buyer/recently-viewed-cars" },
      ];

  const go = (to: string) => { navigate(to); setOpen(false); };

  return (
    <div ref={ref} className="relative w-full">
      <button onClick={() => setOpen((p) => !p)} className="flex items-center gap-2">
        <ProfileAvatar imagePath={profile?.image} name={displayName} className="w-8 h-8 text-xs" />
        <div className="flex-col hidden leading-none text-left lg:flex">
          <span className="text-[9px] text-gray-400">Welcome</span>
          <span className="text-xs font-semibold text-white truncate max-w-[90px]">{displayName}</span>
        </div>
        <ChevronDown className={`w-4 h-4 text-white transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-[1rem] overflow-hidden bg-[#212123] shadow-2xl -left-3 -right-3 top-full rounded-xl">
          {items.map((it, i) => (
            <button
              key={it.label}
              onClick={() => go(it.to)}
              className={`w-full text-left px-5 py-3.5 text-xs border-b border-white/10 transition-colors hover:bg-white/5 ${
                i === 0 ? "text-[#FC7844] font-medium" : "text-white"
              }`}
            >
              {it.label}
            </button>
          ))}
          <button
            onClick={() => { setOpen(false); askLogout(logout); }}
            className="w-full px-5 py-3.5 text-xs text-left text-white transition-colors hover:bg-white/5"
          >
            Logout
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Main Header ──────────────────────────────────────────────
//
// Breakpoint note: every mobile/desktop switch below now happens at `lg`
// (1024px) instead of `md` (768px). The desktop nav pill needs
// `min-w-[820px]` — wider than an entire 768-1023px tablet viewport — so
// switching to it at `md` forced overflow on tablets. Tablets now keep the
// hamburger + full-bleed dropdown menu all the way up to 1024px, where
// there's actually enough room for the inline nav.

export default function AppHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const location = useLocation();
  const { user, isAuthenticated } = useAuthStore();
  const logout = useLogout();
  const askLogout = useLogoutConfirm((s) => s.ask);
  const headerRef = useRef<HTMLDivElement>(null);

  const isSeller = (user?.roles ?? []).includes("Sales User");
  const { data: profile } = useProfileSnippet(isAuthenticated, isSeller ? "seller" : "buyer");
  const displayName = profile?.full_name || user?.username || "User";

    // temp: same links for all roles — except Auction Sheet Verification, which
  // goes straight to the verification form once the user is logged in.
  const navLinks = guestLinks.map((l) =>
    l.activeBase && isAuthenticated ? { ...l, href: "/auction-sheet/verify" } : l
  );
  // const navLinks = !isAuthenticated
  //   ? guestLinks
  //   : user?.role === "Sales User"
  //   ? salerLinks
  //   : buyerLinks;

  // Close the mobile dropdown automatically on route change so it never
  // stays open after the user taps a link and navigates away. Adjusted
  // during render (React's documented alternative to an effect for
  // "reset state when some other value changes") rather than in a
  // useEffect — an effect-based setState here runs after commit/paint and
  // can cascade into an extra render pass; this bails out and re-renders
  // once, synchronously, before paint.
  const [prevPathname, setPrevPathname] = useState(location.pathname);
  if (location.pathname !== prevPathname) {
    setPrevPathname(location.pathname);
    setMobileOpen(false);
  }

  // Same reasoning — reset the profile sub-menu whenever the mobile menu
  // itself closes (from any cause: route change above, the hamburger
  // toggle, or the outside-click handler below), so it doesn't reopen
  // already-expanded next time.
  const [prevMobileOpen, setPrevMobileOpen] = useState(mobileOpen);
  if (mobileOpen !== prevMobileOpen) {
    setPrevMobileOpen(mobileOpen);
    if (!mobileOpen) setMobileProfileOpen(false);
  }

  // Click anywhere outside the header pill / dropdown closes the menu and
  // lifts the dimming overlay — same behaviour as tapping the dimmed area
  // itself (handled below via the overlay's own onClick).
  useEffect(() => {
    if (!mobileOpen) return;
    const handler = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [mobileOpen]);

  return (
    <>
      <header
        className={cn(
          "absolute top-0 left-0 right-0 z-50 px-4 pt-4 2xl:pt-6 transition-colors duration-200",
          mobileOpen && "bg-white"
        )}
      >
        <div ref={headerRef} className="relative z-50">
          <div className="flex items-center justify-center gap-3 2xl:gap-5 mx-auto max-w-7xl 2xl:max-w-[1600px]">
            {/* ─── Main pill: Logo + Nav links ───
                Turns white while the mobile menu is open, per the Figma spec.
                Was `md:flex-initial md:min-w-[820px]` — now `lg:` so the
                pill doesn't try to force an 820px minimum width inside a
                768-1023px tablet viewport. */}
            <div
              className={cn(
                "flex items-center justify-between flex-1 lg:flex-initial lg:min-w-[820px] rounded-xl px-4 md:px-5 2xl:px-8 h-12 2xl:h-16 shadow-lg transition-colors duration-200",
                mobileOpen ? "bg-[#212123]" : "bg-[#212123]"
              )}
            >
             <Link to="/" className="cursor-pointer">
              <img height={28} width={177} src={LOGO} alt="logo" className="h-6 w-auto md:h-7 2xl:h-9" />
            </Link>

              {/* Desktop Nav — was `hidden md:flex`, now `hidden lg:flex` */}
              <nav className="items-center hidden ml-[8rem] lg:flex gap-[0.875rem] text-[14px] 2xl:gap-6 2xl:ml-[6rem]">
                {navLinks.map((link) => {
                  const isActive =
                    link.href === "/"
                      ? location.pathname === "/"
                      : (() => {
                          const base = link.activeBase ?? link.href
                          return location.pathname === base || location.pathname.startsWith(`${base}/`)
                        })();

                  return (
                    <Link
                      key={link.label}
                      to={link.href}
                      className={cn(
                        "text-sm 2xl:text-[17px] transition-colors whitespace-nowrap",
                        isActive
                          ? "text-[#FC7844] font-medium"
                          : "text-gray-200 hover:text-white"
                      )}
                    >
                      {link.label}
                    </Link>
                  );
                })}
              </nav>

              {/* Mobile hamburger — was `md:hidden`, now `lg:hidden` so it
                  stays visible through the whole tablet range too. */}
              <button
                className={cn("p-1 lg:hidden transition-colors", mobileOpen ? "text-white" : "text-white")}
                onClick={() => setMobileOpen((p) => !p)}
                aria-label="Toggle menu"
                aria-expanded={mobileOpen}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  {mobileOpen ? (
                    <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
                  ) : (
                    <>
                      <line x1="3" y1="6" x2="21" y2="6" />
                      <line x1="3" y1="12" x2="21" y2="12" />
                      <line x1="3" y1="18" x2="21" y2="18" />
                    </>
                  )}
                </svg>
              </button>
            </div>

            {/* ─── Separate pill: Auth controls (was desktop-only at md,
                now at lg) ─── */}
            <div className="hidden lg:flex items-center gap-3 bg-[#212123] rounded-xl px-3 2xl:px-5 h-12 2xl:h-16 shadow-lg shrink-0">
              <CurrencySwitcher dark />
              {isAuthenticated && user ? (
                <UserMenu />
              ) : (
                <AuthDialog />
              )}
            </div>
          </div>

          {/* ─── Mobile/tablet dropdown menu ───────────────────────────
              Full-bleed white panel, centered 21px links, "Home" highlighted
              orange, Login/Register pill centered below — now visible all
              the way through tablet (was `md:hidden`, now `lg:hidden`). */}
          {mobileOpen && (
            <div className="lg:hidden mt-2 -mx-4 w-[calc(100%+2rem)] bg-white px-5 py-8 shadow-xl">
              {isAuthenticated && user && (
                <div className="pb-5 mb-5 border-b border-black/10">
                  <button
                    onClick={() => setMobileProfileOpen((p) => !p)}
                    className="flex items-center justify-center gap-2 mb-4 w-full"
                    aria-expanded={mobileProfileOpen}
                  >
                    <ProfileAvatar imagePath={profile?.image} name={displayName} className="w-9 h-9 text-sm" />
                    <p className="text-sm font-semibold leading-none text-[#212123]">
                      {displayName}
                    </p>
                    <ChevronDown
                      className={cn(
                        "w-4 h-4 text-[#212123] transition-transform",
                        mobileProfileOpen && "rotate-180"
                      )}
                    />
                  </button>

                  {/* Same account links as the desktop <UserMenu> dropdown
                      (My Dashboard / My Favorites / My Watch List, or just
                      My Dashboard for sellers) — only shown once the
                      profile row above is tapped, same as the desktop
                      dropdown behaviour, instead of always being expanded. */}
                  {mobileProfileOpen && (
                    <nav className="flex flex-col items-center gap-4">
                      {((user.roles ?? []).includes("Auction User")
                        ? [{ label: "My Dashboard", to: "/auction" }]
                        : (user.roles ?? []).includes("Sales User")
                        ? [{ label: "My Dashboard", to: "/seller" }]
                        : [
                            { label: "My Dashboard", to: "/buyer" },
                            { label: "My Favourites", to: "/buyer/saved-cars" },
                            { label: "Recently Watched", to: "/buyer/recently-viewed-cars" },
                          ]
                      ).map((it) => (
                        <Link
                          key={it.label}
                          to={it.to}
                          onClick={() => setMobileOpen(false)}
                          className="text-[15px] font-medium text-[#212123] hover:text-[#FC7844] transition-colors"
                        >
                          {it.label}
                        </Link>
                      ))}
                    </nav>
                  )}
                </div>
              )}

              <div className="mb-6 flex justify-center">
                <CurrencySwitcher />
              </div>

              <nav className="flex flex-col items-center gap-6">
                {navLinks.map((link) => {
                  const isActive =
                    link.href === "/"
                      ? location.pathname === "/"
                      : (() => {
                          const base = link.activeBase ?? link.href
                          return location.pathname === base || location.pathname.startsWith(`${base}/`)
                        })();
                  return (
                    <Link
                      key={link.label}
                      to={link.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "text-[21px] font-medium transition-colors",
                        isActive ? "text-[#FC7844]" : "text-[#212123] hover:text-[#FC7844]"
                      )}
                    >
                      {link.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex justify-center mt-8">
                {isAuthenticated ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setMobileOpen(false);
                      askLogout(logout);
                    }}
                    className="bg-[#FC7844] text-white text-sm px-8 rounded-full"
                  >
                    Logout
                  </Button>
                ) : (
                  // AuthDialog renders the Login / Register controls. Wrapping
                  // it in a rounded-full dark pill (instead of stretching it
                  // full-width) matches the compact centered pill in the
                  // Figma mobile spec.
                  <div className="inline-flex items-center gap-1 bg-[#212123] rounded-full px-2 py-1.5">
                    <AuthDialog />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* ─── Dimming overlay ───────────────────────────────────────
          Sibling of <header>, not a child — this keeps it BEHIND the
          header's own white background and the dropdown (header is z-50,
          overlay is z-40), while still covering the rest of the page.
          Was `md:hidden`, now `lg:hidden` to match the dropdown's new
          tablet-inclusive visibility. */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 transition-opacity duration-200 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
    </>
  );
}