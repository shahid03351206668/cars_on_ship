import { useState } from "react"
import { createPortal } from "react-dom"
import { useNavigate } from "react-router-dom"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Car, Gauge, Loader2, MessageCircle, Phone, Truck, X } from "lucide-react"
import toast from "react-hot-toast"
import CarImage from "@/components/ui/CarImage"
import { formatPKR } from "@/lib/formatPKR"
import {
  getRequestedCars,
  getOrCreateChatRoomForRequestCar,
  toAbsoluteImage,
  type RequestedCar,
} from "@/api/callBackRequests"


function WhatsAppGlyph({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} fill-white`} xmlns="http://www.w3.org/2000/svg">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.115.549 4.1 1.508 5.832L.057 23.885a.5.5 0 0 0 .611.612l6.098-1.465A11.955 11.955 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 0 1-5.006-1.369l-.36-.214-3.724.895.924-3.63-.234-.373A9.818 9.818 0 0 1 2.182 12C2.182 6.57 6.57 2.182 12 2.182c5.43 0 9.818 4.388 9.818 9.818 0 5.43-4.388 9.818-9.818 9.818z" />
    </svg>
  )
}

function InfoTile({
  icon,
  label,
  value,
  bold,
  glass,
}: {
  icon: React.ReactNode
  label: string
  value: string
  bold?: boolean
  glass?: boolean
}) {
  return (
    <div
      className={`w-[166px] rounded-[12px] py-[10px] ${
        glass ? "bg-white/75 backdrop-blur-sm" : "bg-white"
      }`}
    >
      <div className="flex items-center gap-[9px] pl-[12px] text-[13px] leading-[16px] text-[#656565]">
        {icon}
        {label}
      </div>
      <p
        className={`mt-px pl-[37px] pr-2 text-[14px] leading-[18px] text-[#212123] ${bold ? "font-bold" : ""}`}
      >
        {value}
      </p>
    </div>
  )
}

function budgetText(request: RequestedCar): string | null {
  const from = formatPKR(request.from_budget)
  const to = formatPKR(request.to_budget)
  if (from && to) return `${from} — ${to}`
  return from ?? to
}

function SummaryRow({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div className="grid grid-cols-[110px_1fr] gap-2 text-[12px]">
      <span className="text-[#656565]">{label}</span>
      <span className="font-semibold text-[#212123]">{value}</span>
    </div>
  )
}

