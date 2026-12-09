import { useRef, useState } from "react"
import { Camera, Save, UserPen, X } from "lucide-react"
import { textOr } from "@/lib/auctionFormat"
import { sanitizePhoneInput } from "@/lib/profileValidation"

// The building blocks of the profile pages of the Auction User and the Auctioneer. They follow the Seller and
// Buyer profile pages: compact white cards, a small round picture with a grey camera button, a soft grey info
// panel, rows with a bold label and the value on the right, and a small progress ring.

export const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <section className={`min-w-0 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6 ${className}`}>{children}</section>
)

export interface EditControls {
  editing: boolean
  saving: boolean
  onEdit?: () => void
  onSave: () => void
  onCancel: () => void
}

// The card title. The pencil turns the card into a form; Cancel and Save then take its place.
export function CardTitle({ title, editing, saving, onEdit, onSave, onCancel }: { title: string } & EditControls) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h3 className="text-base font-semibold text-black sm:text-[18px]">{title}</h3>
      <div className="flex shrink-0 items-center gap-2">
        {editing ? (
          <>
            <button type="button" onClick={onCancel} disabled={saving} className="flex items-center gap-1 text-[13px] font-medium text-gray-400 transition-colors hover:text-gray-600 disabled:opacity-40">
              <X className="size-4" />
              <span className="hidden xs:inline">Cancel</span>
            </button>
            <button type="button" onClick={onSave} disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-60">
              {saving ? <span className="size-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Save className="size-3.5" />}
              {saving ? "Saving…" : "Save"}
            </button>
          </>
        ) : (
          onEdit && (
            <button type="button" onClick={onEdit} aria-label={`Edit ${title}`} className="text-gray-700 transition-colors hover:text-orange-500">
              <UserPen className="size-5" strokeWidth={2} />
            </button>
          )
        )}
      </div>
    </div>
  )
}

export const INPUT =
  "rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-base text-black transition focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-300 sm:text-[18px]"

// A text box that suggests names from a list as you type (countries).
export function Suggest({ value, options, onChange, label }: { value: string; options: string[]; onChange: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const shown = options.filter((o) => o.toLowerCase().includes(value.trim().toLowerCase())).slice(0, 100)
  return (
    <div className="relative w-full sm:max-w-[60%]">
      <input
        value={value}
        aria-label={label}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        placeholder={label}
        className={`${INPUT} w-full`}
      />
      {open && shown.length > 0 && (
        <div className="absolute z-50 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {shown.map((o) => (
            <div
              key={o}
              onMouseDown={(e) => {
                e.preventDefault()
                onChange(o)
                setOpen(false)
              }}
              className="cursor-pointer px-3 py-2 text-[14px] text-gray-700 transition-colors hover:bg-orange-50 hover:text-orange-600"
            >
              {o}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export interface InfoRow {
  key: string
  label: string
  value: string // what is shown, or what the box holds while editing
  kind?: "text" | "phone" | "email" | "list" // none = not editable
  max?: number
  options?: string[]
}

const ROW = "flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center sm:gap-6"
const LABEL = "text-base font-semibold text-black sm:shrink-0 sm:text-[18px]"
const VALUE = "break-words text-base text-black sm:text-right sm:text-[18px]"

// Label and value; while the card is being edited each row with a `kind` shows a box instead of the value.
export function InfoRows({ rows, editing, onChange }: { rows: InfoRow[]; editing: boolean; onChange: (key: string, value: string) => void }) {
  return (
    <div>
      {rows.map((r) => {
        const edit = editing && r.kind
        return (
          <div key={r.key} className={ROW}>
            <span className={LABEL}>{r.label}:</span>
            {!edit ? (
              <span className={VALUE}>{textOr(r.value)}</span>
            ) : r.kind === "list" ? (
              <Suggest value={r.value} options={r.options ?? []} onChange={(v) => onChange(r.key, v)} label={r.label} />
            ) : (
              <input
                value={r.value}
                aria-label={r.label}
                type={r.kind === "email" ? "email" : r.kind === "phone" ? "tel" : "text"}
                inputMode={r.kind === "phone" ? "tel" : undefined}
                maxLength={r.max}
                onChange={(e) => onChange(r.key, r.kind === "phone" ? sanitizePhoneInput(e.target.value) : e.target.value)}
                className={`${INPUT} w-full sm:max-w-[60%]`}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/** The round picture with the small camera button. `onPick` gets the file the person chose. */
export function ProfileAvatar({ src, name, busy, disabled, onPick }: { src: string; name: string; busy: boolean; disabled?: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="relative mt-2">
      {src ? (
        <img src={src} alt={name} className="size-32 rounded-full bg-[#eceef0] object-cover shadow-[0_24px_30px_-16px_rgba(0,0,0,0.45)] sm:size-44" />
      ) : (
        <span className="flex size-32 items-center justify-center rounded-full bg-[#eceef0] text-[48px] font-semibold text-[#9898a2] shadow-[0_24px_30px_-16px_rgba(0,0,0,0.45)] sm:size-44 sm:text-[64px]">
          {(name || "?").charAt(0).toUpperCase()}
        </span>
      )}
      {busy && (
        <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
          <span className="size-7 animate-spin rounded-full border-2 border-white border-t-transparent" />
        </div>
      )}
      {!busy && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          aria-label="Change picture"
          className="absolute -right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-gray-200 transition-colors hover:bg-orange-100 disabled:opacity-60 sm:size-11"
        >
          <Camera className="size-4 text-gray-600 sm:size-5" />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) onPick(file)
        }}
      />
    </div>
  )
}

/** The soft grey panel under the picture. */
export const SummaryPanel = ({ children }: { children: React.ReactNode }) => (
  <div className="relative -mt-2 w-full rounded-2xl bg-[#f4f4f4]/70 px-4 pb-5 pt-6 backdrop-blur-md sm:px-6">{children}</div>
)

export const SummaryRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col justify-between gap-0.5 py-1.5 xs:flex-row xs:items-center xs:gap-4">
    <span className="text-base font-semibold text-black sm:text-[18px]">{label}</span>
    <span className="min-w-0 break-words text-base text-black sm:text-[18px]">{children}</span>
  </div>
)

/** A plain row (label left, value right) for the Security & Login section. */
export const PlainRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col justify-between gap-0.5 xs:flex-row xs:items-center xs:gap-4">
    <span className="text-base text-black sm:text-[18px]">{label}</span>
    <span className="min-w-0 break-words text-sm text-black sm:text-right sm:text-[16px]">{children}</span>
  </div>
)

export function Donut({ value }: { value: number }) {
  const size = 150
  const stroke = 14
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`${value}% complete`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5e7eb" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#22c55e" strokeWidth={stroke} strokeDasharray={`${(value / 100) * circ} ${circ}`} strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[20px] font-semibold text-black">{value}%</span>
      </div>
    </div>
  )
}

/** The on/off switch of the seller's profile page. */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? "bg-[#212123]" : "bg-gray-300"}`}
    >
      <span className={`absolute top-1 size-5 rounded-full bg-white transition-all ${on ? "left-6" : "left-1"}`} />
    </button>
  )
}
