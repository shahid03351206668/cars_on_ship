import { useState, useEffect, useRef, useCallback } from "react";
import { PRIORITY_MAKES } from "@/constants/priorityMakes"
import CarImage from "@/components/ui/CarImage"
import { useNavigate } from "react-router-dom"
import { useViewerCurrency } from "@/lib/useMoney"
import {
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  X,
} from "lucide-react";
import { CarCard } from "@/components/ui/CarCard"
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query"
import { useRecentlyWatched } from "@/store/useRecentlyWatched"
import { useAuthStore } from "@/store/auth"
import { getAdsByIds, getAds, getMostWatchedAds, BASE_URL, getCsrfToken, fetchAPIAuthPost, fetchFavoriteAds, type FavoriteAdResponse } from "@/api/vehicles"
import { useAds, useMakes, useModels,
  //  useVariants , 
   useAdDetail, useGearboxes, useBodyTypes, useYears, useCountries } from "@/hooks/useVehicles"
import AuthDialog from "@/components/ui/AuthDialog"
import { SearchableSelectField } from "@/components/ui/Searchableselectfield"
import { useAllAds } from "@/hooks/useAllAds"
import { useMyCountry } from "@/hooks/useMyCountry"
import type { Ad, Make, Model } from "@/api/vehicles"
import { type AdvancedFilters } from "@/components/AdvancedSearchPanel"
import { SUPPORT_PHONE, SUPPORT_PHONE_INTL } from "@/constants/contact"

import SearchByMakerBg from "../../assets/Search By Maker.jpg";
// import AdvancedSearchPanelHero, {
//   type HeroAdvancedFilters,
// } from "../../components/ui/Advancedsearchpanelhero"


// ─── Priority makes ─────────────────────────────────────────────
// Same list/behaviour as VehicleFilterPanel, AdvancedSearchPanel, and
// GuestCarListing's Quick Filters: these makes are pinned to the top of
// the Make dropdown (in this order, followed by a visual separator), then
// every other make follows. Kept in sync across all four call sites.

// ─── Background carousel images ───────────────────────────────
const BG_IMAGES: string[] = [
  "https://carsonship.com/files/5e6f873c70567c50908dcbbf0a1801f613a21d68.jpg",
  "https://carsonship.com/files/a464ee6ed2e20f42d0fe2703593b5ab5347112eb.jpg",
  "https://carsonship.com/files/ed3fb9eff5ac447af445e8e8860f35e385f4f903.jpg",
  "https://carsonship.com/files/woman.png",
  "https://carsonship.com/files/926876d5cf53a1000386a557fb7b5f931b60053f.jpg",
  "https://carsonship.com/files/9805c2b2b725ccbc6f4745edb317afb24f614e04.jpg",
];

const SLIDE_INTERVAL_MS = 5000;
const DRAG_THRESHOLD_PX = 50;

// ─── Types ───────────────────────────────────────────────────

interface CarsSectionProps {
  filters?: Partial<AdvancedFilters>
}


// ─── Japan Clock ─────────────────────────────────────────────
const JapanClock = () => {
  const [time, setTime] = useState("");
  const [dateStr, setDateStr] = useState("");

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const jp = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Tokyo" }));
      const h = String(jp.getHours()).padStart(2, "0");
      const m = String(jp.getMinutes()).padStart(2, "0");
      const s = String(jp.getSeconds()).padStart(2, "0");
      setTime(`${h}:${m}:${s}`);
      setDateStr(jp.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="flex items-center gap-1.5">
      <span className="text-[13px] lg:text-[18px] text-white whitespace-nowrap"><b>Japan Time:</b></span>
      <span className="text-[13px] lg:text-[18px] text-white whitespace-nowrap">{dateStr}</span>
      <span className="text-[#FC7844] text-[13px] lg:text-[18px] font-mono font-bold whitespace-nowrap">{time}</span>
    </span>
  );
};


// ─── Background Carousel ──────────────────────────────────────
interface BgCarouselProps {
  images: string[];
  current: number;
}

const BgCarousel = ({ images, current }: BgCarouselProps) => (
  <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
    {images.map((src, i) => (
      <div
        key={src}
        className="absolute inset-0 bg-center bg-cover transition-opacity duration-700 ease-in-out"
        style={{
          backgroundImage: `url(${src})`,
          opacity: i === current ? 1 : 0,
          willChange: "opacity",
        }}
      />
    ))}
    <div className="absolute inset-0 bg-black/50" />
  </div>
);


// ─── Home Page content (CMS-editable heading/sub-heading/"Buy a car"
// copy) ──────────────────────────────────────────────────────────
// "Home Page" is a Single doctype — same generic REST fetch pattern
// already used for the Footer's Social Links (GET
// /api/resource/<Doctype>/<Doctype> with an explicit `fields` list),
// rather than a dedicated backend endpoint.
const HOME_PAGE_DOCTYPE = "Home Page"
const HOME_PAGE_FIELDNAMES = ["heading", "sub_heading", "buy_car_heading", "buy_car_content"]

interface HomePageContent {
  heading?: string
  sub_heading?: string
  buy_car_heading?: string
  buy_car_content?: string
}

// These fields are Frappe "Text Editor" fields, so the stored value is
// actual HTML from the Quill editor (e.g.
// `<div class="ql-editor read-mode"><p>c</p></div>`) — rendering that
// straight as a React child just prints the raw tags as literal text.
// This parses it with the browser's own DOM (never attached to the
// page, so nothing is actually injected/executed) and pulls out the
// plain visible text, which is all these short heading/paragraph fields
// need — safer than dangerouslySetInnerHTML for content that isn't
// expected to carry real formatting.
function stripHtml(value: string | undefined): string {
  if (!value) return ""
  const el = document.createElement("div")
  el.innerHTML = value
  return (el.textContent || "").trim()
}

async function fetchHomePageContent(): Promise<HomePageContent> {
  const url = new URL(
    `/api/resource/${encodeURIComponent(HOME_PAGE_DOCTYPE)}/${encodeURIComponent(HOME_PAGE_DOCTYPE)}`,
    BASE_URL
  )
  url.searchParams.append("fields", JSON.stringify(HOME_PAGE_FIELDNAMES))

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) throw new Error("Failed to load home page content")
  const json = await res.json()
  return json?.data ?? {}
}

// Shared across HeroSection and BuyACarOnlineSection below — same
// queryKey means React Query dedupes it into a single request even
// though both components call this independently.
function useHomePageContent() {
  return useQuery({
    queryKey: ["home-page-content"],
    queryFn: fetchHomePageContent,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })
}

// ─── Hero Section ─────────────────────────────────────────────
import VehicleFilterPanel from "@/components/vehicle-filters/VehicleFilterPanel"

export const HeroSection = () => {
  const navigate = useNavigate()
  const { data: homePageContent } = useHomePageContent()
  const heading = stripHtml(homePageContent?.heading)
  const subHeading = stripHtml(homePageContent?.sub_heading)

  const [bgIndex, setBgIndex] = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const dragStartX = useRef<number | null>(null)
  const isDragging = useRef(false)
  const total = BG_IMAGES.length
 
  const goTo = useCallback((index: number) => {
    setBgIndex((index + total) % total)
  }, [total])
 
  const goPrev = useCallback(() => goTo(bgIndex - 1), [bgIndex, goTo])
  const goNext = useCallback(() => goTo(bgIndex + 1), [bgIndex, goTo])
 
  const resetInterval = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    intervalRef.current = setInterval(() => {
      setBgIndex((prev) => (prev + 1) % total)
    }, SLIDE_INTERVAL_MS)
  }, [total])
 
  useEffect(() => {
    resetInterval()
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [resetInterval])
 
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        if (intervalRef.current) clearInterval(intervalRef.current)
      } else {
        resetInterval()
      }
    }
    document.addEventListener("visibilitychange", handleVisibility)
    return () => document.removeEventListener("visibilitychange", handleVisibility)
  }, [resetInterval])
 
  const handleDragStart = (clientX: number) => {
    dragStartX.current = clientX
    isDragging.current = false
  }
 
  const handleDragEnd = (clientX: number) => {
    if (dragStartX.current === null) return
    const delta = dragStartX.current - clientX
    if (Math.abs(delta) > DRAG_THRESHOLD_PX) {
      isDragging.current = true
      if (delta > 0) goNext()
      else goPrev()
      resetInterval()
    }
    dragStartX.current = null
  }
 
  const onMouseDown  = (e: React.MouseEvent)  => handleDragStart(e.clientX)
  const onMouseUp    = (e: React.MouseEvent)  => handleDragEnd(e.clientX)
  const onTouchStart = (e: React.TouchEvent)  => handleDragStart(e.touches[0].clientX)
  const onTouchEnd   = (e: React.TouchEvent)  => handleDragEnd(e.changedTouches[0].clientX)
 
  return (
    <section
      className="relative min-h-[600px] sm:min-h-[720px] md:min-h-[clamp(700px,125svh,1200px)] bg-[#212123] flex flex-col select-none"
      onMouseDown={onMouseDown}
      onMouseUp={onMouseUp}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <BgCarousel images={BG_IMAGES} current={bgIndex} />
 
      <button
        aria-label="Previous slide"
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); goPrev(); resetInterval() }}
        className="absolute z-20 flex items-center justify-center w-8 h-8 md:w-10 md:h-10 transition-colors -translate-y-1/2 rounded left-2 md:left-4 top-1/2 bg-black/40 hover:bg-black/60 backdrop-blur-sm"
      >
        <ChevronLeft className="w-4 h-4 md:w-5 md:h-5 text-white" />
      </button>
      <button
        aria-label="Next slide"
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); goNext(); resetInterval() }}
        className="absolute z-20 flex items-center justify-center w-8 h-8 md:w-10 md:h-10 transition-colors -translate-y-1/2 rounded right-2 md:right-4 top-1/2 bg-black/40 hover:bg-black/60 backdrop-blur-sm"
      >
        <ChevronRight className="w-4 h-4 md:w-5 md:h-5 text-white" />
      </button>
 
      <div className="relative z-10 flex flex-col items-center justify-center flex-1 px-6 pt-24 md:pt-20 md:px-4 text-center">
        {/* "Coming Soon" badge: a white slanted pill (the whole badge, text included, leans 8°) */}
        <span className="mb-[17px] inline-flex h-[35px] -skew-x-[8deg] items-center justify-center rounded-[8px] bg-white px-[21px] text-[21px] font-bold uppercase leading-none text-[#F0652E]">
          Coming Soon
        </span>
        <h1 className="text-white text-[38px] sm:text-4xl md:text-5xl lg:text-[56px] font-bold leading-[1.15] tracking-tight max-w-4xl">
          {heading ? heading : (
            <>
              World's first platform showing
              {/* Fixed break only kicks in once there's room for it (sm+) —
                  on mobile the 38px heading wraps naturally across 4 lines. */}
              <br className="hidden sm:block" />
              {" "}cars already on the ship
            </>
          )}
        </h1>
        <p className="max-w-md mt-3 md:mt-5 text-base leading-relaxed text-gray-200 md:text-lg">
          {subHeading || "Buy your next Japanese vehicle before it reaches your country"}
        </p>
      </div>
 
      {/* Unified filter bar — was ~150 lines of inline JSX + local state,
          now a single reusable component shared with the advanced panel */}
      <VehicleFilterPanel
        onSearch={(filters) => navigate("/cars", { state: filters })}
      />
 
      {/* Bottom bar */}
      {/* Bottom bar */}
