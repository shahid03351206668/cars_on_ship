import { Fragment } from "react"
import { Anchor, CircleCheck, ClipboardList, Compass, Download, Heart, Plane, Ship, Truck } from "lucide-react"
import CarImage from "@/components/ui/CarImage"

// No shipment tracking is recorded yet, so every field shows "-", like the Seller and Buyer tracking pages. It fills in once tracking is recorded.
const EMPTY = "-"
type Doc = { name: string; size: string; type: string }
const TRACKING: {
  title: string
  importer: string
  dealId: string
  price: string
  chips: string[]
  documents: Doc[]
  arrival: { days: string; hours: string; date: string; month: string; year: string }
  step: number
  shipment: string[][]
  others: { title: string; status: string; price: string }[]
} = {
  title: EMPTY,
  importer: EMPTY,
  dealId: EMPTY,
  price: EMPTY,
  chips: [EMPTY, EMPTY, EMPTY],
  documents: [],
  arrival: { days: EMPTY, hours: EMPTY, date: EMPTY, month: EMPTY, year: EMPTY },
  step: -1, // no step is current yet
  shipment: [
    ["Ship Name:", EMPTY],
    ["Current Location:", EMPTY],
    ["Origin Port:", EMPTY],
    ["Estimated Arrival Date:", EMPTY],
  ],
  others: Array.from({ length: 3 }, () => ({ title: EMPTY, status: EMPTY, price: EMPTY })),
}

// Where each step's dot sits along the line (% of the line's width), as drawn in the design.
const STEPS = [
  { label: "On Ship", icon: Ship, dot: "bg-[#f0652e]", at: 3 },
  { label: "Arrived", icon: Truck, dot: "bg-[#0a84ff]", at: 32.4 },
  { label: "In Clearance", icon: ClipboardList, dot: "bg-[#00c0e0]", at: 64.8 },
  { label: "Delivered", icon: CircleCheck, dot: "bg-[#34c759]", at: 96.5 },
]

const TITLE = "text-[18px] font-medium leading-[24px] text-[#212123]"

