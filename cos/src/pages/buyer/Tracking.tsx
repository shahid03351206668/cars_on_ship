import {
//   Search,
//   MessageSquare,
//   Bell,
//   LayoutDashboard,
  Car,
//   Tag,
//   MessageCircle,
//   FileQuestion,
  Navigation,
//   Eye,
//   Heart,
//   ChevronDown,
  Anchor,
  Truck,
  FileCheck,
  CheckCircle2,
  Compass,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────
interface TrackingDetails {
  carName: string
  importer: string
  dealId: string
  price: string
  mileage: string
  year: string
  engine: string
  imageUrl: string
  documents: { title: string; url: string }[]
  expectedArrival: { day: string; month: string; year: string }
  shipment: {
    shipName: string
    currentLocation: string
    originPort: string
    estimatedArrivalDate: string
  }
}

interface OtherTrackingItem {
  id: string
  carName: string
  status: string
  price: string
  imageUrl: string
}

// ─── Placeholder data ─────────────────────────────────────────────────────────
// No real tracking records are wired up yet, so every field shows "-" and the
// photos are an empty-car placeholder.
const EMPTY = "-"

const MOCK_TRACKING_DATA: TrackingDetails = {
  carName: EMPTY,
  importer: EMPTY,
  dealId: EMPTY,
  price: EMPTY,
  mileage: EMPTY,
  year: EMPTY,
  engine: EMPTY,
  imageUrl: "",
  documents: [],
  expectedArrival: { day: EMPTY, month: EMPTY, year: EMPTY },
  shipment: {
    shipName: EMPTY,
    currentLocation: EMPTY,
    originPort: EMPTY,
    estimatedArrivalDate: EMPTY,
  },
}

const MOCK_OTHER_LIST: OtherTrackingItem[] = Array.from({ length: 3 }, (_, i) => ({
  id: String(i),
  carName: EMPTY,
  status: EMPTY,
  price: EMPTY,
  imageUrl: "",
}))

// ─── Sub-Components ───────────────────────────────────────────────────────────

// function Sidebar() { ... }
// function Header() { ... }

function TrackingProgress() {
  const steps = [
    { label: 'On Ship', icon: Anchor, completed: true, active: true },
    { label: 'Arrived', icon: Truck, completed: false, active: false },
    { label: 'In Clearance', icon: FileCheck, completed: false, active: false },
    { label: 'Delivered', icon: CheckCircle2, completed: false, active: false },
  ]

  return (
    <div className="relative py-8 px-2 sm:px-4 overflow-x-auto">
      {/* Horizontal Line */}
      <div className="absolute top-10 left-8 right-8 sm:left-12 sm:right-12 h-0.5 bg-gray-200" />

      {/* Active Line Segment */}
      <div className="absolute top-10 left-8 sm:left-12 w-0 h-0.5 bg-[#FC7844]" />

      <div className="relative flex justify-between items-center max-w-2xl mx-auto min-w-[280px]">
        {/* Car Icon Positioned above the step */}
        <div className="absolute -top-6 left-[6%] -translate-x-1/2 bg-white p-1 rounded-full border border-gray-200 shadow-sm">
          <Car className="w-4 h-4 sm:w-5 sm:h-5 text-gray-700" />
        </div>

        {steps.map((step, idx) => (
          <div key={step.label} className="flex flex-col items-center group">
            <div
              className={`w-3.5 h-3.5 rounded-full z-10 flex items-center justify-center ${
                idx === 0
                  ? 'bg-[#FC7844] ring-4 ring-orange-100'
                  : idx === 3
                  ? 'bg-green-500'
                  : 'bg-cyan-400'
              }`}
            >
              {idx === 0 && <Compass className="w-2.5 h-2.5 text-white" />}
            </div>
            <span
              className={`text-[10px] sm:text-xs mt-3 font-semibold text-center ${
                step.active ? 'text-[#FC7844]' : 'text-gray-400'
              }`}
            >
              {step.label}
            </span>
            <div className="mt-1 text-gray-300">
              <step.icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TrackingPage() {
  const data = MOCK_TRACKING_DATA

  return (
    <div className="flex bg-[#f8f9fa] min-h-screen font-sans">
      {/* <Sidebar /> */}

      <main className="mx-auto w-full max-w-none flex-1 overflow-y-auto">
        {/* <Header /> */}

        <div className="grid grid-cols-12 gap-4 sm:gap-6">
          {/* Main Left Content Area */}
          <div className="col-span-12 lg:col-span-8 space-y-4 sm:space-y-6">
            {/* Top Cards Section: Vehicle Info & Expected Arrival */}
            <div className="grid grid-cols-12 gap-4 sm:gap-6">
              {/* Car Info Card */}
              <div className="col-span-12 sm:col-span-12 md:col-span-8 bg-white p-3 sm:p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col xs:flex-row gap-4">
                <div className="w-full xs:w-44 h-40 xs:h-32 bg-gray-100 rounded-xl overflow-hidden shrink-0">
                  {data.imageUrl ? (
                    <img src={data.imageUrl} alt={data.carName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Car className="h-14 w-14 text-gray-300" strokeWidth={1.25} />
                    </div>
                  )}
                </div>
                <div className="flex-1 flex flex-col justify-between space-y-2 xs:space-y-0">
                  <div>
                    <h2 className="text-xs sm:text-sm font-bold text-gray-900 tracking-wide">
                      {data.carName}
                    </h2>
                    <p className="text-[10px] sm:text-[11px] text-gray-500 mt-0.5">
                      Importer: <span className="text-gray-700">{data.importer}</span>
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-gray-500">
                      Deal ID: <span className="text-gray-700">{data.dealId}</span>
                    </p>
                  </div>

                  <div className="text-sm sm:text-base font-bold text-[#FC7844]">{data.price}</div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] text-gray-500">
                    <span className="bg-gray-100 px-2 py-0.5 rounded-md text-black">{data.mileage}</span>
                    <span className="bg-gray-100 px-2 py-0.5 rounded-md text-black">{data.year}</span>
                    <span className="bg-gray-100 px-2 py-0.5 rounded-md text-black">{data.engine}</span>
                  </div>
                </div>
              </div>

              {/* Documents Card */}
              <div className="col-span-12 sm:col-span-12 md:col-span-4 bg-white p-3 sm:p-4 rounded-2xl border border-gray-100 shadow-sm">
                <h3 className="text-xs font-bold text-gray-900 mb-3">Documents</h3>
                {data.documents.length === 0 && <p className="text-xs text-gray-500">{EMPTY}</p>}
                <ul className="space-y-1.5 text-xs">
                  {data.documents.map((doc) => (
                    <li key={doc.title}>
                      <a
                        href={doc.url}
                        className="text-[#FC7844] hover:underline font-medium text-[11px]"
                      >
                        {doc.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tracking Steps Timeline */}
            <div className="bg-white p-3 sm:p-5 rounded-2xl border border-gray-100 shadow-sm">
              <h3 className="text-xs sm:text-sm font-bold text-gray-900 mb-2">Tracking Steps</h3>
              <TrackingProgress />

              {/* Shipment Details Box */}
              <div className="p-3 sm:p-4 rounded-xl mt-4 grid grid-cols-1 sm:grid-cols-2 gap-y-2 text-xs" style={{ backgroundColor: "#F5F5F5" }}>
                <div className="col-span-1 sm:col-span-2 text-xs sm:text-sm font-bold text-gray-900 mb-1">
                  Shipment tracking
                </div>

                <div className="grid grid-cols-2 sm:contents gap-x-2">
                  <div className="text-gray-500 font-medium">Ship Name:</div>
                  <div className="text-gray-900 font-bold break-words">{data.shipment.shipName}</div>
                </div>

                <div className="grid grid-cols-2 sm:contents gap-x-2">
                  <div className="text-gray-500 font-medium">Current Location:</div>
                  <div className="text-gray-900 font-bold">{data.shipment.currentLocation}</div>
                </div>

                <div className="grid grid-cols-2 sm:contents gap-x-2">
                  <div className="text-gray-500 font-medium">Origin Port:</div>
                  <div className="text-gray-900 font-bold">{data.shipment.originPort}</div>
                </div>

                <div className="grid grid-cols-2 sm:contents gap-x-2">
                  <div className="text-gray-500 font-medium">Estimated Arrival Date:</div>
                  <div className="text-gray-900 font-bold">{data.shipment.estimatedArrivalDate}</div>
                </div>
              </div>
            </div>

            {/* Track on Map Card */}
            <div className="bg-white p-3 sm:p-5 rounded-2xl border border-gray-100 shadow-sm">
              <h3 className="text-xs sm:text-sm font-bold text-gray-900 mb-3">Track on map</h3>
              <div className="relative w-full h-44 sm:h-56 rounded-xl overflow-hidden bg-[#e5eef4]">
                {/* Map Graphics Visual */}
                <img
                  src="https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?auto=format&fit=crop&w=1000&q=80"
                  alt="Shipment Route Map"
                  className="w-full h-full object-cover opacity-80"
                />

                {/* Overlay Floating Track Button */}
                <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                  <button className="bg-[#FC7844] hover:bg-[#e04e1d] text-white font-semibold px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl shadow-md transition flex items-center gap-2 text-xs sm:text-sm">
                    <Navigation className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                    Track now
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column Area */}
          <div className="col-span-12 lg:col-span-4 space-y-4 sm:space-y-6">
            {/* Expected Arrival Block */}
            <div className="bg-white p-3 sm:p-5 rounded-2xl border border-gray-100 shadow-sm">
              <h3 className="text-xs sm:text-sm font-bold text-gray-900 mb-4">Expected arrival</h3>
              <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
                <div className="bg-[#f8f9fa] py-3 sm:py-4 rounded-xl">
                  <span className="block text-base sm:text-xl font-bold text-gray-900">
                    {data.expectedArrival.day}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-gray-400 mt-1 block" style={{ backgroundColor: "#F4F4F4" }}>Date</span>
                </div>
                <div className="bg-[#f8f9fa] py-3 sm:py-4 rounded-xl">
                  <span className="block text-base sm:text-xl font-bold text-gray-900">
                    {data.expectedArrival.month}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-gray-400 mt-1 block" style={{ backgroundColor: "#F4F4F4" }}>Month</span>
                </div>
                <div className="bg-[#f8f9fa] py-3 sm:py-4 rounded-xl">
                  <span className="block text-base sm:text-xl font-bold text-gray-900">
                    {data.expectedArrival.year}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-gray-400 mt-1 block" style={{ backgroundColor: "#F4F4F4" }}>year</span>
                </div>
              </div>
            </div>

            {/* Other Tracking List */}
            <div className="bg-white p-3 sm:p-5 rounded-2xl border border-gray-100 shadow-sm">
              <h3 className="text-xs sm:text-sm font-bold text-gray-900 mb-4">Other tracking list</h3>
              <div className="space-y-3">
                {MOCK_OTHER_LIST.map((item, index) => (
                  <div
                    key={index}
                    className="flex items-center gap-2.5 sm:gap-3 p-2 bg-gray-50 rounded-xl transition cursor-pointer" style={{ backgroundColor: "#D8D8D8" }}
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.carName}
                        className="w-14 h-10 sm:w-16 sm:h-12 object-cover rounded-lg shrink-0 bg-gray-100"
                      />
                    ) : (
                      <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg bg-gray-100 sm:h-12 sm:w-16">
                        <Car className="h-6 w-6 text-gray-300" strokeWidth={1.5} />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h4 className="text-[10px] sm:text-[11px] font-bold text-gray-800 leading-tight truncate">
                        {item.carName}
                      </h4>
                      <p className="text-[9px] sm:text-[10px] text-gray-400 mt-0.5">
                        Status:{' '}
                        <span className="text-green-500 font-semibold">{item.status}</span>
                      </p>
                    </div>
                    <div className="text-[11px] sm:text-xs font-bold text-[#FC7844] shrink-0">
                      {item.price}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}