import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Loader2, MessageCircleMore } from "lucide-react"
import toast from "react-hot-toast"
import {
  getCallBackRequests,
  getOrCreateChatRoomForCallRequest,
  toAbsoluteImage,
  type CallBackRequest,
} from "@/api/callBackRequests"
import { SYSTEM_TIMEZONE, zonedTimeToUtc } from "@/lib/timezone"

// Frappe stores naive Europe/London datetimes — resolve the real instant,
// then show it in the viewer's own time zone (dd-mm-yyyy / 11:45 pm).
function formatReceived(creation: string): { date: string; time: string } {
  const instant = zonedTimeToUtc(creation, SYSTEM_TIMEZONE)
  if (!instant || Number.isNaN(instant.getTime())) return { date: "—", time: "" }
  const pad = (n: number) => String(n).padStart(2, "0")
  const date = `${pad(instant.getDate())}-${pad(instant.getMonth() + 1)}-${instant.getFullYear()}`
  const time = instant
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    .toLowerCase()
  return { date, time }
}

// "Any time" -> "Anytime"; "Between 08am - 12pm" -> "Between" / "08 am to 12 pm"
function formatSchedule(preferTime: string): string[] {
  if (!preferTime || /any\s*time/i.test(preferTime)) return ["Anytime"]
  const m = preferTime.match(/between\s+(\d{1,2})\s*(am|pm)\s*-\s*(\d{1,2})\s*(am|pm)/i)
  if (m) return ["Between", `${m[1]} ${m[2].toLowerCase()} to ${m[3]} ${m[4].toLowerCase()}`]
  return [preferTime]
}

// Column widths are the measured spacing between the text starts in the
// design (Photo | Car info | Receive date/time | Request type | Schedule Time
// | Buyers contact info | Action), as proportions so the layout holds at any
// width. The small left padding is the photo's inset.
const GRID = "grid grid-cols-[183fr_251fr_254fr_203fr_240fr_336fr_392fr] pl-[0.64%]"

// Cells whose text sits at the top of the row (the design's baseline).
const TOP_CELL = "pt-[16px] text-[15px] leading-[20px] text-[#212123]"

function Row({ request }: { request: CallBackRequest }) {
  const navigate = useNavigate()
  const [opening, setOpening] = useState(false)
  const image = toAbsoluteImage(request.image)
  const received = formatReceived(request.creation)
  const schedule = formatSchedule(request.prefer_time)

  const handleMessage = async () => {
    if (opening) return
    setOpening(true)
    try {
      const roomId = await getOrCreateChatRoomForCallRequest(request.name)
      navigate(`/seller/messages?room=${roomId}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open chat")
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className={`${GRID} h-[87px] min-w-[960px] rounded-[10px] bg-white`}>
      <div className="flex items-center">
        <div className="flex h-[71px] w-[110px] items-center justify-center overflow-hidden rounded-[6px] bg-[#E8E8E8]">
          {image ? (
            <img src={image} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-xs text-gray-400">No photo</span>
          )}
        </div>
      </div>

      <div className="pt-[13px] text-[15px] leading-[24px] text-[#212123]">
        <p>{[request.make, request.model].filter(Boolean).join(" ") || request.ad}</p>
        {request.year && <p>{request.year}</p>}
      </div>

      <div className={TOP_CELL}>
        <p>{received.date}</p>
        <p>{received.time}</p>
      </div>

      <p className={TOP_CELL}>Call Back</p>

      <div className={TOP_CELL}>
        {schedule.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>

      <p className={TOP_CELL} title={request.buyer_name}>
        {request.buyer_phone || "—"}
      </p>

      <div className="flex items-center">
        <button
          type="button"
          onClick={handleMessage}
          disabled={opening}
          className="flex h-[34px] w-[109px] items-center gap-2 rounded-[8px] border border-[#E4E4E4] bg-white pl-4 text-[13px] font-semibold text-[#22B455] transition-colors hover:bg-[#22B455]/5 disabled:opacity-60"
        >
          {opening ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MessageCircleMore className="h-4 w-4" />
          )}
          Message
        </button>
      </div>
    </div>
  )
}

export default function CallBackRequests() {
  const { data: requests = [], isLoading, isError } = useQuery({
    queryKey: ["call-back-requests"],
    queryFn: getCallBackRequests,
    staleTime: 1000 * 30,
  })

  return (
    <div className="mx-auto w-full max-w-none py-2">
      <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div
          className={`${GRID} h-[58px] min-w-[960px] items-center rounded-[10px] border border-[#E0E0E0] bg-white text-[16px] font-medium leading-none text-[#212123]`}
        >
          <span className="pl-[15px]">Photo</span>
          <span className="pl-[4px]">Car info</span>
          <span>Receive date/time</span>
          <span>Request type</span>
          <span>Schedule Time</span>
          <span>Buyers contact info</span>
          <span>Action</span>
        </div>

        <div className="mt-[23px] flex flex-col gap-[11px]">
          {isLoading && (
            <div className="flex items-center justify-center py-16 text-gray-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          )}

          {isError && (
            <p className="py-16 text-center text-sm text-red-500">
              Couldn't load call back requests. Please try again.
            </p>
          )}

          {!isLoading && !isError && requests.length === 0 && (
            <p className="min-w-[960px] rounded-[10px] bg-white py-16 text-center text-sm text-gray-400">
              No call back requests yet.
            </p>
          )}

          {requests.map((r) => (
            <Row key={r.name} request={r} />
          ))}
        </div>
      </div>
    </div>
  )
}
