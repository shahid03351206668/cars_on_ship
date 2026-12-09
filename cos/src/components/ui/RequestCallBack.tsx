import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, X } from "lucide-react"
import toast from "react-hot-toast"
import { useAuthStore } from "@/store/auth"
import AuthDialog from "@/components/ui/AuthDialog"
import { CALL_BACK_TIMES, createRequestCall } from "@/api/requestCall"

function TimeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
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
        className="flex h-[38px] w-full items-center justify-between gap-3 rounded-[8px] border border-[#D8D8D8] bg-white px-3 text-left text-[14px] text-[#212123]"
      >
        <span>{value}</span>
        <ChevronDown className={`h-5 w-5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ul className="absolute left-0 right-0 top-full z-10 mt-1.5 rounded-[12px] border border-[#EDEDED] bg-white p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
          {CALL_BACK_TIMES.map((time, i) => (
            <li key={time} className={i > 0 ? "border-t border-[#E4E4E4]" : ""}>
              <button
                type="button"
                onClick={() => { onChange(time); setOpen(false) }}
                className={`w-full rounded-[8px] px-4 py-3 text-left text-[15px] font-light text-[#212123] hover:bg-[#EDEEF0] ${
                  time === value ? "bg-[#EDEEF0]" : ""
                }`}
              >
                {time}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function CallBackModal({ adName, onClose }: { adName: string; onClose: () => void }) {
  const { user } = useAuthStore()
  const [time, setTime] = useState<string>(CALL_BACK_TIMES[0])
  const [sending, setSending] = useState(false)

  const submit = async () => {
    if (sending) return
    setSending(true)
    try {
      await createRequestCall(user?.name ?? "", adName, time)
      toast.success("Call back requested. The seller will contact you.")
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.")
    } finally {
      setSending(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Request a call back"
        className="relative w-full max-w-[420px] rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-[22px] font-medium text-[#212123]">Request a call back</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-[#212123] hover:text-gray-500"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <p className="mt-7 text-[16px] font-light text-[#212123]">Pick your prefer time</p>
        <div className="mt-2.5">
          <TimeSelect value={time} onChange={setTime} />
        </div>

        <button
          type="button"
          onClick={submit}
          disabled={sending}
          className="mt-6 h-[54px] w-full rounded-[10px] bg-[#212123] text-[18px] text-white transition-colors hover:bg-black disabled:opacity-60"
        >
          {sending ? "Sending…" : "Request a call back"}
        </button>
      </div>
    </div>,
    document.body
  )
}

// "Request a call back" button for a Contact Seller card — opens the popup.
// Logged-out visitors get the login dialog first.
export default function RequestCallBackButton({
  adName,
  isOwnAd,
  className = "",
}: {
  adName: string
  isOwnAd: boolean
  className?: string
}) {
  const { isAuthenticated, hasHydrated } = useAuthStore()
  const [open, setOpen] = useState(false)
  const [showLogin, setShowLogin] = useState(false)

  const handleClick = () => {
    if (isOwnAd || !hasHydrated) return
    if (!isAuthenticated) { setShowLogin(true); return }
    setOpen(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={isOwnAd}
        title={isOwnAd ? "This is your own listing" : undefined}
        className={`flex w-full items-center justify-center rounded-[7px] border border-[#D8D8D8] py-2.5 font-medium text-white transition-colors hover:border-white/60 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        Request a call back
      </button>

      {open && <CallBackModal adName={adName} onClose={() => setOpen(false)} />}
      {showLogin && <AuthDialog onClose={() => setShowLogin(false)} />}
    </>
  )
}
