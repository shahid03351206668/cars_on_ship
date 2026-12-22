// BuyerCarDetail.tsx
import { exteriorFirstUrls } from "../../lib/orderPhotos"
import AuctionReportDialog from '../../components/AuctionReportDialog'
import ETAIcon from "../../assets/icons/ETA.png"
import verifiedCar from "@/assets/auction/verified-car.svg"
import unverifiedCar from "@/assets/auction/unverified-car.svg"
import { useParams, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useState, useEffect, useRef } from 'react'
import {
  Calendar,
  Clock,
  Users,
  AlertCircle,
  Phone,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Settings2,
  CheckCircle2,
  Shield,
  AlertTriangle,
  Gavel,
  Eye,
  Download,
} from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ImageGallery from '../../components/ui/ImageGallery'
import RequestCallBackButton from '../../components/ui/RequestCallBack'
import ImporterInformationCard from '../../components/ImporterInformationCard'
import AdQuestionsSection from '../../components/AdQuestionsSection'
import FeaturesCard from '../../components/FeaturesCard'
import { useAdDetail, createOffer, getExistingOffer, cancelOffer, useBuyerDistance, useFaqs } from '../../hooks/useVehicles'
import { useRecentlyWatched } from '../../store/useRecentlyWatched'
import { getOrCreateChatRoom } from '../../api/useChat'
import { BASE_URL, getCsrfToken, incrementAdView } from '../../api/vehicles'
import { zonedTimeToUtc, SYSTEM_TIMEZONE } from '../../lib/timezone'
import { useMoney, useViewerCurrency } from '../../lib/useMoney'
import { cleanAmount } from '../../lib/cleanAmount'


// ─── Types ────────────────────────────────────────────────────────────────────

// `member_since` used to live here, but the backend (get_seller_profile)
// never actually returns that field — it only sends `creation`. That made
// every "User since" line silently render "—" forever, with no visible
// error. Replaced with `creation`, which the API genuinely sends, and the
// display year is derived from it via getMemberSinceYear() below.
interface SellerProfile {
  name: string
  user: string
  full_name: string
  company?: string
  phone?: string
  whatsapp?: string
  website_url?: string
  image?: string
  location?: string
  distance?: string
  creation?: string
}

// Overview fields not yet on the shared Car/Ad type used by useAdDetail —
// accessed via this loose extension rather than widening that shared type.
interface OverviewExtraFields {
  range?: string | number
  warranty?: string
  engine_power?: string
  emission_class?: string
}

// ─── ERPNext-hosted overview icons ────────────────────────────────────────────
// These live as File attachments on the ERPNext site itself (uploaded via
// the Frappe file manager), served from {site}/files/{filename} — same
// BASE_URL already used for the API and for auction-report/image URLs.
function iconUrl(filename: string): string {
  return `${BASE_URL}/files/${filename}`
}



const MESSAGE_ICON_URL = iconUrl('MessageIcon.png')

function MessageIconImg({ className = "w-sm h-sm" }: { className?: string }) {
  return <img src={MESSAGE_ICON_URL} alt="" className={`${className} object-contain`} />
}

const OVERVIEW_ICONS = {
  mileage: 'MileageIcon.png',
  registration: 'RegistrationIcon.png',
  fuelType: 'FuelTypeIcon.png',
  range: 'RangeIcon.png',
  bodyType: 'BodyTypeIcon.png',
  gearbox: 'GearBoxIcon.png',
  doors: 'DoorsIcon.png',
  seats: 'SeatsIcon.png',
  bodyColor: 'BodyColorIcon.png',
  warranty: 'WarrantyIcon.png',
  // No ERPNext file uploaded yet for these two — swap in the real
  // filenames (e.g. 'EngineIcon.png', 'EmissionClassIcon.png') once
  // they're uploaded to the site's file manager.
  engine: 'EngineIcon.png',
  emissionClass: 'EmissionClassIcon.png',
} as const

function OverviewIcon({ src }: { src: string }) {
  return <img src={src} alt="" className="w-[24px] h-[24px] object-contain shrink-0" />
}

// ─── Utilities ────────────────────────────────────────────────────────────────

// existingOffer.creation is a naive "YYYY-MM-DD HH:mm:ss" string in the
// site's system timezone (Europe/London) — not UTC, not the viewer's own
// zone. zonedTimeToUtc resolves the real instant first (same fix as
// api/notifications.ts's formatNotificationTime and pages/saler/Offers.tsx),
// then these format it with no explicit timeZone — so the browser shows it
// in whatever zone the viewer's own device is actually set to.
function formatOfferDate(dateString: string): string {
  const d = zonedTimeToUtc(dateString, SYSTEM_TIMEZONE)
  if (!d) return '—'
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`
}

function formatOfferTime(dateString: string): string {
  const d = zonedTimeToUtc(dateString, SYSTEM_TIMEZONE)
  if (!d) return '—'
  return d
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(' ', '')
    .toLowerCase()
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`
}