// ── Car card (with its Documents) ────────────────────────────────────────
function DocRow({ doc, tone }: { doc: (typeof TRACKING.documents)[number]; tone: "plain" | "white" | "soft" }) {
  const white = tone === "white"
  return (
    <li
      className={`flex items-center gap-[12px] pl-[8px] pr-[22px] ${white ? "mt-[10px] h-[46px] rounded-[10px] bg-white" : tone === "soft" ? "mt-[6px] h-[52px] bg-white/[0.07]" : "h-[46px]"}`}
    >
      <span className={`flex h-[32px] w-[30px] shrink-0 items-center justify-center rounded-[5px] text-[9px] font-semibold text-white ${doc.type === "pdf" ? "bg-[#d9366b]" : "bg-[#3d8bff]"}`}>
        {doc.type}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[14px] font-medium leading-[18px] ${white ? "text-[#212123]" : "text-white"}`}>{doc.name}</span>
        <span className={`block text-[12px] leading-[16px] ${white ? "text-[#767676]" : "text-white/70"}`}>{doc.size}</span>
      </span>
      <Download className={`size-[18px] shrink-0 ${white ? "text-[#9898a2]" : "text-white/70"}`} strokeWidth={1.6} />
    </li>
  )
}

function CarCard() {
  const [first, second, third] = TRACKING.documents
  return (
    <section className="flex flex-col gap-[24px] rounded-[14px] bg-white p-[11px] lg:flex-row lg:items-stretch">
      <div className="relative mx-auto w-full max-w-[360px] shrink-0 lg:mx-0 lg:h-[220px] lg:w-[225px] lg:max-w-none">
        <div className="flex aspect-[225/220] w-full items-center justify-center rounded-[10px] bg-[#e6e6e6]">
          <CarImage src={null} className="size-full rounded-[10px]" iconClassName="h-16 w-16" />
        </div>
        <button
          type="button"
          aria-label="Add to favourites"
          className="absolute right-[16px] top-[16px] flex size-[44px] items-center justify-center rounded-[8px] bg-[#d2d2d2] hover:bg-[#c8c8c8]"
        >
          <Heart className="size-[24px] text-[#212123]" strokeWidth={1.7} />
        </button>
      </div>

      <div className="min-w-0 flex-1 pt-[12px]">
        <h2 className="text-[18px] font-medium leading-[22px] text-[#212123]">{TRACKING.title}</h2>
        <p className="mt-[6px] text-[14px] leading-[20px] text-[#212123]">
          <b className="font-semibold">Importer:</b> {TRACKING.importer}
        </p>
        <p className="mt-[4px] text-[14px] leading-[20px] text-[#212123]">
          <b className="font-semibold">Deal ID:</b> {TRACKING.dealId}
        </p>
        <p className="mt-[2px] text-[24px] font-medium leading-[32px] text-[#f0652e]">{TRACKING.price}</p>
        <div className="mt-[8px] flex flex-wrap gap-[8px]">
          {TRACKING.chips.map((c) => (
            <span key={c} className="flex h-[30px] items-center whitespace-nowrap rounded-[6px] bg-[#f1f1f1] px-[12px] text-[13px] text-[#212123]">
              {c}
            </span>
          ))}
        </div>
      </div>

      <div className="shrink-0 rounded-[11px] bg-[#27346b] pb-[11px] text-white lg:h-[220px] lg:w-[290px]">
        <h2 className="px-[18px] pt-[10px] text-[18px] font-medium leading-[24px]">Documents</h2>
        {first ? (
          <ul className="mx-[16px] mt-[8px]">
            <DocRow doc={first} tone="plain" />
            {second && <DocRow doc={second} tone="white" />}
            {third && <DocRow doc={third} tone="soft" />}
          </ul>
        ) : (
          <p className="mx-[18px] mt-[12px] text-[14px] text-white/70">{EMPTY}</p>
        )}
      </div>
    </section>
  )
}

// ── Expected arrival ─────────────────────────────────────────────────────
function ExpectedArrival() {
  const a = TRACKING.arrival
  // Five boxes of the same size, evenly spread over the card: days and hours, then date, month and year.
  const box = "flex h-[64px] w-full items-center justify-center rounded-[8px] bg-[#f3f3f3] font-semibold leading-none text-[#212123] sm:h-[64px]"
  const label = "mt-[12px] text-center text-[13px] leading-[17px] text-[#212123] sm:text-[13px]"
  const parts: [string, string, boolean][] = [
    [a.days, "Days", true],
    [a.hours, "Hours", true],
    [a.date, "Date", false],
    [a.month, "Month", false],
    [a.year, "Year", false],
  ]
  return (
    <section className="flex min-h-[240px] flex-col rounded-[14px] bg-white px-4 pb-[20px] pt-[24px] sm:px-[22px]">
      <h2 className={TITLE}>Expected arrival</h2>
      <div className="my-auto grid grid-cols-[repeat(2,minmax(0,1fr))_1px_repeat(3,minmax(0,1fr))] gap-x-[8px] pt-[24px] sm:gap-x-[10px]">
        {parts.map(([value, name, big], i) => (
          <Fragment key={name}>
            {i === 2 && <span className="w-px self-stretch bg-[#d8d8d8]" aria-hidden />}
            <div className="min-w-0">
              <span className={`${box} ${big ? "text-[22px] sm:text-[30px]" : "text-[16px] sm:text-[20px]"}`}>{value}</span>
              <p className={label}>{name}</p>
            </div>
          </Fragment>
        ))}
      </div>
    </section>
  )
}

// ── Tracking steps ───────────────────────────────────────────────────────
function Steps() {
  const active = TRACKING.step
  return (
    <section className="rounded-[14px] bg-white px-4 pb-[20px] pt-[24px] sm:px-[27px]">
      <h2 className={TITLE}>Tracking Steps</h2>

      {/* Phones: the same four steps as a simple list (the line below needs more width). */}
      <ol className="mt-5 flex flex-col gap-3 sm:hidden">
        {STEPS.map((s, i) => (
          <li key={s.label} className={`flex items-center gap-3 text-[16px] ${i === active ? "font-semibold text-[#f0652e]" : "text-[#9898a2]"}`}>
            <span className={`size-[12px] shrink-0 rounded-full ${s.dot}`} />
            <s.icon className={`size-[22px] ${i === active ? "text-[#212123]" : "text-[#b4b4bb]"}`} strokeWidth={1.5} />
            {s.label}
          </li>
        ))}
      </ol>

      <div className="mx-[84px] mt-[62px] hidden sm:block">
        <div className="relative h-[24px]">
          <span className="absolute inset-y-[10px] left-[3%] right-[3.5%] rounded-full bg-[#efefef]" />
          <span className="absolute left-[3%] top-[9px] h-[5px] w-[13%] rounded-full bg-[#5a5a60]" />
          <svg viewBox="0 0 90 30" className="absolute -top-[27px] left-[4.5%] h-[32px] w-[96px] text-[#8c8c8c]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
            <path d="M3 24v-5c0-2 2-3 6-4l13-2c5-5 9-8 17-8h10c8 0 14 4 18 9l14 3c3 1 5 2 5 5v2h-5M3 24h8M27 24h38" />
            <circle cx="19" cy="24" r="6" />
            <circle cx="19" cy="24" r="2.4" />
            <circle cx="73" cy="24" r="6" />
            <circle cx="73" cy="24" r="2.4" />
            <path d="M31 14c4-4 8-6 14-6h6v7H31zM57 9c5 0 8 2 11 6H57z" />
          </svg>
          <Compass className="absolute -left-[13px] -top-[1px] size-[26px] text-[#9b9b9b]" strokeWidth={1.3} />
          <Anchor className="absolute -right-[13px] -top-[1px] size-[26px] text-[#9b9b9b]" strokeWidth={1.3} />
          {STEPS.map((s) => (
            <span key={s.label} className={`absolute top-[4px] size-[16px] -translate-x-1/2 rounded-full ${s.dot}`} style={{ left: `${s.at}%` }} />
          ))}
        </div>
        <div className="relative mt-[34px] h-[70px]">
          {STEPS.map((s, i) => (
            <div
              key={s.label}
              className={`absolute top-0 flex -translate-x-1/2 flex-col items-center gap-[14px] whitespace-nowrap text-[16px] leading-[22px] ${i === active ? "font-semibold text-[#f0652e]" : "text-[#9898a2]"}`}
              style={{ left: `${s.at}%` }}
            >
              {s.label}
              <s.icon className={`size-[26px] ${i === active ? "text-[#212123]" : "text-[#b4b4bb]"}`} strokeWidth={1.5} />
            </div>
          ))}
        </div>
      </div>

      <div className="relative mt-[14px] rounded-[12px] bg-[#f4f4f4] px-4 sm:px-[24px] pb-[26px] pt-[24px]">
        <span className="absolute -top-[9px] left-[10.5%] hidden h-[10px] w-[33px] -translate-x-1/2 bg-[#f4f4f4] sm:block [clip-path:polygon(0_100%,50%_0,100%_100%)]" />
        <h3 className="text-[16px] font-medium leading-[22px] text-[#212123]">Shipment tracking</h3>
        <dl className="mt-[14px] grid grid-cols-1 gap-y-[2px] text-[15px] sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:gap-y-[4px] sm:text-[14px] [&_dd]:mb-2 sm:[&_dd]:mb-0 leading-[24px] text-[#212123]">
          {TRACKING.shipment.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>{k}</dt>
              <dd className="font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

// ── Map ──────────────────────────────────────────────────────────────────
// A drawn stand-in for the map: the route from Japan to Karachi Port. A real map comes with live tracking.
function TrackOnMap() {
  const labels: [string, number, number][] = [
    ["Tajikistan", 140, 60],
    ["Afghanistan", 40, 150],
    ["Pakistan", 120, 190],
    ["India", 250, 290],
    ["Nepal", 360, 225],
    ["Bhutan", 460, 215],
    ["Bangladesh", 440, 280],
    ["Myanmar (Burma)", 500, 315],
    ["North Korea", 800, 18],
    ["South Korea", 840, 58],
    ["Taiwan", 905, 270],
    ["Philippine Sea", 940, 320],
  ]
  return (
    <section className="rounded-[14px] bg-white px-[20px] pb-[20px] pt-[26px]">
      <h2 className={`${TITLE} px-[7px]`}>Track on map</h2>
      <div className="relative mt-[22px] overflow-hidden rounded-[14px] bg-[#a9e0f0]">
        <svg viewBox="0 0 1074 336" className="block h-[336px] w-full" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Route from Japan to Karachi Port">
          <path d="M0 0H900L880 60L840 130L790 195L720 245L640 262L560 262L440 300L380 336H170L150 285L100 250L0 230Z" fill="#e9efe4" />
          <path d="M260 70C340 50 470 60 560 40C660 20 760 40 800 90C850 150 800 200 720 215C640 225 560 215 470 230C380 245 300 270 250 225C210 190 200 100 260 70Z" fill="#dfe9d7" opacity=".7" />
          <path d="M990 330C1010 290 1030 250 1030 210C1030 170 1010 130 1010 90C1010 50 1030 20 1050 0H1074V120C1070 190 1050 260 1000 336Z" fill="#e9efe4" />
          <path d="M60 270C260 190 520 130 760 95C860 80 930 70 983 63" fill="none" stroke="#a899f0" strokeWidth="9" strokeLinecap="round" opacity=".5" />
          <path d="M60 270C260 190 520 130 760 95C860 80 930 70 983 63" fill="none" stroke="#7b61e8" strokeWidth="3" strokeLinecap="round" />
          <path d="M60 270C80 240 100 215 85 185C70 160 95 140 108 115C120 90 100 50 118 0" fill="none" stroke="#7b61e8" strokeWidth="9" strokeLinecap="round" opacity=".85" />
          <path d="M983 63C1000 40 1015 20 1040 0" fill="none" stroke="#7b61e8" strokeWidth="9" strokeLinecap="round" opacity=".85" />
          <circle cx="60" cy="270" r="9" fill="#fff" stroke="#767676" strokeWidth="3" />
          <circle cx="118" cy="30" r="12" fill="#a78bfa" />
          <path d="M983 63c-14 0-22-10-22-21 0-12 10-22 22-22s22 10 22 22c0 11-8 21-22 21z" fill="#ea6a5f" />
          <circle cx="983" cy="42" r="7" fill="#9c2b24" />
          <g fill="#6f7782" fontSize="15" fontFamily="sans-serif" fontWeight="600">
            {labels.map(([t, x, y]) => (
              <text key={t} x={x} y={y}>{t}</text>
            ))}
            <text x="925" y="95" fontSize="17" fontWeight="500">Japan</text>
            <text x="68" y="296" fontSize="17" fontWeight="500" fill="#4a4a50">Karachi Port</text>
            <text x="150" y="35" fontSize="15" fill="#7b61e8">Ak-Saray Palace</text>
          </g>
        </svg>
        <span className="absolute left-[53%] top-[34%] flex items-center gap-[8px] rounded-[4px] border border-[#d9d9d9] bg-white/95 px-[12px] py-[6px] text-[15px] text-[#5a5a60] shadow-sm">
          <Plane className="size-[18px]" /> 11 hr 30 min
        </span>
      </div>
    </section>
  )
}

// ── Other tracking list ──────────────────────────────────────────────────
function OtherList() {
  return (
    <section className="rounded-[14px] bg-white px-3 pb-[18px] pt-[18px] sm:px-[18px]">
      <h2 className={TITLE}>Other tracking list</h2>
      <div className="mt-[12px] space-y-[12px]">
        {TRACKING.others.map((o, i) => (
          <div key={i} className="flex min-h-[110px] items-start gap-3 rounded-[8px] border border-[#dcdcdc] p-[10px] pl-[12px] sm:gap-[14px]">
            <span className="flex size-[80px] shrink-0 items-center justify-center rounded-[8px] bg-[#e8e8e8] sm:size-[90px]">
              <CarImage src={null} className="size-full rounded-[8px]" iconClassName="h-9 w-9" />
            </span>
            <span className="flex min-h-[90px] min-w-0 flex-1 flex-col pr-[7px]">
              <span className="mt-[1px] block max-w-[230px] text-[16px] font-medium leading-[22px] text-[#212123]">{o.title}</span>
              <span className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pb-[4px]">
                <span className="text-[13px] leading-[20px] text-[#212123]">
                  Status: <span className="text-[#34c759]">{o.status}</span>
                </span>
                <span className="text-[18px] font-medium leading-[28px] text-[#f0652e] sm:text-[22px]">{o.price}</span>
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function AuctionTracking() {
  return (
    <div className="space-y-[12px]">
      <h1 className="text-[18px] font-medium leading-[22px] text-[#212123]">My Tracking's</h1>
      <div className="grid items-start gap-[12px] xl:grid-cols-[minmax(0,1115fr)_minmax(0,506fr)]">
        <div className="min-w-0 space-y-[12px]">
          <CarCard />
          <Steps />
          <TrackOnMap />
        </div>
        <div className="min-w-0 space-y-[12px]">
          <ExpectedArrival />
          <OtherList />
        </div>
      </div>
    </div>
  )
}