// "Contact Buyer" popup: the request at a glance, then call / WhatsApp /
// in-site message.
function BuyerDialog({ request, onClose }: { request: RequestedCar; onClose: () => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [opening, setOpening] = useState(false)

  const title = [request.make, request.model].filter(Boolean).join(" ") || "Car request"
  const years = [request.from_year, request.to_year].filter(Boolean).join("  -  ")
  const phone = request.buyer_phone?.trim()
  const whatsapp = (request.buyer_whatsapp || request.buyer_phone || "").replace(/\D/g, "")

  const handleMessage = async () => {
    if (opening) return
    setOpening(true)
    try {
      const { roomId, cardSent } = await getOrCreateChatRoomForRequestCar(request.name, true)
      // The first message adds one to this request's response count.
      if (cardSent) {
        queryClient.invalidateQueries({ queryKey: ["seller-requested-cars"] })
        toast.success("Request card sent to the buyer")
      }
      navigate(`/seller/messages?room=${roomId}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open chat")
    } finally {
      setOpening(false)
    }
  }

  const buttonBase =
    "flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[8px] text-[15px] font-medium text-white transition-opacity hover:opacity-90"

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Contact buyer — ${title}`}
        className="relative w-full max-w-[380px] rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 text-[#212123] hover:text-gray-500"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="pr-8 text-[32px] font-bold leading-tight text-[#212123]">{title}</h2>

        <div className="mt-4 space-y-2 rounded-[12px] bg-[#EDEEF0] p-4">
          <SummaryRow label="Color Preference" value={request.colour} />
          <SummaryRow label="Series" value={years} />
          <SummaryRow
            label="Mileage"
            value={request.mileage ? `Maximum ${Number(request.mileage).toLocaleString()}` : null}
          />
          <SummaryRow label="Condition" value={request.condition} />
          <SummaryRow label="Target Budget" value={budgetText(request)} />
        </div>

        <p className="mt-6 text-[14px] font-semibold text-[#212123]">Buyer detail</p>

        <div className="mt-4 space-y-3">
          {phone ? (
            <a href={`tel:${phone}`} className={`${buttonBase} bg-[#212123]`}>
              <Phone className="h-4 w-4" />
              {phone}
            </a>
          ) : (
            <span className={`${buttonBase} cursor-not-allowed bg-[#212123] opacity-50`}>
              <Phone className="h-4 w-4" />
              No phone number
            </span>
          )}

          {whatsapp ? (
            <a
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${buttonBase} bg-[#3DAE4A]`}
            >
              <WhatsAppGlyph />
              WhatsApp
            </a>
          ) : (
            <span className={`${buttonBase} cursor-not-allowed bg-[#3DAE4A] opacity-50`}>
              <WhatsAppGlyph />
              No WhatsApp number
            </span>
          )}

          <button
            type="button"
            onClick={handleMessage}
            disabled={opening}
            className={`${buttonBase} bg-[#A3C45A] disabled:opacity-60`}
          >
            {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
            Message
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

function RequestedCarCard({ request }: { request: RequestedCar }) {
  const [dialogOpen, setDialogOpen] = useState(false)

  const title = [request.make, request.model].filter(Boolean).join(" ") || "Car request"
  const active = request.status !== "Deactivate"
  const fromYear = request.from_year
  const toYear = request.to_year
  const from = formatPKR(request.from_budget)
  const to = formatPKR(request.to_budget)
  const responses = request.responses ?? 0

  // Measured from the design (one card = 427px tall): every block sits at a
  // fixed offset, so the layout matches at any card width.
  return (
    <article className="relative h-[427px] overflow-hidden rounded-[18px] bg-[#EAEAEA]">
      <div className="pointer-events-none absolute left-1/2 top-[97px] h-[211px] w-[76%] -translate-x-1/2">
        {/* the Make doctype's image; the site's default placeholder when that make has none */}
        <CarImage src={toAbsoluteImage(request.make_image)} className="h-full w-full select-none rounded-[10px] object-contain" iconClassName="h-16 w-16" />
      </div>

      <div className="absolute left-7 right-[130px] top-[26px] flex items-center gap-4 text-[12px] text-[#212123]">
        {request.colour && (
          <span className="shrink-0 whitespace-nowrap rounded-[5px] bg-[#DCDCDC] px-4 py-[3px] leading-4">
            Color Preference <b className="font-bold">{request.colour}</b>
          </span>
        )}
        {(fromYear || toYear) && (
          <span className="whitespace-nowrap leading-4">
            Series{" "}
            <b className="font-medium">
              {fromYear}
              {fromYear && toYear && <span className="mx-2">-</span>}
              {toYear}
            </b>
          </span>
        )}
      </div>

      <h2 className="absolute left-7 top-[57px] max-w-[calc(100%-170px)] truncate text-[40px] font-medium leading-[48px] text-[#212123]">
        {title}
      </h2>

      <div className="absolute right-7 top-[20px] flex flex-col items-end gap-[7px]">
        <span className="flex h-[28px] items-center rounded-[6px] bg-[#F7F7F7] px-3 text-[14px] font-medium text-[#666666]">
          {responses} {responses === 1 ? "response" : "responses"}
        </span>
        <span
          className={`flex h-[27px] items-center gap-2 rounded-[6px] border-[1.5px] px-3 text-[14px] font-semibold ${
            active ? "border-[#2FC35E] text-[#2FC35E]" : "border-gray-400 text-gray-500"
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-[#2FC35E]" : "bg-gray-400"}`} />
          {active ? "Active" : "Deactivated"}
        </span>
      </div>

      <div className="absolute left-7 top-[136px] flex flex-col gap-[15px]">
        {request.mileage != null && request.mileage !== "" && (
          <InfoTile
            icon={
              <span className="flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px] border-[#F0652E]">
                <Gauge className="h-2.5 w-2.5 text-[#F0652E]" strokeWidth={2.25} />
              </span>
            }
            label="Mileage"
            value={`Maximum ${Number(request.mileage).toLocaleString()}`}
            bold
          />
        )}
        {request.condition && (
          <InfoTile
            icon={<Truck className="h-4 w-4 text-[#F0652E]" strokeWidth={1.75} />}
            label="Condition"
            value={request.condition}
            glass
          />
        )}
      </div>

      <div className="absolute bottom-8 left-7 right-7 flex h-[50px] items-center justify-between gap-3 rounded-[10px] bg-[#FAFAFA] pl-[13px] pr-[9px]">
        <div className="min-w-0">
          <p className="text-[12px] leading-[15px] text-[#666666]">Target Budget</p>
          <p className="mt-px truncate text-[13px] font-semibold leading-4 text-[#212123]">
            {from || to ? (
              <>
                {from ?? "Any"}
                {from && to && <span className="mx-[10px] font-normal">—</span>}
                {to && <span className="text-[#FF3333]">{to}</span>}
              </>
            ) : (
              "Not specified"
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          className="h-[33px] w-[120px] shrink-0 rounded-[6px] bg-[#212123] text-[13px] font-semibold text-white transition-colors hover:bg-black"
        >
          Contact Buyer
        </button>
      </div>

      {dialogOpen && <BuyerDialog request={request} onClose={() => setDialogOpen(false)} />}
    </article>
  )
}

export default function RequestedCars() {
  const { data: requests = [], isLoading, isError } = useQuery({
    queryKey: ["seller-requested-cars"],
    queryFn: getRequestedCars,
    staleTime: 1000 * 30,
  })

  return (
    <div className="mx-auto w-full max-w-none py-2">
      {isLoading && (
        <div className="flex items-center justify-center py-24 text-gray-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}

      {isError && (
        <p className="py-24 text-center text-sm text-red-500">
          Couldn't load requested cars. Please try again.
        </p>
      )}

      {!isLoading && !isError && requests.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 py-24 text-center text-[#9898A2]">
          <Car className="h-12 w-12" strokeWidth={1.25} />
          <p className="text-[18px]">No cars have been requested yet</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {requests.map((r) => (
          <RequestedCarCard key={r.name} request={r} />
        ))}
      </div>
    </div>
  )
}