function getDaysRemaining(eta: string): string {
  const etaDate = new Date(eta)
  const now = new Date()
  const diff = Math.ceil((etaDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  if (diff > 0) return `${diff} days left`
  if (diff === 0) return 'Today'
  return 'Arrived'
}

// Derives the display year for "User since <year>" from the seller
// profile's `creation` timestamp — the API doesn't send a dedicated
// member_since field, so this is the actual source of truth for it.
function getMemberSinceYear(creation?: string): string | null {
  if (!creation) return null
  const year = new Date(creation).getFullYear()
  return Number.isNaN(year) ? null : String(year)
}

function resolveFileUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  return new URL(path, BASE_URL).toString()
}

// File-extension detection drives whether "view" can render the file
// natively in a new tab (pdf/image/txt) or needs to go through a doc
// viewer (docx/xlsx/pptx — browsers can't render Office formats directly).



async function downloadAuctionReport(report?: string) {
  if (!report) {
    toast.error('No auction report available for this vehicle')
    return
  }
  const url = resolveFileUrl(report)
  const filename = report.split('/').pop() || 'auction-report'

  try {
    // The `download` attribute on <a> is silently ignored by browsers for
    // cross-origin links (this file lives on a different origin than the
    // frontend), so it was just opening the file instead of downloading it
    // — identical behavior to the eye/view button. Fetching as a blob
    // forces a real download regardless of origin.
    const res = await fetch(url, { credentials: 'include' })
    if (!res.ok) throw new Error('Failed to fetch file')
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(blobUrl)
  } catch (err) {
    console.error('Failed to download auction report:', err)
    toast.error('Failed to download report')
  }
}

function getCurrentUser(): string | undefined {
  const raw = localStorage.getItem('cos-auth')
  const parsed = raw ? JSON.parse(raw) : null
  const rawUser = parsed?.state?.user
  return typeof rawUser === 'string' ? rawUser : rawUser?.name
}


function useShouldHideMeetSeller(): boolean {
  const query = "(max-width: 1024px) and (max-height: 1366px)"

  const [hide, setHide] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false
  )

  useEffect(() => {
    const mq = window.matchMedia(query)
    const handler = () => setHide(mq.matches)
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [])

  return hide
}

// ─── Shared Icons ─────────────────────────────────────────────────────────────

// A contact way the seller switched off: the row stays, greyed, saying so.
function NotAvailable({ icon }: { icon: React.ReactNode }) {
  return (
    <div className="w-full flex items-center justify-center gap-2 border border-white/30 text-gray-500 text-sm sm:text-base xl:text-[24px] font-medium py-2.5 rounded-[7px] cursor-not-allowed">
      {icon} (not available)
    </div>
  )
}

function WhatsAppIcon({ size = 'w-[24px] h-[24px]' }: { size?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${size} fill-[#25D366]`} xmlns="http://www.w3.org/2000/svg">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.115.549 4.1 1.508 5.832L.057 23.885a.5.5 0 0 0 .611.612l6.098-1.465A11.955 11.955 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 0 1-5.006-1.369l-.36-.214-3.724.895.924-3.63-.234-.373A9.818 9.818 0 0 1 2.182 12C2.182 6.57 6.57 2.182 12 2.182c5.43 0 9.818 4.388 9.818 9.818 0 5.43-4.388 9.818-9.818 9.818z" />
    </svg>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function CarImagePlaceholder() {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-gray-100 rounded-[7px] text-gray-400 select-none">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 120 60"
        className="w-40 h-20 opacity-30"
        fill="currentColor"
      >
        <path d="M110 38H10a4 4 0 0 1-4-4v-4l10-14a6 6 0 0 1 5-2.5h58a6 6 0 0 1 5 2.5l10 14v4a4 4 0 0 1-4 4z" />
        <circle cx="28" cy="42" r="8" className="fill-gray-200" stroke="currentColor" strokeWidth="2" />
        <circle cx="92" cy="42" r="8" className="fill-gray-200" stroke="currentColor" strokeWidth="2" />
      </svg>
      <p className="mt-3 text-sm font-medium">No images available</p>
    </div>
  )
}

function OverviewItem({
  icon,
  label,
  value,
  highlight,
}: {
  icon: React.ReactNode
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div className="flex items-start gap-3 py-3">
      <div className="text-[#212123] text-sm font-semibold mt-0.5 shrink-0">{icon}</div>
      <div>
        <p className="text-sm font-semibold text-[#212123]">{label}</p>
        <p className={`text-xs mt-0.5 ${highlight ? 'text-[#FC7844]' : 'text-gray-400'}`}>
          {value || '—'}
        </p>
      </div>
    </div>
  )
}

function DescriptionSection({ description }: { description?: string }) {
  const [expanded, setExpanded] = useState(false)

  if (!description) return null

  const CHAR_LIMIT = 100
  const isLong = description.length > CHAR_LIMIT
  const displayText = expanded || !isLong
    ? description
    : `${description.slice(0, CHAR_LIMIT)}...`

  return (
    <div className="bg-white rounded-[7px] overflow-hidden">
      <div className="p-6">
        <h2 className="text-[24px] font-bold text-[#212123] uppercase tracking-wide font-['Barlow_Condensed',sans-serif] mb-4">
          Description
        </h2>
        <p className="text-sm leading-relaxed text-gray-600 whitespace-pre-line break-words">
          {displayText}
        </p>
      </div>

      {isLong && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="w-full flex items-center justify-center gap-1.5 py-3.5 border-t border-gray-200 text-sm text-gray-600 hover:text-[#FC7844] hover:bg-gray-50 transition-colors font-medium"
        >
          {expanded ? 'Read Less' : 'Read More'}
          <span className={`transition-transform duration-200 inline-block ${expanded ? 'rotate-180' : ''}`}>↓</span>
        </button>
      )}
    </div>
  )
}

function VehicleHistorySection({ role }: { role: 'Guest' | 'Buyer' }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const { data: faqs = [], isLoading } = useFaqs(role)
  const toggleItem = (i: number) => setOpenIndex((prev) => (prev === i ? null : i))

  return (
    <div className="bg-white rounded-[7px] overflow-hidden">
      <div className="p-6 pb-4">
        <h2 className="text-[24px] font-bold text-[#212123] uppercase tracking-wide font-['Barlow_Condensed',sans-serif] mb-5">
          This vehicle's history
        </h2>

        <div className="grid grid-cols-3 gap-4 mb-5">
          {[
            { icon: <Users className="w-[24px] h-[24px]" />, label: 'Owners', value: '1' },
            { icon: <Settings2 className="w-[24px] h-[24px]" />, label: 'Keys', value: 'Contact seller' },
            { icon: <Shield className="w-[24px] h-[24px]" />, label: 'Service history', value: 'Not due' },
          ].map(({ icon, label, value }) => (
            <div key={label} className="flex items-start gap-2">
              <div className="text-gray-400 mt-0.5 shrink-0">{icon}</div>
              <div>
                <p className="text-xs text-gray-500">{label}</p>
                <p className="text-sm font-semibold text-[#212123] mt-0.5">{value}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-100">
          <div>
            <p className="text-sm font-semibold text-[#212123]">Basic history check</p>
            <p className="text-xs text-gray-500 mt-0.5">5 checks passed</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#212123]">MOT Information</p>
            <p className="text-xs text-gray-500 mt-0.5">12 months MOT included</p>
          </div>
        </div>
      </div>

      <div className="border-t border-gray-100">
        {isLoading && (
          <div className="px-6 py-4 text-sm text-gray-400">Loading...</div>
        )}

        {!isLoading && faqs.length === 0 && (
          <div className="px-6 py-4 text-sm text-gray-400">No history checks available.</div>
        )}

        {faqs.map((item, i) => {
          const isOpen = openIndex === i
          return (
            <div key={item.name} className="border-b border-gray-100 last:border-0">
              <button
                onClick={() => toggleItem(i)}
                className="w-full flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-5 h-5 rounded-full border-2 border-[#FC7844] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-3 h-3 text-[#FC7844]" />
                  </div>
                  <span className="text-sm text-[#212123]">{item.question}</span>
                </div>
                <ChevronRight
                  className={`w-[24px] h-[24px] text-gray-400 transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-90' : ''}`}
                />
              </button>

              <div
                className={`grid transition-all duration-200 ease-in-out ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <p className="px-6 pb-4 pl-14 text-sm text-gray-600 whitespace-pre-line">
                    {item.answer}
                  </p>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// "Meet the seller" — phone link works the same way the sidebar's Contact
// Seller card does, and the Message button is now wired to the same
// handleMessageSeller() flow as the sidebar (previously it was a dead,
// permanently-disabled button with no onClick at all).
function MeetTheSellerSection({
  sellerProfile,
  onMessageClick,
  messagePending,
  showContactNumber,
  showMessage,
}: {
  sellerProfile?: SellerProfile
  onMessageClick: () => void
  messagePending: boolean
  // Per-ad toggles (Ad.contact_number / Ad.system_chat) — not a profile
  // setting, so these hide the option for THIS ad regardless of whether
  // the seller's profile actually has a phone number / chat enabled.
  showContactNumber: boolean
  showMessage: boolean
}) {
  const memberSinceYear = getMemberSinceYear(sellerProfile?.creation)

  return (
    <div className="bg-[#111113] rounded-[7px] p-6">
      <div className="flex flex-col sm:flex-row items-start justify-between gap-6 items-center">

        <div className="min-w-0">
          <h3 className="text-[30px] font-semibold text-white mb-5">Meet the seller</h3>
          <div className="space-y-4">
            <p className="text-[20px] text-gray-200">
              {sellerProfile?.full_name || '—'}
            </p>
            <p className="text-[20px] text-gray-200">
              {sellerProfile?.location
                ? `${sellerProfile.location}${sellerProfile.distance ? ` · ${sellerProfile.distance}` : ''}`
                : '—'}
            </p>
            <p className="text-[20px] text-gray-200">
              {memberSinceYear ? `User since ${memberSinceYear}` : '—'}
            </p>
          </div>
        </div>

        <div className="w-full sm:w-[300px] shrink-0 space-y-3">
          {showContactNumber && (
            sellerProfile?.phone ? (
              <a
                href={`tel:${sellerProfile.phone}`}
                className="w-full flex items-center justify-center gap-2 border-4 bg-[#212123] border-[#FC7844] text-white hover:bg-[#FC7844]/10 text-sm sm:text-base xl:text-[20px]  font-semibold py-3 rounded-[7px] transition-colors"
              >
                <Phone className="w-[18px] h-[18px]" /> {sellerProfile.phone}
              </a>
            ) : (
              <button
                disabled
                className="w-full flex items-center justify-center gap-2 border-2 border-[#FC7844]/40 text-gray-500 text-sm sm:text-base xl:text-[20px]  font-semibold py-3 rounded-[7px] cursor-not-allowed"
              >
                <Phone className="w-[18px] h-[18px]" /> No phone
              </button>
            )
          )}

          {showMessage && (
            <button
              onClick={onMessageClick}
              disabled={messagePending}
              className="w-full flex items-center justify-center gap-2 border border-white hover:border-gray-400 text-white hover:bg-white/5 text-sm sm:text-base xl:text-[20px]  font-semibold py-3 rounded-[7px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {messagePending ? (
                <Loader2 className="w-[18px] h-[18px] animate-spin" />
              ) : (
                <MessageIconImg className="w-6 h-6" />
              )}
              {messagePending ? 'Opening...' : 'Message'}
            </button>
          )}
        </div>

      </div>
    </div>
  )
}

// ── AuctionDetailCard ──────────────────────────────────────────────────────
// Text/icon sizes scale down below `xl` (where the sidebar is still full
// width, stacked above/below the main column, rather than squeezed into a
// narrow rail — see the page-level grid comment further down) and step up
// to the original fixed sizes at `xl` and above, where the sidebar finally
// has the room for them.
function AuctionDetailCard({ auctionReport, verified }: { auctionReport?: string; verified?: boolean }) {
  const hasReport = !!auctionReport
  const [showReport, setShowReport] = useState(false)

  return (
    <div className="bg-[#212123] rounded-[7px] p-6">
      <h3 className="text-[24px] xl:text-[24px] font-medium text-white mb-5 flex items-center gap-2">
        <Gavel className="w-5 h-5 xl:w-6 xl:h-6" /> Auction Detail
      </h3>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm xl:text-sm font-semibold text-white">Auction Report</span>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowReport(true)}
            disabled={!hasReport}
            title={hasReport ? 'View report' : 'No report available'}
            className="text-gray-300 hover:text-[#FC7844] disabled:text-gray-600 disabled:cursor-not-allowed transition-colors"
          >
            <Eye className="w-5 h-5 xl:w-6 xl:h-6" />
          </button>
          <button
            onClick={() => downloadAuctionReport(auctionReport)}
            disabled={!hasReport}
            title={hasReport ? 'Download report' : 'No report available'}
            className="text-gray-300 hover:text-[#FC7844] disabled:text-gray-600 disabled:cursor-not-allowed transition-colors"
          >
            <Download className="w-5 h-5 xl:w-6 xl:h-6" />
          </button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm xl:text-sm font-semibold text-white">Auction Report Status</span>
        <img src={verified ? verifiedCar : unverifiedCar} alt={verified ? "Verified car" : "Unverified car"} className="h-[40px] w-auto" />
      </div>
      {showReport && auctionReport && (
        <AuctionReportDialog report={auctionReport} onClose={() => setShowReport(false)} />
      )}
    </div>
  )
}

// ── ETA row — label/value pair used inside the ETA sidebar card ───────────
// Stacks label above value below `xl` (where longer values like port names
// have no room to sit inline next to their label without crowding), and
// sits side-by-side at `xl` and above where the sidebar has real width.
function EtaRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-0.5 xl:gap-2">
      <span className="text-sm xl:text-sm font-semibold text-white">{label}</span>
      <span className="text-sm xl:text-sm font-medium text-white xl:text-right break-words">{value}</span>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function BuyerCarDetail() {
  const money = useMoney()
  const { name } = useParams<{ name: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const hideMeetSeller = useShouldHideMeetSeller()

  const [offerPrice, setOfferPrice] = useState('')
  const [openingChat, setOpeningChat] = useState(false)

  const { data: car, isLoading, error } = useAdDetail(name || '')
  const carExtra = car as unknown as OverviewExtraFields | undefined

  const { data: existingOfferData, refetch: refetchOffer, isLoading: offerLoading } = useQuery({
    queryKey: ['existing-offer', name],
    queryFn: () => getExistingOffer(name || ''),
    enabled: !!name,
  })

  const { data: sellerProfile } = useQuery<SellerProfile>({
    queryKey: ['seller-profile', car?.user],
    queryFn: async (): Promise<SellerProfile> => {
      const res = await fetch(
        new URL(
          `/api/method/cars_on_ship.api.get_seller_profile?user=${encodeURIComponent(car!.user)}`,
          BASE_URL
        ).toString(),
        { credentials: 'include', headers: { 'X-Frappe-CSRF-Token': getCsrfToken() } }
      )
      const json = await res.json()
      return json.message as SellerProfile
    },
    enabled: !!car?.user,
  })

  const { data: distanceData } = useBuyerDistance(name || '', !!name)

  const addAd = useRecentlyWatched((s) => s.addAd)

  useEffect(() => {
    if (car && name) addAd(name)
  }, [car, name, addAd])

  const submitOfferMutation = useMutation({
    mutationFn: (price: number) => createOffer(price, name || ''),
    onSuccess: (data) => {
      setOfferPrice('')

      toast.success(data.message)
      refetchOffer()
      queryClient.invalidateQueries({ queryKey: ['myOffers'] })

      // create_offer() on the backend now creates (or reuses) the Chat
      // Room between the buyer and the ad's seller BEFORE inserting the
      // Offer, and returns that room's id. Route the buyer straight into
      // that chat, same URL shape handleMessageSeller() already uses.
      if (data.room_id && name && car?.user) {
        navigate(`/buyer/messages?room=${data.room_id}&ad=${name}&seller=${encodeURIComponent(car.user)}`)
      }
    },
    onError: (error: Error) => {
      toast.error(error?.message || 'Failed to submit offer. Please try again.')
    },
  })

  const hasTrackedView = useRef(false)

  useEffect(() => {
    if (car && name) addAd(name)
  }, [car, name, addAd])

  useEffect(() => {
    if (!name || hasTrackedView.current) return
    hasTrackedView.current = true
    incrementAdView(name).catch((err) => {
      console.error('Failed to record ad view:', err)
    })
  }, [name])

  const cancelOfferMutation = useMutation({
    mutationFn: () => {
      if (!existingOffer?.name) throw new Error('Offer ID not found')
      return cancelOffer(existingOffer.name)
    },
    onSuccess: async (data) => {
      toast.success(data.message)
      setOfferPrice('')
      await refetchOffer()
      queryClient.invalidateQueries({ queryKey: ['myOffers'] })
    },
    onError: (error: Error) => {
      toast.error(error?.message || 'Failed to cancel offer. Please try again.')
    },
  })

  const existingOffer = existingOfferData?.name ? existingOfferData : null
  const carImages = exteriorFirstUrls(car?.attachments, car?.images)
  const carTitle = car
    ? `${car.year} ${car.make} ${car.model}${car.variant ? ` ${car.variant}` : ''}`
    : ''

  const hasWebpImages = carImages.some((img) => img.toLowerCase().includes('.webp'))
  const formattedDate = car?.creation
    ? new Date(car.creation).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : null

  const currentUser = getCurrentUser()
  const isOwnAd = !!currentUser && car?.user === currentUser

  const handleMessageSeller = async () => {
    if (!car?.user || !name) return
    setOpeningChat(true)
    try {
      const roomId = await getOrCreateChatRoom(name, car.user)
      navigate(`/buyer/messages?room=${roomId}&ad=${name}&seller=${encodeURIComponent(car.user)}`)
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Could not open chat')
    } finally {
      setOpeningChat(false)
    }
  }

  const handleSubmitOffer = () => {
    if (isOwnAd) return
    submitOfferMutation.mutate(parseFloat(offerPrice))
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
      </div>
    )
  }

  if (error || !car) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <p className="text-gray-600">Car not found</p>
          <button
            onClick={() => navigate('/buyer')}
            className="mt-4 px-4 py-2 bg-orange-500 text-white rounded-[7px] hover:bg-orange-600"
          >
            Back to Browse
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#efefef]">
      <div className="max-w-none mx-auto">
        {/*
          Was `lg:grid-cols-12` with the sidebar at `lg:col-span-3` — Tailwind's
          `lg` breakpoint is 1024px, so at exactly 1024-1366px wide (a very
          common tablet/laptop range) the sidebar was squeezed into ~25% of a
          ~1024px-wide viewport (roughly 230-250px) while its cards (Contact
          Seller, Auction Detail, ETA, Importer Information) use large fixed
          sizes — text-[24px]/[30px], w-8 icons, thick borders — designed for
          a much wider column. That's what caused the phone number to overflow
          its button and the ETA card to feel crowded.

          Fix: push the split out to `xl` (1280px), so 1024-1366px now gets
          the full-width single-column stack (each sidebar card gets the
          full ~1000px+ of usable width instead of a quarter of it), and only
          switch to the two-column layout at 1280px+ — where the sidebar also
          now gets a wider 4/12 share instead of 3/12.
        */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2">

          <div className="xl:col-span-9 space-y-6">

            <div>
              {carImages.length > 0 ? (
                <ImageGallery
                  images={carImages}
                  onBack={() => navigate(-1)}
                  showAuctionReport={false}
                  containerHeight={400}
                  adName={name}
                  shareText={carTitle}
                  adOwner={car.user}
                  viewCount={car.views ?? 0}
                />
              ) : (
                <div className="relative w-full" style={{ height: 400 }}>
                  <button
                    onClick={() => navigate(-1)}
                    className="absolute top-3 left-3 z-10 p-2 bg-white/80 hover:bg-white rounded-full shadow transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5 text-gray-700" />
                  </button>
                  <CarImagePlaceholder />
                </div>
              )}

              {hasWebpImages && (
                <div className="mt-2 flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-[7px] px-3 py-2">
                  <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                  Some images are WebP format. Only JPG/PNG images are fully supported.
                </div>
              )}
            </div>

            <div className="bg-white rounded-[7px] p-6">
              <h1 className="text-[30px] font-bold text-[#212123] uppercase tracking-wide">
                {carTitle}
              </h1>
              <p className="text-sm text-gray-800 mt-1">
                {[
                  car.mileage ? `${car.mileage.toLocaleString()} km` : null,
                  car.body_type || null,
                  car.fuel_type || null,
                ].filter(Boolean).join(' · ') || '—'}
              </p>
              <p className="text-[36px] font-semibold text-[#FC7844] mt-2">
                {car.price != null ? money(car.price, car.currency || 'PKR') : '—'}
              </p>
              {car.price != null && money(car.price, car.currency || 'PKR')?.startsWith('≈') && (
                <p className="text-xs text-gray-500 mt-1">Listed price: {car.currency || 'PKR'} {car.price.toLocaleString()}</p>
              )}
              {(() => {
                const distanceKm = distanceData?.distance_km ?? null
                const hasDistance = distanceKm != null
                if (!formattedDate && !hasDistance) return null
                return (
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {hasDistance && (
                      <span className="inline-flex items-center gap-1 bg-[#e0e0e0] text-back text-sm px-2.5 py-1 rounded-[7px]">
                      {car.to_city} - {distanceKm.toLocaleString()} km away
                      </span>
                    )}
                    {formattedDate && (
                      <span className={`text-sm text-black bg-[#e0e0e0] px-2.5 py-1 rounded-[7px] ${hasDistance ? 'ml-4' : ''}`}>
                        Posted On: <span className='text-[#FC7844]'>{formattedDate}</span> 
                      </span>
                    )}
                  </div>
                )
              })()}
            </div>

            <div className="bg-white rounded-[7px] overflow-hidden">
              {offerLoading ? (
                <div className="p-6 flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-[#FC7844]" />
                </div>
              ) : existingOffer ? (
                <ExistingOfferPanel
                  existingOffer={existingOffer}
                  cancelPending={cancelOfferMutation.isPending}
                  onCancel={() => cancelOfferMutation.mutate()}
                />
              ) : (
                <OfferPanel
                  car={car}
                  offerPrice={offerPrice}
                  submitPending={submitOfferMutation.isPending}
                  isOwnAd={isOwnAd}
                  onOfferPriceChange={setOfferPrice}
                  onSubmit={handleSubmitOffer}
                />
              )}
            </div>

            {/* Overview — order and icons per the approved design:
                Mileage / Registration / Fuel type
                Range / Body type / Gearbox
                Doors / Seats / Body Color
                Warranty / Engine / Emission class
                Icons are ERPNext File attachments served from
                {BASE_URL}/files/{filename} (see iconUrl() above). */}
            <div className="bg-white rounded-[7px] p-6">
              <h2 className="text-[24px] font-bold text-[#212123] uppercase tracking-wide mb-4">
                Overview
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 divide-y divide-gray-100">
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.mileage)} />}
                  label="Mileage"
                  value={car.mileage ? `${car.mileage.toLocaleString()} km` : '—'}
                  highlight
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.registration)} />}
                  label="Registration"
                  value={car.year ? String(car.year) : '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.fuelType)} />}
                  label="Fuel type"
                  value={car.fuel_type || '—'}
                />

                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.range)} />}
                  label="Range"
                  value={carExtra?.range ? String(carExtra.range) : '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.bodyType)} />}
                  label="Body type"
                  value={car.body_type || '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.gearbox)} />}
                  label="Gearbox"
                  value={car.gearbox || '—'}
                />

                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.doors)} />}
                  label="Doors"
                  value={car.doors || '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.seats)} />}
                  label="Seats"
                  value={car.seats || '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.bodyColor)} />}
                  label="Body Color"
                  value={car.colour || '—'}
                />

                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.warranty)} />}
                  label="Warranty"
                  value={carExtra?.warranty || '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.engine)} />}
                  label="Engine"
                  value={carExtra?.engine_power || '—'}
                />
                <OverviewItem
                  icon={<OverviewIcon src={iconUrl(OVERVIEW_ICONS.emissionClass)} />}
                  label="Emission class"
                  value={carExtra?.emission_class || '—'}
                  highlight
                />
              </div>
            </div>

            <DescriptionSection description={car.description} />
            <VehicleHistorySection role="Buyer" />
            <AdQuestionsSection adName={car.name} isAuthenticated canAsk={!isOwnAd} />
            {!hideMeetSeller && (
              <MeetTheSellerSection
                sellerProfile={sellerProfile}
                onMessageClick={handleMessageSeller}
                messagePending={openingChat}
                showContactNumber={car.show_contact_number === 1}
                showMessage={car.enable_system_chat === 1}
              />
            )}
            <FeaturesCard features={car.features} />
          </div>

          <div className="xl:col-span-3 space-y-6 xl:mt-[60px]">

            {/* Contact Seller — text/icon sizes now scale down below `xl`
                (see the grid comment above) instead of staying fixed at
                sizes that only fit a much wider column. Each option below
                is gated by this specific Ad's own contact_number /
                whatapp_contact / system_chat checkboxes — a seller can
                offer phone but not WhatsApp on one ad, all three on
                another, etc. "Request a call back" is always offered, so
                the card stays even when all three are off. */}
            {(
              <div className="bg-[#212123] rounded-[7px] p-6">
                <h3 className="text-xl sm:text-[24px] xl:text-[24px] font-bold text-white mb-5">Contact Seller</h3>

                <div className="space-y-2.5">
                  {car.show_contact_number === 1 ? (
                    sellerProfile?.phone ? (
                      <a
                        href={`tel:${sellerProfile.phone}`}
                        className="w-full flex items-center justify-center gap-2 border-4 border-[#FC7844] text-white hover:bg-[#FC7844]/10 text-sm sm:text-base xl:text-[24px] font-medium py-2.5 rounded-[7px] transition-colors"
                      >
                        <Phone className="w-5 h-5 xl:w-6 xl:h-6 shrink-0" />
                        <span className="break-words">{sellerProfile.phone}</span>
                      </a>
                    ) : (
                      <button
                        disabled
                        className="w-full flex items-center justify-center gap-2 border border-white text-gray-500 text-sm sm:text-base xl:text-[24px] font-semibold py-2.5 rounded-[7px] cursor-not-allowed"
                      >
                        <Phone className="w-5 h-5 xl:w-6 xl:h-6 shrink-0" />
                        <span className="break-words">No phone available</span>
                      </button>
                    )
                  ) : (
                    <NotAvailable icon={<Phone className="w-5 h-5 xl:w-6 xl:h-6 shrink-0" />} />
                  )}

                  {car.enable_whatsapp_contact === 1 ? (
                    sellerProfile?.whatsapp ? (
                      <a
                        href={`https://wa.me/${sellerProfile.whatsapp.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full flex items-center justify-center gap-2 border border-white hover:border-[#25D366]/50 text-white hover:bg-[#25D366]/10 text-sm sm:text-base xl:text-[24px] font-medium py-2.5 rounded-[7px] transition-colors"
                      >
                        <WhatsAppIcon size="w-5 h-5 xl:w-6 xl:h-6" /> WhatsApp
                      </a>
                    ) : (
                      <button
                        disabled
                        className="w-full flex items-center justify-center gap-2 border border-white text-gray-500 text-sm sm:text-base xl:text-[24px] font-medium py-2.5 rounded-[7px] cursor-not-allowed"
                      >
                        <WhatsAppIcon size="w-5 h-5 xl:w-6 xl:h-6" /> No WhatsApp available
                      </button>
                    )
                  ) : (
                    <NotAvailable icon={<WhatsAppIcon size="w-5 h-5 xl:w-6 xl:h-6" />} />
                  )}

                  {car.enable_system_chat === 1 ? (
                    <button
                      onClick={handleMessageSeller}
                      disabled={openingChat}
                      className="w-full flex items-center justify-center gap-2 border border-white hover:border-white/40 text-white hover:bg-white/5 text-sm sm:text-base xl:text-[24px] font-medium py-2.5 rounded-[7px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {openingChat
                        ? <Loader2 className="w-5 h-5 xl:w-8 xl:h-8 animate-spin" />
                        : <MessageIconImg className="w-6 h-6" />}
                      {openingChat ? 'Opening...' : 'Message'}
                    </button>
                  ) : (
                    <NotAvailable icon={<MessageIconImg className="w-6 h-6" />} />
                  )}

                  <RequestCallBackButton
                    adName={car.name}
                    isOwnAd={false}
                    className="text-sm sm:text-base xl:text-[24px]"
                  />
                </div>
              </div>
            )}

            <AuctionDetailCard auctionReport={car.auction_report} verified={Number(car.verified_auction_sheet) === 1} />

            {/* ETA — rows now stack label-above-value below `xl` instead of
                forcing everything (including long port names) onto one
                crowded line. */}
            <div className="bg-[#212123] rounded-[7px] p-6">
              <h3 className="text-xl sm:text-[24px] xl:text-[24px] font-medium text-white mb-5 flex items-center gap-2">
                <img src={ETAIcon} alt="" className="h-7 w-7 object-contain" /> ETA
              </h3>

              <div className="space-y-3">
                <EtaRow
                  label="Status"
                  value={
                    car.vehicle_status ? (
                      <span className="flex items-center gap-1.5 text-green-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block" />
                        {car.vehicle_status}
                      </span>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )
                  }
                />

                <EtaRow label="ETA Date" value={car.eta || '—'} />

                <EtaRow label="Days Remaining" value={car.eta ? getDaysRemaining(car.eta) : '—'} />

                <div className="border-t border-white/10 my-1" />

                <EtaRow label="Port of Departure" value={car.from_port || '—'} />

                <EtaRow label={car.to_city ? 'City of Arrival' : 'Port of Arrival'} value={car.to_city || car.to_port || '—'} />
              </div>

              <button className="mt-5 px-6 bg-[white] border border-white hover:border-[#FC7844] text-sm xl:text-sm font-semibold text-black py-2.5 rounded-[7px] transition-colors">
                Track this Vehicle
              </button>
            </div>

            <ImporterInformationCard
              sellerProfile={sellerProfile}
              sellerUser={car.user}
              location={[car.to_city, car.to_country].filter(Boolean).join(', ')}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

interface ExistingOfferPanelProps {
  existingOffer: { name: string; amount?: number; currency?: string; creation?: string; priority?: number }
  cancelPending: boolean
  onCancel: () => void
}

function ExistingOfferPanel({ existingOffer, cancelPending, onCancel }: ExistingOfferPanelProps) {
  const money = useMoney()
  return (
    <div className="p-6">
      <h2 className="text-[24px] font-bold text-[#212123] mb-6">Make an Offer</h2>

      <div className="bg-[#F4F4F4] rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <h3 className="text-xl font-bold text-[#212123]">My offer</h3>
          <div className="flex items-center gap-5 text-sm text-gray-500 shrink-0">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-[24px] h-[24px]" />
              {existingOffer.creation ? formatOfferDate(existingOffer.creation) : '—'}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="w-[24px] h-[24px]" />
              {existingOffer.creation ? formatOfferTime(existingOffer.creation) : '—'}
            </span>
          </div>
        </div>

        <p className="text-base text-[#212123] mt-3">
          Priority:{' '}
          <span className="font-bold text-[#FC7844]">{ordinal(existingOffer.priority ?? 1)}</span>
        </p>

        <div className="flex items-end justify-between gap-4 mt-6 flex-wrap">
          <div>
            <p className="text-sm text-gray-500 mb-1">My Offer Price</p>
            <p className="text-[36px] font-bold text-[#FC7844] leading-none">
              {existingOffer.amount != null ? money(existingOffer.amount, existingOffer.currency || 'PKR') : '—'}
            </p>
          </div>

          <button
            onClick={onCancel}
            disabled={cancelPending}
            className="shrink-0 px-8 py-3 text-base font-semibold text-white bg-[#FC7844] rounded-xl hover:bg-[#e56a39] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {cancelPending ? 'Cancelling...' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface OfferPanelProps {
  car: { price?: number }
  offerPrice: string
  submitPending: boolean
  isOwnAd: boolean
  onOfferPriceChange: (val: string) => void
  onSubmit: () => void
}

function OfferPanel({
  offerPrice,
  submitPending,
  isOwnAd,
  onOfferPriceChange,
  onSubmit,
}: OfferPanelProps) {
  const viewerCurrency = useViewerCurrency()
  return (
    <div className="p-6">
      <h2 className="text-[24px] font-bold text-[#212123] mb-6">Make an Offer</h2>

      <label className="block text-sm text-black mb-1.5">Offer Price ({viewerCurrency})</label>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={offerPrice}
        disabled={isOwnAd}
        onChange={(e) => onOfferPriceChange(cleanAmount(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === '-' || e.key === 'e' || e.key === 'E') {
            e.preventDefault();
          }
        }}
        placeholder='Your offer price'
        className="w-[60%] md:w-[35%] rounded-[7px] px-4 py-3 text-sm text-[#1a1a1c] placeholder-gray-700 focus:outline-none focus:ring-2 focus:ring-[#FC7844] focus:border-transparent mb-5 border border-gray-300 disabled:bg-gray-50 disabled:cursor-not-allowed"
      />

      {isOwnAd && (
        <p className="text-xs text-gray-500 mb-3">You can't make an offer on your own listing.</p>
      )}
      <br></br>

      <button
        onClick={onSubmit}
        disabled={!offerPrice || submitPending || isOwnAd}
        title={isOwnAd ? "You can't make an offer on your own listing" : undefined}
        className="px-6 py-2.5 text-sm font-semibold text-white bg-[#212123] border-2 border-[#FC7844] rounded-[7px] hover:bg-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {submitPending ? 'Submitting...' : isOwnAd ? 'Your Own Listing' : 'Submit Offer'}
      </button>
    </div>
  )
}