<div className="relative z-5 pointer-events-none">
  <div className="flex flex-col items-center gap-2 py-4 px-4 text-center lg:grid lg:grid-cols-3 lg:items-center lg:max-w-none lg:w-[76%] lg:mx-auto lg:py-2.5 lg:gap-2 lg:text-[18px] lg:text-left">
    <div className="order-1 lg:order-none lg:justify-self-start">
      <JapanClock />
    </div>

    <div className="order-3 lg:order-none flex items-center justify-center gap-2">
      {BG_IMAGES.map((_, i) => (
        <button
          key={i}
          aria-label={`Go to slide ${i + 1}`}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          onClick={() => { goTo(i); resetInterval() }}
          className={`h-1 rounded-full transition-all duration-300 w-6 pointer-events-auto ${
            i === bgIndex ? "bg-[#FC7844]" : "bg-white/30 hover:bg-white/50"
          }`}
        />
      ))}
    </div>

    <div className="order-2 lg:order-none flex flex-col sm:flex-row items-center gap-1.5 sm:gap-5 lg:justify-self-end">
      <a
        href={`tel:+${SUPPORT_PHONE_INTL}`}
        className="flex items-center gap-1.5 text-white hover:text-white transition-colors pointer-events-auto"
      >
        <b>
          <span className="text-[13px] lg:text-[18px] font-medium">Call:</span>{" "}
          <span className="text-[13px] lg:text-[18px]">{SUPPORT_PHONE}</span>
        </b>
      </a>
      <a
        href={`https://wa.me/${SUPPORT_PHONE_INTL}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1.5 text-white hover:text-white transition-colors pointer-events-auto"
      >
        <b>
          <span className="text-[13px] lg:text-[18px] font-medium">Whatsapp:</span>{" "}
          <span className="text-[13px] lg:text-[18px]">{SUPPORT_PHONE}</span>
        </b>
      </a>
    </div>
  </div>
</div>
    </section>
  )
}





// One "View All" button for every home section so they can never drift apart.
function ViewAllButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex justify-center mt-8 md:mt-12">
      <button
        onClick={onClick}
        className="inline-flex items-stretch bg-[#F0652E] rounded-[10px] p-[5px] gap-[5px] w-[159px] h-[44px]"
      >
        <span className="flex-1 bg-[#212123] text-white font-medium text-sm flex items-center justify-center rounded-[7px]">
          View All
        </span>
        <span className="flex items-center justify-center px-3 rounded-[7px]">
          <ArrowRight className="w-4 h-4 text-black" strokeWidth={2.5} />
        </span>
      </button>
    </div>
  )
}

const AppHomeCarCard = ({ car }: { car: Ad }) => {
  const { user, isAuthenticated } = useAuthStore()
  const isBuyer = !!user?.roles?.includes("Buyer")
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const queryClient = useQueryClient()

  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ["favoriteAds"],
    queryFn: fetchFavoriteAds,
    enabled: isAuthenticated && isBuyer,
    staleTime: 1000 * 60 * 5,
  })
  const isFavorite = isAuthenticated && isBuyer && favoriteAds.some((f) => f.ad === car.name)

  const { mutate: toggleFavorite, isPending: isFavoritePending } = useMutation({
    mutationFn: async () =>
      await fetchAPIAuthPost("cars_on_ship.api.toggle_favorite", { ad: car.name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["favoriteAds"] })
    },
  })

  const handleFavoriteToggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!isAuthenticated || !isBuyer) {
      setShowAuthDialog(true)
      return
    }
    if (isFavoritePending) return
    toggleFavorite()
  }

  return (
    <>
      <CarCard
        car={car}
        isFavorite={isFavorite}
        onFavoriteToggle={handleFavoriteToggle}
        isLoading={isFavoritePending}
        showMessageButton={isAuthenticated && isBuyer}
        cardLinkPath={`/cars/${car.name}`}
      />

      {showAuthDialog && (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 backdrop-blur-md"
          onClick={() => setShowAuthDialog(false)}
        >
          <div
            className="relative grid w-full max-w-[900px] md:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowAuthDialog(false)}
              className="absolute text-lg text-black top-4 right-4 hover:text-gray-700 transition-colors z-10"
              aria-label="Close dialog"
            >
              ✕
            </button>
            <AuthDialog onClose={() => setShowAuthDialog(false)} />
          </div>
        </div>
      )}
    </>
  )
}

type FilterKey = "makeModel" | "price" | "year" | "mileage" | "gearbox" | "bodyType"

interface CarFilters {
  make?: string
  model?: string
  yearFrom?: string
  yearTo?: string
  priceFrom?: string
  priceTo?: string
  mileageFrom?: string
  mileageTo?: string
  gearboxes?: string[]
  bodyTypes?: string[]
}

// ─── Date filter type (extended with "all") ───────────────────
type DateFilter = "all" | "today" | "week" | "month"

// ─── Cars Section ─────────────────────────────────────────────
const CarsSection = ({ filters: externalFilters }: CarsSectionProps) => {
  const filterCurrency = useViewerCurrency()
  const navigate = useNavigate()
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null)
  const [carFilters, setCarFilters] = useState<CarFilters>({})
  const [adsPerPage, setAdsPerPage] = useState(6)
  const [currentPage, setCurrentPage] = useState(1)
  const [dateFilter, setDateFilter] = useState<DateFilter>("all")
  const filterBarRef = useRef<HTMLDivElement>(null)

  const { data: makes } = useMakes()
  const { data: models } = useModels(carFilters.make ?? "")
  const { data: gearboxes } = useGearboxes()
  const { data: bodyTypes } = useBodyTypes()
  const { data: years } = useYears()

  // Make options — priority makes pinned to the top (in PRIORITY_MAKES
  // order, followed by a visual separator), then every other make.
  // Mirrors VehicleFilterPanel / AdvancedSearchPanel / GuestCarListing's
  // Make field so all four places behave the same way.
  const priorityMakeOptions = PRIORITY_MAKES.flatMap((name) => {
    const match = (makes ?? []).find((m: Make) => m.name.toLowerCase() === name.toLowerCase())
    return match ? [{ value: match.name, label: match.name }] : []
  })
  const fullMakeOptions = (makes ?? []).map((m: Make) => ({ value: m.name, label: m.name }))

  // ─── Build date-range / limit params per filter mode ─────────
  const getDateRange = (): {
    fromPostingDate?: string
    toPostingDate?: string
    limit?: number
  } => {
    // "All" — no date restriction, just cap at 36 newest records
    if (dateFilter === "all") {
      return { limit: 36 }
    }

    const now = new Date()
    const pad = (n: number) => String(n).padStart(2, "0")
    const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const today = fmt(now)

    if (dateFilter === "today") {
      return { fromPostingDate: today, toPostingDate: today }
    }
    if (dateFilter === "week") {
      const start = new Date(now)
      start.setDate(now.getDate() - now.getDay())
      return { fromPostingDate: fmt(start), toPostingDate: today }
    }
    // "month" (default)
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    return { fromPostingDate: fmt(start), toPostingDate: today }
  }

  const mergedFilters = { ...externalFilters, ...carFilters, ...getDateRange() }
  const { data: ads, isLoading, isError } = useAds(mergedFilters, { forVisitorCountry: true })

  const totalPages = ads?.length ? Math.ceil(ads.length / adsPerPage) : 0
  const startIndex = (currentPage - 1) * adsPerPage
  const currentAds = ads?.slice(startIndex, startIndex + adsPerPage) || []

  const filterKey = JSON.stringify({ carFilters, adsPerPage, externalFilters, dateFilter })
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey)
    setCurrentPage(1)
  }

  useEffect(() => {
    if (!openFilter) return
    const handler = (e: MouseEvent) => {
      if (!filterBarRef.current?.contains(e.target as Node)) setOpenFilter(null)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [openFilter])
  useEffect(() => {
  if (!openFilter) return

  // Only lock scroll on mobile widths — desktop dropdowns don't need this,
  // and locking body scroll unconditionally would be jarring on desktop
  // where the floating dropdown doesn't cover the whole screen.
  const isMobile = window.innerWidth < 640 // matches Tailwind's `sm` breakpoint
  if (!isMobile) return

  const scrollY = window.scrollY
  const { body } = document

  body.style.position = "fixed"
  body.style.top = `-${scrollY}px`
  body.style.left = "0"
  body.style.right = "0"
  body.style.overflow = "hidden"

  return () => {
    body.style.position = ""
    body.style.top = ""
    body.style.left = ""
    body.style.right = ""
    body.style.overflow = ""
    window.scrollTo(0, scrollY)
  }
}, [openFilter])

  const toggleFilter = (key: FilterKey) =>
    setOpenFilter((prev) => (prev === key ? null : key))

  const updateFilter = (updates: Partial<CarFilters>) =>
    setCarFilters((prev) => ({ ...prev, ...updates }))

  const toggleArrayFilter = (key: "gearboxes" | "bodyTypes", value: string) =>
    setCarFilters((prev) => {
      const arr = prev[key] ?? []
      return {
        ...prev,
        [key]: arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value],
      }
    })



  const clearFilter = (key: FilterKey) => {
    const clearMap: Record<FilterKey, Partial<CarFilters>> = {
      makeModel: { make: undefined, model: undefined },
      price:     { priceFrom: undefined, priceTo: undefined },
      year:      { yearFrom: undefined, yearTo: undefined },
      mileage:   { mileageFrom: undefined, mileageTo: undefined },
      gearbox:   { gearboxes: [] },
      bodyType:  { bodyTypes: [] },
    }
    setCarFilters((prev) => ({ ...prev, ...clearMap[key] }))
  }

  const isActive = (key: FilterKey): boolean => ({
    makeModel: !!(carFilters.make || carFilters.model),
    price:     !!(carFilters.priceFrom || carFilters.priceTo),
    year:      !!(carFilters.yearFrom || carFilters.yearTo),
    mileage:   !!(carFilters.mileageFrom || carFilters.mileageTo),
    gearbox:   !!carFilters.gearboxes?.length,
    bodyType:  !!carFilters.bodyTypes?.length,
  }[key])

  const labels: Record<FilterKey, string> = {
    makeModel: carFilters.make
      ? carFilters.model ? `${carFilters.make} · ${carFilters.model}` : carFilters.make
      : "Make & Model",
    price: carFilters.priceFrom || carFilters.priceTo
      ? `${filterCurrency} ${carFilters.priceFrom ?? 0} – ${filterCurrency} ${carFilters.priceTo ?? "∞"}`
      : "Price",
    year: carFilters.yearFrom || carFilters.yearTo
      ? `${carFilters.yearFrom ?? "Any"} – ${carFilters.yearTo ?? "Any"}`
      : "Year",
    mileage: carFilters.mileageFrom || carFilters.mileageTo
      ? `${carFilters.mileageFrom ?? 0} – ${carFilters.mileageTo ?? "∞"} mi`
      : "Mileage",
    gearbox:  carFilters.gearboxes?.length ? carFilters.gearboxes.join(", ") : "Gear Box",
    bodyType: carFilters.bodyTypes?.length ? carFilters.bodyTypes.join(", ") : "Body Type",
  }

  const filterBtnClass = (key: FilterKey) =>
    `flex items-center gap-1.5 px-3.5 py-1.5 md:px-5 md:py-2 rounded-xl text-xs md:text-sm font-medium border transition-all duration-150 whitespace-nowrap ${
      isActive(key)
        ? "bg-[#F0652E] border-[#F0652E] text-white"
        : openFilter === key
        ? "bg-white border-[#F0652E] text-[#212123]"
        : "bg-white border-gray-200 text-gray-700 hover:border-gray-300 hover:text-[#212123]"
    }`

  const inputClass =
    "w-full bg-white border border-gray-200 text-gray-800 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#F0652E] placeholder-gray-400"

  const selectClass =
    "w-full appearance-none bg-white border border-gray-200 text-gray-800 text-sm rounded-lg px-3 py-2 pr-8 focus:outline-none focus:border-[#F0652E] cursor-pointer"

  const dropdownItemClass = (active: boolean) =>
    `w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center gap-2 ${
      active ? "bg-[#F0652E] text-white" : "text-gray-700 hover:bg-gray-100"
    }`

  const yearOptions = (years ?? []).map((y) => ({
    value: String(y.name),
    label: String(y.year ?? y.name),
  }))

  const filterConfigs: { key: FilterKey; content: React.ReactNode }[] = [
  {
    key: "makeModel",
    content: (
      <div className="flex flex-col gap-3 w-full sm:w-64">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">Make</label>
          <div className="relative">
            <select
              value={carFilters.make ?? ""}
              onChange={(e) => updateFilter({ make: e.target.value || undefined, model: undefined })}
              className={selectClass}
            >
              <option value="">All</option>
              {priorityMakeOptions.map((m) => (
                <option key={`priority-${m.value}`} value={m.value}>{m.label}</option>
              ))}
              {priorityMakeOptions.length > 0 && (
                <option value="" disabled style={{ color: "#F0652E", opacity: 1 }}>──────────</option>
              )}
              {fullMakeOptions.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">Model</label>
          <div className="relative">
            <select
              value={carFilters.model ?? ""}
              onChange={(e) => updateFilter({ model: e.target.value || undefined })}
              disabled={!carFilters.make}
              className={`${selectClass} disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              <option value="">All</option>
              {models?.map((m: Model) => (
                <option key={m.name} value={m.name}>{m.name}</option>
              ))}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>
        <button
          onClick={() => setOpenFilter(null)}
          className="w-full bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm font-medium py-2 rounded-lg transition-colors"
        >Apply</button>
      </div>
    ),
  },
  {
    key: "price",
    content: (
      <div className="flex flex-col gap-3 w-full sm:w-56">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">From Price ({filterCurrency})</label>
          <input
            type="number" placeholder="e.g. 5000"
            value={carFilters.priceFrom ?? ""}
            onChange={(e) => updateFilter({ priceFrom: e.target.value || undefined })}
            className={inputClass}
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">To Price ({filterCurrency})</label>
          <input
            type="number" placeholder="e.g. 30000"
            value={carFilters.priceTo ?? ""}
            onChange={(e) => updateFilter({ priceTo: e.target.value || undefined })}
            className={inputClass}
          />
        </div>
        <button onClick={() => setOpenFilter(null)} className="w-full bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm font-medium py-2 rounded-lg transition-colors">Apply</button>
      </div>
    ),
  },
  {
    key: "year",
    content: (
      <div className="flex flex-col gap-3 w-full sm:w-56">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">From Year</label>
          <div className="relative">
            <select value={carFilters.yearFrom ?? ""} onChange={(e) => updateFilter({ yearFrom: e.target.value || undefined })} className={selectClass}>
              <option value="">Any</option>
              {yearOptions.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">To Year</label>
          <div className="relative">
            <select value={carFilters.yearTo ?? ""} onChange={(e) => updateFilter({ yearTo: e.target.value || undefined })} className={selectClass}>
              <option value="">Any</option>
              {yearOptions.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>
        <button onClick={() => setOpenFilter(null)} className="w-full bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm font-medium py-2 rounded-lg transition-colors">Apply</button>
      </div>
    ),
  },
  {
    key: "mileage",
    content: (
      <div className="flex flex-col gap-3 w-full sm:w-56">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">From Mileage</label>
          <input type="number" placeholder="e.g. 0" value={carFilters.mileageFrom ?? ""} onChange={(e) => updateFilter({ mileageFrom: e.target.value || undefined })} className={inputClass} />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 mb-1.5 block">To Mileage</label>
          <input type="number" placeholder="e.g. 100000" value={carFilters.mileageTo ?? ""} onChange={(e) => updateFilter({ mileageTo: e.target.value || undefined })} className={inputClass} />
        </div>
        <button onClick={() => setOpenFilter(null)} className="w-full bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm font-medium py-2 rounded-lg transition-colors">Apply</button>
      </div>
    ),
  },
  {
    key: "gearbox",
    content: (
      <div className="flex flex-col gap-1 w-full sm:w-48">
        <label className="text-sm font-medium text-gray-700 mb-1 block">Gear Box Type</label>
        <button onClick={() => { updateFilter({ gearboxes: [] }); setOpenFilter(null) }} className={dropdownItemClass(!carFilters.gearboxes?.length)}>All</button>
        {gearboxes?.map((g) => (
          <button key={g.name} onClick={() => toggleArrayFilter("gearboxes", g.name)} className={dropdownItemClass(!!carFilters.gearboxes?.includes(g.name))}>
            <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${carFilters.gearboxes?.includes(g.name) ? "bg-white border-white" : "border-gray-400"}`}>
              {carFilters.gearboxes?.includes(g.name) && (
                <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none">
                  <path d="M1.5 5l2.5 2.5 4.5-4" stroke="#F0652E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </span>
            {g.name}
          </button>
        ))}
        <button onClick={() => setOpenFilter(null)} className="mt-2 w-full bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm font-medium py-1.5 rounded-lg transition-colors">Apply</button>
      </div>
    ),
  },
  {
    key: "bodyType",
    content: (
      <div className="flex flex-col gap-1 w-full sm:w-52">
        <label className="text-sm font-medium text-gray-700 mb-1 block">Body Type</label>
        <div className="max-h-60 overflow-y-auto flex flex-col gap-0.5 pr-1">
          <button onClick={() => { updateFilter({ bodyTypes: [] }); setOpenFilter(null) }} className={dropdownItemClass(!carFilters.bodyTypes?.length)}>All</button>
          {bodyTypes?.map((b) => (
            <button key={b.name} onClick={() => toggleArrayFilter("bodyTypes", b.name)} className={dropdownItemClass(!!carFilters.bodyTypes?.includes(b.name))}>
              <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${carFilters.bodyTypes?.includes(b.name) ? "bg-white border-white" : "border-gray-400"}`}>
                {carFilters.bodyTypes?.includes(b.name) && (
                  <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none">
                    <path d="M1.5 5l2.5 2.5 4.5-4" stroke="#F0652E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                )}
              </span>
              {b.name}
            </button>
          ))}
        </div>
        <button onClick={() => setOpenFilter(null)} className="mt-2 w-full bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm font-medium py-1.5 rounded-lg transition-colors">Apply</button>
      </div>
    ),
  },
]

  return (
    <section id="cars-section" className="bg-white py-8 md:py-14 px-4">
      <div className="mx-auto max-w-none lg:w-[76%]">

        <div className="mb-6 md:mb-8 text-center">
          <h2 className="text-[#212123] text-xl sm:text-2xl md:text-3xl font-bold uppercase tracking-wide">
            Cars Newly Added
          </h2>
          <p className="mt-1 text-xs md:text-sm text-gray-500">
            (as at {new Date().toLocaleDateString("en-GB")}{" "}
            {new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })})
          </p>
        </div>

{/* Filter Pills */}
<div ref={filterBarRef} className="flex flex-wrap items-center gap-2 mb-5 md:mb-6">
  {filterConfigs.map(({ key, content }) => (
    <div key={key} className="relative">
      <button onClick={() => toggleFilter(key)} className={filterBtnClass(key)}>
        {labels[key]}
        {isActive(key) ? (
          <span onClick={(e) => { e.stopPropagation(); clearFilter(key) }} className="ml-0.5 text-white/80 hover:text-white text-lg leading-none">×</span>
        ) : (
          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${openFilter === key ? "rotate-180" : ""}`} />
        )}
      </button>

      {openFilter === key && (
        <>
          {/* Mobile (< sm): full-width bottom sheet, can never overflow the screen */}
          <div
            className="sm:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/40 animate-in fade-in duration-150"
            onClick={() => setOpenFilter(null)}
          >
            <div
              className="w-full max-h-[75vh] overflow-y-auto overflow-x-hidden bg-white rounded-t-2xl p-5 pb-6 animate-in slide-in-from-bottom duration-200 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-[#212123]">{labels[key]}</h3>
                <button
                  onClick={() => setOpenFilter(null)}
                  className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
              {content}
            </div>
          </div>

          {/* Desktop (sm+): original floating dropdown, clamped so it can't
              push past the viewport edge even for pills near the right side */}
          <div className="hidden sm:block absolute top-full left-0 mt-2 z-50 bg-white border border-gray-200 rounded-xl shadow-xl p-4 max-w-[calc(100vw-2rem)] animate-in fade-in slide-in-from-top-1 duration-150">
            {content}
          </div>
        </>
      )}
    </div>
  ))}
</div>

        {/* Ads Per Page + Date Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5 md:mb-6">
          {!!ads?.length && (
            <div className="flex items-center gap-1">
              <div className="flex items-center justify-center w-8 h-8 mr-1 text-gray-400">
                <svg viewBox="0 0 16 16" fill="none" className="w-5 h-5">
                  <rect x="1" y="1" width="6" height="6" rx="1" fill="currentColor" />
                  <rect x="9" y="1" width="6" height="6" rx="1" fill="currentColor" />
                  <rect x="1" y="9" width="6" height="6" rx="1" fill="currentColor" />
                  <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" />
                </svg>
              </div>
              {[6, 12, 24, 36].map((n) => (
                <button
                  key={n}
                  onClick={() => { setAdsPerPage(n); setCurrentPage(1) }}
                  className={`w-7 h-7 rounded-sm text-sm md:text-base font-semibold transition-all duration-150 ${
                    adsPerPage === n ? "text-white bg-[#F0652E] font-bold" : "text-gray-500 hover:text-[#212123]"
                  }`}
                >
                  {String(n).padStart(2, "0")}
                </button>
              ))}
            </div>
          )}

          {/* ─── Date Filter Dropdown (now includes "All") ─────── */}
          <div className="relative">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateFilter)}
              className="appearance-none bg-white border border-gray-300 text-gray-700 text-xs md:text-sm rounded-lg px-3 md:px-4 py-1.5 md:py-2 pr-7 md:pr-8 focus:outline-none focus:border-[#F0652E] cursor-pointer"
            >
              <option value="all">All</option>
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
        </div>

        {/* States */}
        {isLoading && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[...Array(adsPerPage > 6 ? 6 : adsPerPage)].map((_, i) => (
              <div key={i} className="h-64 rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        )}
        {isError && (
          <p className="py-10 text-center text-red-500">Failed to load cars. Please try again.</p>
        )}
        {!isLoading && !isError && ads?.length === 0 && (
          <p className="py-10 text-center text-gray-500">No cars match your filters.</p>
        )}
        {!isLoading && !isError && currentAds.length > 0 && (
          <div className="grid gap-4 md:gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {currentAds.map((car) => (
              <AppHomeCarCard key={car.name} car={car} />
            ))}
          </div>
        )}

        {/* Pagination */}
        {!isLoading && !isError && totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-8 md:mt-10">
            <button
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className="flex items-center justify-center w-8 h-8 text-gray-600 border rounded border-gray-300 hover:border-[#F0652E] hover:text-[#F0652E] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
              .reduce<(number | "…")[]>((acc, p, idx, arr) => {
                if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) acc.push("…")
                acc.push(p)
                return acc
              }, [])
              .map((p, i) =>
                p === "…" ? (
                  <span key={`e-${i}`} className="text-gray-400 px-1 text-sm">…</span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setCurrentPage(p as number)}
                    className={`w-8 h-8 text-sm rounded border transition-colors ${
                      p === currentPage
                        ? "bg-[#F0652E] border-[#F0652E] text-white font-bold"
                        : "border-gray-300 text-gray-600 hover:border-[#F0652E] hover:text-[#F0652E]"
                    }`}
                  >
                    {p}
                  </button>
                )
              )}
            <button
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="flex items-center justify-center w-8 h-8 text-gray-600 border rounded border-gray-300 hover:border-[#F0652E] hover:text-[#F0652E] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* View All */}
        {!isLoading && !isError && (ads?.length ?? 0) > 0 && (
          <ViewAllButton onClick={() => navigate("/cars")} />
        )}

      </div>
    </section>
  )
}


interface SearchByMakerSectionProps {
  // Optional — no longer used to filter the on-page CarsSection (see
  // handleSelect below), kept only so any other caller of this section can
  // still be notified of a selection without changing behaviour here.
  onMakerSelect?: (make: string) => void
}

// The makers shown in "Search By Maker", in display order (two rows of 8 + 7).
// Matched against the Make doctype by name; a maker missing there is skipped.
const FEATURED_MAKERS: RegExp[] = [
  /toyota/i, /bmw/i, /mazda/i, /audi/i, /honda/i, /mercedes/i, /volkswagen/i, /volvo/i,
  /ford/i, /daihatsu/i, /(?:^|\s)mg(?:\s|$)/i, /kia/i, /lexus/i, /suzuki/i, /mitsubishi/i,
]
const MAKERS_PER_ROW = 8

export function SearchByMakerSection({ onMakerSelect }: SearchByMakerSectionProps) {
  const navigate = useNavigate()
  const { data: makes } = useMakes()
  const [hovered, setHovered] = useState<string | null>(null)

  const featured = FEATURED_MAKERS
    .map((pattern) => (makes ?? []).find((mk) => pattern.test(mk.name)))
    .filter((mk): mk is Make => !!mk)

  // Falls back to the first makers with logos if none of the featured ones exist.
  const displayMakes =
    featured.length > 0
      ? featured
      : [...(makes ?? [])]
          .sort((a, b) => Number(!!b.logo) - Number(!!a.logo))
          .slice(0, 8)

  // Clicking a maker logo no longer filters the "Cars Newly Updated" grid
  // on THIS page — it navigates to the full Guest Car Listing (/cars),
  // the same way the Hero's own search bar does (see VehicleFilterPanel's
  // onSearch a few components up), and passes the make through router
  // state. GuestCarListing already knows how to read that: its
  // splitStateFilters helper pulls state.make into quickFilters.make on
  // arrival, so the Make quick filter pill there shows pre-applied.
  const handleSelect = (name: string) => {
    onMakerSelect?.(name)
    navigate("/cars", { state: { make: name } })
  }

  const renderLogo = (make: Make) => {
    const logoUrl = make.logo
      ? make.logo.startsWith("http")
        ? make.logo
        : `${import.meta.env.VITE_API_BASE_URL}${make.logo}`
      : null

    return logoUrl ? (
      <img
        src={logoUrl}
        alt={make.name}
        className="object-contain w-12 h-12 md:w-20 md:h-20"
        onError={(e) => {
          const t = e.currentTarget
          t.style.display = "none"
          const sibling = t.nextElementSibling as HTMLElement
          if (sibling) sibling.style.display = "flex"
        }}
      />
    ) : null
  }

  return (
    <section className="relative px-4 py-12 md:py-28 overflow-hidden bg-white">
      {/*
        Background image — now anchored bottom-right at every breakpoint
        and zoom level. It previously switched between a top anchor on
        mobile/tablet and a right anchor on desktop, which in practice
        rendered as "top-right" and left most of the section — especially
        the taller stacked-logo layouts — with no image coverage at all.
        `bg-cover` (instead of `bg-contain`) scales the image to fill the
        entire section along both axes instead of leaving large empty
        gaps, anchored so the bottom-right corner is always the visible
        reference point.
      */}
      <div
        className="absolute inset-0 bg-right-bottom bg-no-repeat bg-cover"
        style={{
          backgroundImage: `url(${SearchByMakerBg})`,
          filter: "grayscale(100%) brightness(1.1)",
          opacity: 0.18,
        }}
      />
      {/*
        Gradient now fades from transparent at the bottom-right (where the
        image shows through) up to solid white at the top-left (where the
        heading lives), keeping that text readable — consistent at every
        screen size instead of switching direction at a breakpoint.
      */}
      <div className="absolute inset-0 bg-gradient-to-tl from-transparent via-white/60 to-white" />

      <div className="relative max-w-none lg:w-[76%] mx-auto">
        <div className="mb-8 md:mb-14 text-center">
          <h2 className="text-[#212123] text-xl sm:text-2xl md:text-3xl font-bold uppercase tracking-wide">
            Search By Maker
          </h2>
          <p className="mt-2 text-xs md:text-sm text-black">
            Nisl tempor velit adipiscing sed
          </p>
        </div>

        {/*
          ── Mobile / tablet: simple logo grid, no hover tooltip ──
          Was `grid-cols-4 md:hidden`, which meant the switch to the
          horizontal 8-item desktop strip happened at 768px. That strip
          has 8 fixed 160px boxes plus a floating tooltip per item — over
          1280px wide — nowhere near fitting an actual 768-1024px tablet.
          Now this grid (3 logos per row, matching mobile behaviour as
          requested) stays visible all the way through tablet, and only
          switches to the desktop strip at lg (1024px) where there's
          finally enough width for it.
        */}
        <div className="grid grid-cols-3 gap-3 lg:hidden">
          {displayMakes.length > 0
            ? displayMakes.map((make) => (
                <button
                  key={make.name}
                  onClick={() => handleSelect(make.name)}
                  title={make.name}
                  // Every tile stays flat/transparent at rest — clicking
                  // navigates away immediately, so there's no persistent
                  // "selected" state to render here anymore, just a hover
                  // affordance.
                  className="flex items-center justify-center aspect-square rounded-xl border-2 border-transparent bg-transparent transition-colors hover:border-[#FC7844] hover:bg-white"
                >
                  {renderLogo(make)}
                  <span
                    className="text-[11px] font-bold text-gray-600 text-center leading-tight px-1"
                    style={{ display: make.logo ? "none" : "flex" }}
                  >
                    {make.name}
                  </span>
                </button>
              ))
            : [...Array(8)].map((_, i) => (
                <div key={i} className="aspect-square bg-gray-100 animate-pulse rounded-xl" />
              ))}
        </div>

        {/* ── Desktop: original horizontal strip with hover tooltip —
            was `hidden md:flex`, now `hidden lg:flex` to match the grid
            above only handing off once there's actually 1024px+ to work
            with. ── */}
        <div className="hidden lg:flex flex-col gap-14">
          {displayMakes.length > 0
            ? [displayMakes.slice(0, MAKERS_PER_ROW), displayMakes.slice(MAKERS_PER_ROW)]
              .filter((row) => row.length > 0)
              .map((row, rowIndex) => (
              <div key={rowIndex} className="flex items-stretch justify-center">
              {row.map((make, index) => {
                const isActive = hovered === make.name

                return (
                  <div
                    key={make.name}
                    className="relative flex flex-col items-center"
                    onMouseEnter={() => setHovered(make.name)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <div
                      className={`absolute -top-14 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none transition-all duration-150 ${
                        isActive
                          ? "opacity-100 translate-y-0"
                          : "opacity-0 translate-y-1"
                      }`}
                    >
                      <div className="bg-[#212123] border-2 border-[#FC7844] text-white text-xs font-bold px-5 py-2 rounded-md whitespace-nowrap tracking-widest uppercase">
                        {make.name}
                      </div>
                      <div
                        className="w-0 h-0"
                        style={{
                          borderLeft: "7px solid transparent",
                          borderRight: "7px solid transparent",
                          borderTop: "8px solid #FC7844",
                        }}
                      />
                    </div>

                    <button
                      onClick={() => handleSelect(make.name)}
                      title={make.name}
                      style={{
                        width: "160px",
                        height: "120px",
                        border: "2px solid transparent",
                        borderRadius: isActive ? "12px" : "0",
                        background: isActive ? "#ffffff" : "transparent",
                        position: "relative",
                        zIndex: isActive ? 10 : 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxShadow: isActive ? "0 2px 12px rgba(0,0,0,0.08)" : "none",
                      }}
                    >
                      {index !== 0 && !isActive && (
                        <span
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-px bg-gray-200"
                          style={{ height: "50%" }}
                        />
                      )}

                      {renderLogo(make)}

                      <span
                        className="text-sm font-bold text-gray-600 text-center leading-tight px-3"
                        style={{ display: make.logo ? "none" : "flex" }}
                      >
                        {make.name}
                      </span>
                    </button>
                  </div>
                )
              })}
              </div>
            ))
            : (
              <div className="flex items-stretch justify-center">
                {[...Array(8)].map((_, i) => (
                  <div
                    key={i}
                    style={{ width: "160px", height: "120px" }}
                    className="bg-gray-100 animate-pulse rounded mx-1"
                  />
                ))}
              </div>
            )}
        </div>
      </div>
    </section>
  )
}


// ─── Recently Viewed ──────────────────────────────────────────
const PLACEHOLDER_IMG = "https://carsonship.com/files/your recently viewed placeholder.png"

const SkeletonBar = ({ width }: { width: string }) => (
  <div className={`h-[21px] rounded-[5px] bg-[#3e3e41] ${width}`} />
)

const PlaceholderIcon = () => (
  <img
    src={PLACEHOLDER_IMG}
    alt="Your recently viewed"
    className="w-[47px] h-[47px] object-contain"
    onError={(e) => {
      const img = e.target as HTMLImageElement
      img.style.display = "none"
      const sibling = img.nextElementSibling as HTMLElement
      if (sibling) sibling.style.display = "block"
    }}
  />
)

const FallbackIcon = () => (
  <svg viewBox="0 0 48 48" fill="none" className="w-[47px] h-[47px] hidden">
    <path
      d="M8 30V34M40 30V34M10 20H38L36 14H12L10 20ZM10 20H6L4 26V30H44V26L42 20H38"
      stroke="#7A7A7A"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="14" cy="32" r="3" stroke="#7A7A7A" strokeWidth="2" />
    <circle cx="34" cy="32" r="3" stroke="#7A7A7A" strokeWidth="2" />
  </svg>
)

// ─── Featured card (exterior-first image) ────────────────────
// Desktop-only: the big left-hand hero card in the Recently Viewed section.
// Was a hardcoded `w-[642px] h-[898px]` regardless of screen size — now
// fills whatever size its parent wrapper gives it (the parent controls the
// actual responsive dimensions, see RecentlyViewedSection below).
const RecentlyViewedFeatured = ({
  car,
  onClick,
}: {
  car: Ad
  onClick: () => void
}) => {
  const { data: detail } = useAdDetail(car.name)

  const normalize = (src: string) =>
    src.startsWith("http") ? src : `${BASE_URL}${src}`

  const attachments = detail?.attachments ?? []

  const exterior = attachments
    .filter((a) => a.image_type?.toLowerCase() === "exterior" && a.image)
    .map((a) => normalize(a.image))

  const interior = attachments
    .filter((a) => a.image_type?.toLowerCase() === "interior" && a.image)
    .map((a) => normalize(a.image))

  const imageSrc = exterior[0] ?? interior[0] ?? car.images?.[0] ?? null

  return (
    <div
      className="relative w-full h-full rounded-[20px] overflow-hidden cursor-pointer group"
      onClick={onClick}
    >
      <CarImage
        src={imageSrc}
        alt={`${car.year} ${car.make} ${car.model}`}
        iconClassName="h-20 w-20"
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
      <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-3">
        <p className="text-sm font-medium text-white">
          {[car.year, car.make, car.model, car.variant].filter(Boolean).join(" ")}
        </p>
        {car.price != null && (
          <p className="text-[#FC7844] text-sm font-medium whitespace-nowrap">
            {car.price.toLocaleString("fr-FR")}¥
          </p>
        )}
      </div>
    </div>
  )
}

// ─── Grid thumbnail (exterior-first image) ───────────────────
// Now fully fluid (aspect-square) so it works inside a responsive grid
// at every breakpoint, instead of a fixed 209x209 box.
const RecentlyViewedThumb = ({
  car,
  onClick,
}: {
  car: Ad
  onClick: () => void
}) => {
  const { data: detail } = useAdDetail(car.name)

  const normalize = (src: string) =>
    src.startsWith("http") ? src : `${BASE_URL}${src}`

  const attachments = detail?.attachments ?? []

  const exterior = attachments
    .filter((a) => a.image_type?.toLowerCase() === "exterior" && a.image)
    .map((a) => normalize(a.image))

  const interior = attachments
    .filter((a) => a.image_type?.toLowerCase() === "interior" && a.image)
    .map((a) => normalize(a.image))

  const imageSrc = exterior[0] ?? interior[0] ?? car.images?.[0] ?? null

  return (
    <div className="flex flex-col cursor-pointer group lg:h-full lg:min-h-0" onClick={onClick}>
      <div className="relative w-full aspect-square lg:aspect-auto lg:flex-1 lg:min-h-0 rounded-xl md:rounded-[20px] overflow-hidden bg-[#545457] shrink-0 lg:shrink">
        {imageSrc ? (
          <img
            src={imageSrc}
            alt={`${car.year} ${car.make} ${car.model}`}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <CarImage src={null} alt="" iconClassName="h-12 w-12" className="h-full w-full" />
        )}
      </div>
      <div className="flex flex-col gap-1 md:gap-1.5 mt-1.5 md:mt-2.5">
        <p className="text-[11px] md:text-[13px] font-medium text-white leading-snug truncate">
          {[car.year, car.make, car.model].filter(Boolean).join("  ")}
        </p>
        <p className="text-[11px] md:text-[13px] text-white leading-snug truncate">
          {car.variant ?? <span className="opacity-0">—</span>}
        </p>
        <p className="text-[11px] md:text-[13px] text-[#FC7844] font-bold leading-snug">
          {car.price != null
            ? `${car.price.toLocaleString("fr-FR")}¥`
            : <span className="opacity-0">—</span>}
        </p>
      </div>
    </div>
  )
}

// ─── Empty slot (no car) ──────────────────────────────────────
const RecentlyViewedEmptySlot = () => (
  <div className="flex flex-col lg:h-full lg:min-h-0">
    <div className="relative w-full aspect-square lg:aspect-auto lg:flex-1 lg:min-h-0 rounded-xl md:rounded-[20px] overflow-hidden bg-[#545457] shrink-0 lg:shrink">
      <div className="flex flex-col items-center justify-center h-full gap-1 md:gap-2 p-1">
        <PlaceholderIcon />
        <FallbackIcon />
        <p className="text-[#7A7A7A] text-[10px] md:text-xs font-medium text-center leading-tight">
          Your recently
          <br />
          viewed
        </p>
      </div>
    </div>
    <div className="flex flex-col gap-1 md:gap-1.5 mt-1.5 md:mt-2.5">
      <SkeletonBar width="w-3/4" />
      <SkeletonBar width="w-1/2" />
      <SkeletonBar width="w-2/5" />
    </div>
  </div>
)

// Shared responsive size classes for the "featured card" column, reused by
// the real featured card, its empty-state placeholder, and the loading
// skeleton, so all three stay in sync. The layout only switches to the
// featured-card-plus-grid arrangement at `lg` (1024px) — below that it's
// the same simple 3-col grid as mobile (see the `lg:hidden` grid further
// down), which is what actually fits a 768-1023px tablet.
const FEATURED_WRAPPER_CLASS = "hidden lg:block shrink-0 w-[300px] xl:w-[420px] dwide:w-[44%] h-full"
const SECTION_HEIGHT_CLASS = "flex flex-col lg:flex-row gap-6 lg:h-[620px] xl:h-[760px] dwide:h-[898px]"

export function RecentlyViewedSection() {
  const navigate = useNavigate()
  const adIds = useRecentlyWatched((s) => s.adIds)
  const { user, isAuthenticated } = useAuthStore()
  const isBuyer = !!user?.roles?.includes("Buyer")
  const [showAuthDialog, setShowAuthDialog] = useState(false)

  const { data: cars = [], isLoading } = useQuery({
    queryKey: ["recentlyWatched", adIds],
    queryFn: () => getAdsByIds(adIds),
    enabled: adIds.length > 0,
    staleTime: 1000 * 60 * 5,
  })

  const isEmpty = adIds.length === 0 || (!isLoading && cars.length === 0)

  const handleViewAll = () => {
    if (!isAuthenticated || !isBuyer) {
      setShowAuthDialog(true)
      return
    }
    navigate("/buyer/recently-viewed-cars")
  }

  const renderContent = () => {
    // Mobile + tablet (below lg): no featured card — just up to 6 cars
    // total, straight from the top of the list, in the same 3-col grid
    // used on mobile. This now covers 768-1023px too (was previously
    // gated behind `md:hidden`, which handed off to the featured-card
    // layout too early for a tablet to actually fit it).
    const mobileSlots: (Ad | null)[] = isEmpty
      ? Array(6).fill(null)
      : [...cars.slice(0, 6), ...Array(Math.max(0, 6 - cars.length)).fill(null)]

    // Desktop (lg+): first car becomes the big featured card, next 6 fill the grid.
    const visibleCarsDesktop = isEmpty ? [] : cars.slice(0, 7)
    const [featured, ...rest] = visibleCarsDesktop
    const desktopRestSlots: (Ad | null)[] = isEmpty
      ? Array(6).fill(null)
      : [...rest, ...Array(Math.max(0, 6 - rest.length)).fill(null)]

    return (
      <div className={SECTION_HEIGHT_CLASS}>
        {/* ── Featured (left) — hidden below lg per design ── */}
        <div className={FEATURED_WRAPPER_CLASS}>
          {isEmpty || !featured ? (
            <div className="relative w-full h-full rounded-[20px] overflow-hidden bg-[#545457]">
              <div className="flex flex-col items-center justify-center h-full">
                <PlaceholderIcon />
                <FallbackIcon />
                <p className="text-[#7A7A7A] text-sm font-medium text-center leading-snug mt-3">
                  Your recently
                  <br />
                  viewed
                </p>
              </div>
              <div className="absolute bottom-5 left-5 right-5 flex gap-2.5">
                <div className="flex-1 h-[21px] rounded-[5px] bg-[#3e3e41]" />
                <div className="w-[90px] h-[21px] rounded-[5px] bg-[#3e3e41]" />
              </div>
            </div>
          ) : (
            <RecentlyViewedFeatured
              car={featured}
              onClick={() => navigate(`/cars/${featured.name}`)}
            />
          )}
        </div>

        {/* ── Grid (right on desktop, full-width on mobile/tablet) ── */}
        <div className="flex flex-col flex-1 min-w-0 lg:h-full">
          <div className="shrink-0 mb-4 md:mb-6">
            <h2 className="text-white font-bold tracking-tight text-2xl sm:text-3xl md:text-[50px] leading-tight">
              Recently viewed vehicle
            </h2>
            <p className="mt-1 text-xs md:text-sm text-gray-500">Nisl tempor velit sed</p>
          </div>

          {/* Mobile + tablet grid: only 6 cars, no featured card.
              Was `md:hidden`, now `lg:hidden` so tablet gets this simple
              grid instead of being squeezed next to a 642px card. */}
          <div className="grid grid-cols-3 gap-3 lg:hidden">
            {mobileSlots.slice(0, 6).map((car, i) =>
              car ? (
                <RecentlyViewedThumb
                  key={car.name}
                  car={car}
                  onClick={() => navigate(`/cars/${car.name}`)}
                />
              ) : (
                <RecentlyViewedEmptySlot key={i} />
              )
            )}
          </div>

          {/* Desktop grid: 6 cars beside the featured card — was
              `hidden md:grid`, now `hidden lg:grid`. */}
          <div className="hidden lg:grid grid-cols-3 grid-rows-[repeat(2,minmax(0,1fr))] gap-4 flex-1 min-h-0">
            {desktopRestSlots.slice(0, 6).map((car, i) =>
              car ? (
                <RecentlyViewedThumb
                  key={car.name}
                  car={car}
                  onClick={() => navigate(`/cars/${car.name}`)}
                />
              ) : (
                <RecentlyViewedEmptySlot key={i} />
              )
            )}
          </div>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <section className="bg-[#1a1a1c] py-8 md:py-14 px-4">
        <div className="max-w-none mx-auto lg:w-[76%]">
          <div className={SECTION_HEIGHT_CLASS}>
            <div className={`${FEATURED_WRAPPER_CLASS} rounded-[20px] bg-[#545457] animate-pulse`} />
            <div className="flex flex-col flex-1 min-w-0 lg:h-full">
              <div className="shrink-0 mb-4 md:mb-6">
                <div className="h-8 md:h-14 w-56 md:w-96 rounded bg-[#545457] animate-pulse mb-2" />
                <div className="h-3 w-32 rounded bg-[#3e3e41] animate-pulse" />
              </div>
              <div className="grid grid-cols-3 lg:grid-rows-[repeat(2,minmax(0,1fr))] gap-3 lg:gap-4 flex-1 min-h-0">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="flex flex-col lg:h-full lg:min-h-0">
                    <div className="w-full aspect-square lg:aspect-auto lg:flex-1 lg:min-h-0 rounded-xl md:rounded-[20px] bg-[#545457] animate-pulse shrink-0 lg:shrink" />
                    <div className="flex flex-col gap-1 md:gap-1.5 mt-1.5 md:mt-2.5">
                      <SkeletonBar width="w-3/4" />
                      <SkeletonBar width="w-1/2" />
                      <SkeletonBar width="w-2/5" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-center mt-8 md:mt-12">
            <div className="w-[159px] h-[44px] rounded-[10px] bg-[#545457] animate-pulse" />
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="bg-[#1a1a1c] py-8 md:py-14 px-4">
      <div className="max-w-none mx-auto lg:w-[76%]">
        {renderContent()}
        <ViewAllButton onClick={handleViewAll} />
      </div>

      {/* Login/Register prompt for guests and non-Buyer roles */}
      {showAuthDialog && (
        <div
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 backdrop-blur-md"
          onClick={() => setShowAuthDialog(false)}
        >
          <div
            className="relative grid w-full max-w-[900px] md:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowAuthDialog(false)}
              className="absolute text-lg text-black top-4 right-4 hover:text-gray-700 transition-colors z-10"
              aria-label="Close dialog"
            >
              ✕
            </button>
            <AuthDialog onClose={() => setShowAuthDialog(false)} />
          </div>
        </div>
      )}
    </section>
  )
}


// ─── Buy A Car Online Section ─────────────────────────────────
export function BuyACarOnlineSection() {
  const navigate = useNavigate()
  const { data: homePageContent } = useHomePageContent()
  const buyCarHeading = stripHtml(homePageContent?.buy_car_heading)
  const buyCarContent = stripHtml(homePageContent?.buy_car_content)

  return (
    <section className="bg-[#212123] px-4 py-12 md:py-20">
      <div className="max-w-4xl mx-auto text-center">
        <h2 className="text-white font-bold leading-tight text-2xl sm:text-3xl md:text-[50px]">
          {buyCarHeading || "Buy a car online"}
        </h2>

        <p className="mx-auto mt-4 md:mt-6 max-w-4xl text-sm md:text-[18px] leading-relaxed text-[#A3A3AA]">
          {buyCarContent || `At Cars on Ship, we make it easy to connect with trusted sellers offering
          quality vehicles imported directly from Japan. Browse a wide selection of
          cars online, compare options, and communicate with sellers, all from the
          comfort of your home. Whether you're looking for a reliable family car, a
          fuel-efficient commuter, or your dream vehicle, our platform helps you
          discover imported Japanese cars with confidence. Start your search today and
          find the right car at the right price through our growing network of verified
          sellers.`}
        </p>

        <div className="flex justify-center mt-6 md:mt-8">
          <button
            onClick={() => navigate("/cars")}
            className="inline-flex items-stretch bg-[#FC7844] rounded-[7px] p-[6px] gap-[6px] shadow-lg group"
          >
            <span className="bg-[#212123] text-white font-medium px-4 py-2 text-sm flex items-center rounded-[7px]">
              Search a Car
            </span>
            <span className="group-hover:bg-[#e86a35] flex items-center justify-center px-[14px] rounded-[7px] transition-colors">
              <ArrowRight className="w-[18px] h-[18px] text-black" strokeWidth={2.5} />
            </span>
          </button>
        </div>
      </div>
    </section>
  )
}


// ─── Testimonials ─────────────────────────────────────────────
// Backed by the "Testimonial" doctype — just a `user` Link field and a
// `testimonial` text field. Name/avatar are pulled off the linked User
// via Frappe's dot-notation fields (a single JOIN-style list fetch
// rather than one request per testimonial, since there can be hundreds
// of these).
interface TestimonialRecord {
  name: string
  user: string
  testimonial: string
  full_name?: string | null
  user_image?: string | null
}

async function fetchTestimonials(): Promise<TestimonialRecord[]> {
  const url = new URL(`/api/resource/Testimonial`, BASE_URL)
  url.searchParams.append("fields", JSON.stringify([
    "name", "user", "testimonial", "user.full_name as full_name", "user.user_image as user_image",
  ]))
  // Qualified with the table name — the dot-notation fields above (pulling
  // full_name/user_image off the linked User) make Frappe JOIN in tabUser,
  // which also has its own `creation` column, so a bare "creation desc"
  // is ambiguous once that JOIN is in the query (1052 from MySQL).
  url.searchParams.append("order_by", "`tabTestimonial`.creation desc")
  // Not "3 max" — there can be hundreds of these, so fetch all of them.
  url.searchParams.append("limit_page_length", "0")

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })
  if (!res.ok) throw new Error("Failed to load testimonials")
  const json = await res.json()
  return json?.data ?? []
}

function useTestimonials() {
  return useQuery({
    queryKey: ["testimonials"],
    queryFn: fetchTestimonials,
    staleTime: 1000 * 60 * 5,
  })
}

// Same "initials from name" fallback used elsewhere in the app (e.g.
// SellerMessages.tsx) — shown when the linked User has no user_image.
function avatarInitials(name: string): string {
  return name.split(" ").filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 2) || "?"
}

function toAbsoluteAvatar(path?: string | null): string | null {
  if (!path) return null
  return path.startsWith("http") ? path : `${BASE_URL}${path}`
}

const FLOATING_AVATARS: {
  src: string
  size: number
  top: string
  left?: string
  right?: string
}[] = [
  { src: "https://i.pravatar.cc/100?img=13", size: 68, top: "16%",  left: "12%" },
  { src: "https://i.pravatar.cc/100?img=45", size: 60, top: "34%",  left: "21%" },
  { src: "https://i.pravatar.cc/100?img=20", size: 44, top: "58%",  left: "24%" },
  { src: "https://i.pravatar.cc/100?img=31", size: 50, top: "72%",  left: "12%" },
  { src: "https://i.pravatar.cc/100?img=47", size: 46, top: "16%",  right: "14%" },
  { src: "https://i.pravatar.cc/100?img=14", size: 40, top: "30%",  right: "24%" },
  { src: "https://i.pravatar.cc/100?img=32", size: 80, top: "44%",  right: "13%" },
  { src: "https://i.pravatar.cc/100?img=15", size: 64, top: "70%",  right: "18%" },
]

export function TestimonialsSection() {
  const { data: testimonials = [], isLoading } = useTestimonials()
  const [current, setCurrent] = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const total = testimonials.length

  const resetInterval = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (total <= 1) return
    intervalRef.current = setInterval(() => {
      setCurrent((prev) => (prev + 1) % total)
    }, SLIDE_INTERVAL_MS)
  }, [total])

  useEffect(() => {
    resetInterval()
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [resetInterval])

  // Clamp whenever the list shrinks/refetches so `current` never points
  // past the end (e.g. a testimonial gets removed while this is open).
  const safeCurrent = total > 0 ? Math.min(current, total - 1) : 0
  const t = testimonials[safeCurrent]

  const goPrev = () => { setCurrent((safeCurrent - 1 + total) % total); resetInterval() }
  const goNext = () => { setCurrent((safeCurrent + 1) % total); resetInterval() }

  // Nothing to show yet (still loading, or the doctype is empty) — the
  // rest of the page works fine without this section, so just skip it
  // rather than showing a broken/empty card.
  if (isLoading || !t) return null

  const displayName = t.full_name || t.user
  const avatarUrl = toAbsoluteAvatar(t.user_image)

  return (
    <section className="relative px-4 py-12 md:py-24 overflow-hidden bg-white">
      <div className="absolute inset-0 bg-white/70" />

      {FLOATING_AVATARS.map((a, i) => (
        <img
          key={i}
          src={a.src}
          alt=""
          aria-hidden="true"
          className="absolute z-10 hidden object-cover rounded-full shadow-md ring-2 ring-white md:block"
          style={{
            width: a.size,
            height: a.size,
            top: a.top,
            left: a.left,
            right: a.right,
          }}
        />
      ))}

      <div className="relative z-20 max-w-5xl mx-auto">
        <div className="text-center">
          <h2 className="text-[#212123] text-xl sm:text-2xl md:text-3xl font-bold uppercase tracking-wide">
            What Our Customers Say
          </h2>
          <p className="mt-1 text-xs md:text-sm text-gray-400">
            (as at {new Date().toLocaleDateString("en-GB")}{" "}
            {new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })})
          </p>
        </div>

        <div className="relative max-w-xl mx-auto mt-6 md:mt-8 bg-white border border-gray-200 shadow-sm rounded-2xl px-5 sm:px-8 md:px-12 py-8 md:py-10">
          <div className="flex justify-center -mt-2 mb-6">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                className="object-cover w-20 h-20 md:w-24 md:h-24 rounded-full ring-2 ring-gray-100"
              />
            ) : (
              <div className="flex items-center justify-center w-20 h-20 md:w-24 md:h-24 rounded-full ring-2 ring-gray-100 bg-[#FC7844] text-white text-2xl md:text-3xl font-semibold">
                {avatarInitials(displayName)}
              </div>
            )}
          </div>

          <div className="relative px-4">
            <span
              className="absolute -left-1 -top-3 text-[#FC7844] text-4xl md:text-5xl leading-none select-none"
              style={{ fontFamily: "Georgia, serif" }}
            >
              ❝
            </span>
            <p className="text-sm leading-relaxed text-center text-gray-600">
              {t.testimonial}
            </p>
            <span
              className="absolute -right-1 -bottom-6 text-[#FC7844] text-4xl md:text-5xl leading-none select-none"
              style={{ fontFamily: "Georgia, serif" }}
            >
              ❞
            </span>
          </div>

          <div className="mt-10 text-center">
            <p className="text-[#212123] font-bold text-base">{displayName}</p>
          </div>
        </div>

        {/* Prev/Next arrows rather than one dot per testimonial — this
            list can run into the hundreds, so a dot per record (the old
            3-testimonial design) doesn't scale. */}
        {total > 1 && (
          <div className="flex items-center justify-center gap-4 mt-6 md:mt-8">
            <button
              onClick={goPrev}
              aria-label="Previous testimonial"
              className="flex items-center justify-center w-8 h-8 text-gray-500 transition-colors bg-white border border-gray-200 rounded-full hover:border-[#FC7844] hover:text-[#FC7844]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs text-gray-400">
              {safeCurrent + 1} / {total}
            </span>
            <button
              onClick={goNext}
              aria-label="Next testimonial"
              className="flex items-center justify-center w-8 h-8 text-gray-500 transition-colors bg-white border border-gray-200 rounded-full hover:border-[#FC7844] hover:text-[#FC7844]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

// ─── Global Arrival ───────────────────────────────────────────
// Ads by destination: the Country filter uses the Ad doctype's `to_country`
// (never from_country). Country / Make / Model / Expected Arrival live in a
// "Filters" dropdown and only apply when Search is pressed.
const GLOBAL_ARRIVAL_COUNTS = [3, 6, 12]

interface GlobalArrivalFilters {
  country: string
  make: string
  model: string
  arrival: string
}

const EMPTY_ARRIVAL_FILTERS: GlobalArrivalFilters = { country: "", make: "", model: "", arrival: "" }

// Until the visitor picks a country themselves, the filter follows the country
// they're browsing from.
const AUTO_COUNTRY = "__auto__"
// Starts on the visitor's own country (from the browser's location), so they see
// ads coming to them; falls back to "All" if it isn't a destination country.
const INITIAL_ARRIVAL_FILTERS: GlobalArrivalFilters = { ...EMPTY_ARRIVAL_FILTERS, country: AUTO_COUNTRY }

const ARRIVAL_OPTIONS = [
  { value: "today", label: "Arriving Today" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "week", label: "This Week" },
  { value: "next-week", label: "Next Week" },
  { value: "next-month", label: "Next Month" },
]

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

// A day `n` calendar days after the given day (a plain 24-hour step would drift across a clock change).
const addDays = (day: number, n: number) => {
  const d = new Date(day)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime()
}

// The arrival choices, as an inclusive range of days counted from today (the viewer's local day):
// "This Week" on the 12th means the 12th to the 19th.
const ARRIVAL_DAYS: Record<string, [number, number]> = {
  today: [0, 0],
  tomorrow: [1, 1],
  week: [0, 7],
  "next-week": [8, 14],
  "next-month": [15, 45],
}

function arrivalRange(key: string): [number, number] | null {
  const days = ARRIVAL_DAYS[key]
  if (!days) return null
  const today = dayStart(new Date())
  return [addDays(today, days[0]), addDays(today, days[1])]
}

// An ad's ETA is one of the ETA records ("1–3 Days", "1 Week", "2 Weeks", "1 Month", "2–3 Months"): how long
// after the ad was posted the car arrives. Returns that as [fewest, most] days, or null when it can't be read.
function etaDays(eta: string | undefined): [number, number] | null {
  const m = /(\d+)\s*(?:[\u2013\u2014-]\s*(\d+))?\s*(day|week|month)/i.exec(eta ?? "")
  if (!m) return null
  const unit = { day: 1, week: 7, month: 30 }[m[3].toLowerCase() as "day" | "week" | "month"]
  const from = Number(m[1])
  const to = m[2] ? Number(m[2]) : from
  return [from * unit, to * unit]
}

// Does the ad arrive within the chosen range? An ad posted on the 12th with "1–3 Days" arrives between the 13th
// and the 15th, so it is not arriving today (the 12th) but it is arriving this week (the 12th to the 19th).
function arrivesIn(ad: { eta?: string; creation?: string }, key: string): boolean {
  const range = arrivalRange(key)
  if (!range) return true
  const days = etaDays(ad.eta)
  const [y, m, d] = (ad.creation ?? "").slice(0, 10).split("-").map(Number)
  if (!days || !y || !m || !d) return false
  const posted = new Date(y, m - 1, d).getTime()
  return addDays(posted, days[0]) <= range[1] && addDays(posted, days[1]) >= range[0]
}

interface PanelOption {
  value: string
  label: string
  hint?: string
}

function PanelDropdown({
  value,
  onChange,
  options,
  placeholder,
  tone,
  searchable = false,
  clearable = false,
}: {
  value: string
  onChange: (v: string) => void
  options: PanelOption[]
  placeholder: string
  tone: "white" | "soft"
  /** Shows a search box at the top of the list. */
  searchable?: boolean
  /** Shows an x on the box while something is selected, to cancel the selection. */
  clearable?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const ref = useRef<HTMLDivElement>(null)
  const selected = options.find((o) => o.value === value)
  const shownOptions = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options

  useEffect(() => {
    if (!open) return
    setQuery("")
    const handler = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex h-[46px] w-full items-center justify-between gap-3 rounded-[9px] border px-3 text-left text-[14px] text-[#212123] ${
          tone === "white" ? "border-[#D8D8D8] bg-white" : "border-[#E4E4E4] bg-[#F4F4F4]"
        }`}
      >
        <span className={`truncate ${selected ? "" : "text-[#656565]"}`}>{selected?.label ?? placeholder}</span>
        <span className={`flex shrink-0 items-center gap-2 ${clearable && selected ? "pr-6" : ""}`}>
          {selected?.hint && <span className="text-[13px] text-[#8B8B93]">{selected.hint}</span>}
          <ChevronDown className={`h-4 w-4 text-[#656565] transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {clearable && selected && (
        <button
          type="button"
          aria-label="Clear selection"
          onClick={() => { onChange(""); setOpen(false) }}
          className="absolute right-9 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[#656565] hover:bg-[#EDEEF0]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-[12px] border border-[#EDEDED] bg-white shadow-[0_10px_30px_rgba(0,0,0,0.15)]">
        {searchable && (
          <div className="p-1.5 pb-0">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search..."
              className="h-[38px] w-full rounded-[8px] border border-[#D8D8D8] bg-white px-3 text-[14px] text-[#212123] outline-none focus:border-[#F0652E]"
            />
          </div>
        )}
        <ul className="max-h-64 overflow-y-auto p-1.5">
          {shownOptions.map((o, i) => (
            <li key={o.value} className={i > 0 ? "border-t border-[#E4E4E4]" : ""}>
              <button
                type="button"
                onClick={() => { onChange(o.value); setOpen(false) }}
                className={`flex w-full items-center justify-between gap-3 rounded-[8px] px-3.5 py-2.5 text-left text-[14px] text-[#212123] hover:bg-[#EDEEF0] ${
                  o.value === value ? "bg-[#EDEEF0]" : ""
                }`}
              >
                <span>{o.label}</span>
                {o.hint && <span className="text-[13px] text-[#8B8B93]">{o.hint}</span>}
              </button>
            </li>
          ))}
          {shownOptions.length === 0 && <li className="px-3.5 py-2.5 text-[14px] text-[#8B8B93]">No results</li>}
        </ul>
        </div>
      )}
    </div>
  )
}

export function GlobalArrivalSection() {
  const navigate = useNavigate()
  const [count, setCount] = useState(GLOBAL_ARRIVAL_COUNTS[0])
  // Arrival Calendar dropdown — keeps only the cars arriving in the chosen range.
  const [calendar, setCalendar] = useState("")
  const [panelOpen, setPanelOpen] = useState(false)
  const [draft, setDraft] = useState<GlobalArrivalFilters>(INITIAL_ARRIVAL_FILTERS)
  const [applied, setApplied] = useState<GlobalArrivalFilters>(INITIAL_ARRIVAL_FILTERS)
  const panelRef = useRef<HTMLDivElement>(null)

  const { data: countries = [] } = useCountries()
  const { country: myCountry, ready: countryReady } = useMyCountry()
  const { data: makes } = useMakes()
  const { data: models } = useModels(draft.make)
  const { data: allAds = [] } = useAllAds()

  useEffect(() => {
    if (!panelOpen) return
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (panelRef.current?.contains(target)) return
      // Make/Model options render in a portal on <body>, outside the panel —
      // picking one must not count as an outside click.
      if (document.getElementById("searchable-select-portal")?.contains(target)) return
      setPanelOpen(false)
    }
    // Capture phase: the select removes its option list as soon as one is
    // picked (during React's own mousedown handling), so by the time a normal
    // bubbling listener runs the clicked option is already gone from the page
    // and would look like an outside click.
    document.addEventListener("mousedown", handler, true)
    return () => document.removeEventListener("mousedown", handler, true)
  }, [panelOpen])

  // The visitor's own country (the profile's when signed in, else where they are browsing from), if it is one of ours.
  const defaultCountry = myCountry ?? ""
  const eff: GlobalArrivalFilters = {
    ...applied,
    country: applied.country === AUTO_COUNTRY ? defaultCountry : applied.country,
  }
  // Wait for detection so the list doesn't flash "All" before the country lands.
  const ready = applied.country === AUTO_COUNTRY ? countryReady : true

  const adsFilters = {
    ...(eff.country ? { toCountry: eff.country } : {}),
    ...(eff.make ? { make: eff.make } : {}),
    ...(eff.model ? { model: eff.model } : {}),
  }
  const { data: ads, isLoading, isError } = useQuery({
    queryKey: ["ads", adsFilters],
    queryFn: () => getAds(adsFilters),
    enabled: ready,
    staleTime: 1000 * 60 * 5,
  })

  const loadingAds = !ready || isLoading

  const matching = (ads ?? []).filter((a) => (!eff.arrival || arrivesIn(a, eff.arrival)) && (!calendar || arrivesIn(a, calendar)))
  const visibleAds = matching.slice(0, count)

  const comingTo = (country: string) =>
    allAds.filter((a) => !country || a.to_country === country).length
  const countHint = (country: string) => `${comingTo(country).toLocaleString()} vehicles coming`

  const countryOptions: PanelOption[] = [
    { value: "", label: "All", hint: countHint("") },
    ...countries.map((c) => ({ value: c.name, label: c.name, hint: countHint(c.name) })),
  ]

  const priorityMakeOptions = PRIORITY_MAKES.flatMap((name) => {
    const match = (makes ?? []).find((m: Make) => m.name.toLowerCase() === name.toLowerCase())
    return match ? [{ value: match.name, label: match.name }] : []
  })
  const makeOptions = [...priorityMakeOptions, ...(makes ?? []).map((m: Make) => ({ value: m.name, label: m.name }))]
  const modelOptions = (models ?? []).map((m: Model) => ({ value: m.name, label: m.name }))

  const applyFilters = () => {
    setApplied(draft)
    setPanelOpen(false)
  }
  const clearFilters = () => {
    setDraft(EMPTY_ARRIVAL_FILTERS)
    setApplied(EMPTY_ARRIVAL_FILTERS)
    setPanelOpen(false)
  }

  const labelClass = "mb-1.5 block text-[15px] text-[#212123]"

  return (
    <section className="bg-white py-8 md:py-14 px-4">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <div className="mb-6 md:mb-8 text-center">
          <h2 className="text-[#212123] text-xl sm:text-2xl md:text-3xl font-bold uppercase tracking-wide">
            Global Arrival
          </h2>
        </div>

        {/* Filters dropdown — centred; closed, it just shows the chosen country */}
        <div ref={panelRef} className="relative mx-auto mb-8 w-full max-w-[430px] md:mb-10">
          <button
            type="button"
            aria-expanded={panelOpen}
            onClick={() => { setDraft(eff); setPanelOpen((o) => !o) }}
            className={`flex h-[52px] w-full items-center justify-between gap-3 rounded-[14px] border bg-white px-5 text-left text-[14px] text-[#212123] ${
              panelOpen ? "border-[#F0652E]" : "border-[#D8D8D8]"
            }`}
          >
            <span className="truncate">{eff.country || "All"}</span>
            <ChevronDown className={`h-5 w-5 shrink-0 text-[#212123] transition-transform ${panelOpen ? "rotate-180" : ""}`} />
          </button>

          {panelOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-2 rounded-[16px] border border-gray-100 bg-white p-4 shadow-[0_10px_40px_rgba(0,0,0,0.18)]">
              <div className="rounded-[12px] bg-[#EDEEF0] p-4">
                <label className={labelClass}>Country</label>
                <PanelDropdown
                  tone="white"
                  searchable
                  value={draft.country === AUTO_COUNTRY ? defaultCountry : draft.country}
                  onChange={(v) => setDraft((d) => ({ ...d, country: v }))}
                  options={countryOptions}
                  placeholder="All"
                />
              </div>

              <div className="mt-5 space-y-4 px-1">
                <div>
                  <label className={labelClass}>Make</label>
                  <SearchableSelectField
                    variant="panel"
                    value={draft.make}
                    onChange={(v) => setDraft((d) => ({ ...d, make: v, model: "" }))}
                    placeholder="All"
                    allLabel="All"
                    options={makeOptions}
                    separatorAfterIndex={priorityMakeOptions.length}
                  />
                </div>
                <div>
                  <label className={labelClass}>Model</label>
                  <SearchableSelectField
                    variant="panel"
                    value={draft.model}
                    onChange={(v) => setDraft((d) => ({ ...d, model: v }))}
                    placeholder="All"
                    allLabel="All"
                    options={modelOptions}
                    disabled={!draft.make}
                  />
                </div>
                <div>
                  <label className={labelClass}>Expected Arrival</label>
                  <PanelDropdown
                    tone="soft"
                    value={draft.arrival}
                    onChange={(v) => setDraft((d) => ({ ...d, arrival: d.arrival === v ? "" : v }))}
                    options={ARRIVAL_OPTIONS}
                    placeholder="Select arrival"
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-3 px-1">
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-sm text-[#656565] hover:text-[#212123]"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={applyFilters}
                  className="flex h-[44px] items-center gap-2 rounded-[8px] bg-[#F0652E] px-6 text-[16px] font-semibold text-white transition-colors hover:bg-[#d9561f]"
                >
                  <Search className="h-4 w-4" />
                  Search
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="mb-5 flex items-center justify-between gap-3 md:mb-6">
          <div className="flex items-center gap-1">
            <div className="mr-1 flex h-8 w-8 items-center justify-center text-gray-400">
              <svg viewBox="0 0 16 16" fill="none" className="h-5 w-5">
                <rect x="1" y="1" width="6" height="6" rx="1" fill="currentColor" />
                <rect x="9" y="1" width="6" height="6" rx="1" fill="currentColor" />
                <rect x="1" y="9" width="6" height="6" rx="1" fill="currentColor" />
                <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" />
              </svg>
            </div>
            {GLOBAL_ARRIVAL_COUNTS.map((n) => (
              <button
                key={n}
                onClick={() => setCount(n)}
                className={`h-7 w-7 rounded-sm text-sm font-semibold transition-all duration-150 md:text-base ${
                  count === n ? "bg-[#F0652E] font-bold text-white" : "text-gray-500 hover:text-[#212123]"
                }`}
              >
                {String(n).padStart(2, "0")}
              </button>
            ))}
          </div>

          <div className="w-[190px] shrink-0">
            <PanelDropdown
              tone="white"
              value={calendar}
              onChange={(v) => setCalendar((c) => (c === v ? "" : v))}
              options={ARRIVAL_OPTIONS}
              placeholder="Arrival Calendar"
              clearable
            />
          </div>
        </div>

        {loadingAds && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-64 rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        )}
        {isError && (
          <p className="py-10 text-center text-red-500">Failed to load cars. Please try again.</p>
        )}
        {!loadingAds && !isError && visibleAds.length === 0 && (
          <p className="py-10 text-center text-gray-500">No cars match these filters yet.</p>
        )}
        {!loadingAds && !isError && visibleAds.length > 0 && (
          <div className="grid gap-4 md:gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {visibleAds.map((car) => (
              <AppHomeCarCard key={car.name} car={car} />
            ))}
          </div>
        )}

        <ViewAllButton
          onClick={() =>
            navigate("/cars", {
              state: {
                ...(eff.country ? { toCountry: eff.country } : {}),
                ...(eff.make ? { make: eff.make } : {}),
                ...(eff.model ? { model: eff.model } : {}),
              },
            })
          }
        />
      </div>
    </section>
  )
}

// ─── Most Watched ─────────────────────────────────────────────
// Top viewed ads in a horizontal scroller: 10 up front, 10 more each time
// the scroll reaches the end, 30 in total — then it stops loading.
const MOST_WATCHED_PAGE_SIZE = 10
const MOST_WATCHED_MAX_PAGES = 3

export function MostWatchedSection() {
  const navigate = useNavigate()
  const scrollerRef = useRef<HTMLDivElement>(null)

  const { country: myCountry, ready: countryReady } = useMyCountry()
  const { data, isLoading: loadingAds, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ["most-watched-ads", myCountry],
    queryFn: ({ pageParam }) => getMostWatchedAds(pageParam, MOST_WATCHED_PAGE_SIZE, myCountry),
    enabled: countryReady,
    initialPageParam: 0,
    // Ads come most viewed first, so once a page reaches ads nobody has viewed
    // there is nothing more worth loading.
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === MOST_WATCHED_PAGE_SIZE &&
      lastPage.every((a) => (a.views ?? 0) > 0) &&
      allPages.length < MOST_WATCHED_MAX_PAGES
        ? allPages.length * MOST_WATCHED_PAGE_SIZE
        : undefined,
    staleTime: 1000 * 60 * 5,
  })

  const isLoading = loadingAds || !countryReady

  // A view landing between two page fetches can shift the order and repeat
  // an ad across pages, so de-duplicate by name. Ads with no views aren't "watched".
  const ads = Array.from(new Map((data?.pages.flat() ?? []).filter((a) => (a.views ?? 0) > 0).map((a) => [a.name, a])).values())

  const loadMoreIfAtEnd = () => {
    const el = scrollerRef.current
    if (!el || !hasNextPage || isFetchingNextPage) return
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 240) fetchNextPage()
  }

  const scrollByPage = (dir: 1 | -1) => {
    const el = scrollerRef.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" })
  }

  return (
    <section className="bg-white py-8 md:py-14 px-4">
      <div className="mx-auto max-w-none lg:w-[76%]">
        <div className="mb-6 md:mb-8 text-center">
          <h2 className="text-[#212123] text-xl sm:text-2xl md:text-3xl font-bold uppercase tracking-wide">
            Most Watched
          </h2>
        </div>

        {isError && (
          <p className="py-10 text-center text-red-500">Failed to load cars. Please try again.</p>
        )}
        {!isLoading && !isError && ads.length === 0 && (
          <p className="py-10 text-center text-gray-500">No cars to show yet.</p>
        )}

        {(isLoading || ads.length > 0) && (
          <div className="relative">
            <button
              type="button"
              onClick={() => scrollByPage(-1)}
              aria-label="Scroll left"
              className="hidden md:flex absolute -left-4 top-1/2 z-10 -translate-y-1/2 items-center justify-center w-9 h-9 rounded-full bg-white border border-gray-200 shadow-md text-[#212123] hover:border-[#F0652E] hover:text-[#F0652E] transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => scrollByPage(1)}
              aria-label="Scroll right"
              className="hidden md:flex absolute -right-4 top-1/2 z-10 -translate-y-1/2 items-center justify-center w-9 h-9 rounded-full bg-white border border-gray-200 shadow-md text-[#212123] hover:border-[#F0652E] hover:text-[#F0652E] transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <div
              ref={scrollerRef}
              onScroll={loadMoreIfAtEnd}
              className="flex gap-4 md:gap-5 overflow-x-auto pb-2 snap-x snap-proximity [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {ads.map((car) => (
                <div key={car.name} className="snap-start shrink-0 w-[290px] sm:w-[330px] lg:w-[360px]">
                  <AppHomeCarCard car={car} />
                </div>
              ))}
              {(isLoading || isFetchingNextPage) &&
                [...Array(3)].map((_, i) => (
                  <div
                    key={`sk-${i}`}
                    className="shrink-0 w-[290px] sm:w-[330px] lg:w-[360px] h-[480px] rounded-[18px] bg-gray-100 animate-pulse"
                  />
                ))}
            </div>
          </div>
        )}

        <ViewAllButton onClick={() => navigate("/cars")} />
      </div>
    </section>
  )
}

// ─── Main AppHome ─────────────────────────────────────────────
export default function AppHome() {
  useEffect(() => {
    document.documentElement.classList.add("no-scrollbar")
    return () => document.documentElement.classList.remove("no-scrollbar")
  }, [])

  return (
    <main className="bg-gray-50 min-h-screen">
      <HeroSection />
      <CarsSection />
      <RecentlyViewedSection />
      <GlobalArrivalSection />
      <SearchByMakerSection />
      <BuyACarOnlineSection />
      <MostWatchedSection />
      <TestimonialsSection />
    </main>
  );
}