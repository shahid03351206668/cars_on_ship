import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import toast from "react-hot-toast"
import { ChevronDown, CircleCheck, MapPin, X } from "lucide-react"
import { useSaveStage, useStageDetails, useUndoStage, type Stage, type StageField } from "@/api/auctioneer"
import { uploadReceipt } from "@/api/payments"
import { BASE_URL } from "@/api/vehicles"
import { dialogPanelStyle, drawerPanelStyle, useDesktopZoom } from "@/hooks/useDesktopZoom"

type Props = {
  /** The won car (its bid) and its name, for screen readers. */
  bid: string
  carTitle: string
  stages: Stage[]
  /** The completed stages as the list knew them; the timeline loads the saved details itself. */
  done: number[]
  onClose: () => void
  /** Only shows what was saved: nothing can be changed. */
  readOnly?: boolean
}

type Item = string | File // a saved file link, or a file picked now that is uploaded on Save
type Value = string | Item[]
type Ask = { kind: "tick" | "undo"; n: number }

const MAX_FILE = 10 * 1024 * 1024
const two = (n: number) => String(n).padStart(2, "0")
const fileName = (item: Item) => (typeof item === "string" ? decodeURIComponent(item.split("/").pop() ?? item) : item.name)
const input = "h-[46px] w-full rounded-[8px] border border-[#dcdcdc] bg-white px-[14px] text-[14px] text-[#212123] outline-none placeholder:text-[#212123]/70 focus:border-[#3d53a0] disabled:bg-[#f4f4f4]"

// Files of an attach field: the saved ones (links) and the new ones, each can be removed.
function Files({ field, items, onChange, disabled }: { field: StageField; items: Item[]; onChange: (v: Item[]) => void; disabled: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div>
      {items.map((it, i) => (
        <div key={`${fileName(it)}-${i}`} className="mb-[8px] flex h-[40px] items-center justify-between gap-3 rounded-[8px] border border-[#dcdcdc] bg-white px-[14px] text-[14px] text-[#212123]">
          {typeof it === "string" ? (
            <a href={`${BASE_URL}${it}`} target="_blank" rel="noreferrer" className="truncate text-[#3d53a0] hover:underline">{fileName(it)}</a>
          ) : (
            <span className="truncate">{fileName(it)}</span>
          )}
          {!disabled && (
            <button type="button" aria-label={`Remove ${fileName(it)}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="shrink-0 text-[#6b6b6b] hover:text-[#d93025]">
              <X className="size-[16px]" />
            </button>
          )}
        </div>
      ))}
      {!disabled && items.length < field.limit && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => ref.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ref.current?.click() } }}
          className="flex h-[46px] cursor-pointer items-center justify-between gap-3 rounded-[8px] border border-dashed border-[#bdbdbd] bg-white px-[14px] text-[14px] hover:bg-[#fafafa]"
        >
          <span className="truncate text-[#6b6b6b]">{items.length ? "Add another file" : field.limit > 1 ? "Attach files" : "Attach a file"}</span>
          <span className="shrink-0 text-[#3d53a0]">Attach</span>
        </div>
      )}
      {disabled && items.length === 0 && <p className="text-[14px] text-[#9898a2]">-</p>}
      <input
        ref={ref}
        type="file"
        multiple={field.limit > 1}
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? [])
          e.target.value = ""
          const good = picked.filter((f) => f.size <= MAX_FILE)
          if (good.length < picked.length) toast.error("Files must be under 10 MB.", { duration: 2500 })
          if (items.length + good.length > field.limit) toast.error(`You can attach up to ${field.limit} file${field.limit > 1 ? "s" : ""}.`, { duration: 2500 })
          onChange([...items, ...good].slice(0, field.limit))
        }}
      />
    </div>
  )
}

function Field({ field, value, onChange, disabled }: { field: StageField; value: Value | undefined; onChange: (v: Value) => void; disabled: boolean }) {
  const text = typeof value === "string" ? value : ""
  const id = `stage-${field.key}`
  return (
    <div className="mt-[14px]">
      <label htmlFor={id} className="mb-[6px] block text-[13px] font-semibold text-[#212123]">
        {field.label}
        {field.required && "*"}
      </label>
      {field.type === "attach" ? (
        <Files field={field} items={Array.isArray(value) ? value : []} onChange={onChange} disabled={disabled} />
      ) : field.type === "select" ? (
        <select id={id} value={text} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={input}>
          <option value="">Select</option>
          {field.options.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      ) : field.type === "longtext" ? (
        <textarea id={id} value={text} disabled={disabled} maxLength={1000} rows={3} onChange={(e) => onChange(e.target.value)} className={`${input} h-auto py-[10px]`} />
      ) : field.type === "date" ? (
        <input id={id} type="date" value={text} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={input} />
      ) : (
        <span className="relative block">
          <input id={id} value={text} disabled={disabled} maxLength={200} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={`${input} ${field.type === "location" ? "pr-[42px]" : ""}`} />
          {field.type === "location" && <MapPin className="pointer-events-none absolute right-[14px] top-1/2 size-[18px] -translate-y-1/2 text-[#212123]" strokeWidth={1.6} aria-hidden />}
        </span>
      )}
    </div>
  )
}

// The "Status timeline" panel that slides in from the right. Every stage stands on its own: the Auctioneer can open any of
// them, fill it in and save it in any order, and change or undo it later. Payment Confirmed is read only.
export default function AuctioneerStatusTimeline({ bid, carTitle, stages, done, onClose, readOnly = false }: Props) {
  const zoom = useDesktopZoom()
  const details = useStageDetails(bid)
  const save = useSaveStage()
  const undo = useUndoStage()
  const [open, setOpen] = useState<number | null>(null)
  const [values, setValues] = useState<Record<string, Value>>({})
  const [ask, setAsk] = useState<Ask | null>(null)
  const [uploading, setUploading] = useState(false)
  const busy = uploading || save.isPending || undo.isPending

  const saved = details.data
  const completed = useMemo(() => new Set(saved ? Object.keys(saved).map(Number) : done), [saved, done])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (ask) setAsk(null)
      else onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose, ask])

  const openStage = (n: number) => {
    if (open === n) return setOpen(null)
    setValues({ ...(saved?.[n]?.data ?? {}) })
    setOpen(n)
  }

  const name = (n: number) => stages[n - 1]?.title ?? ""

  const submit = async (n: number) => {
    const stage = stages[n - 1]
    const missing = stage.fields.find((f) => f.required && !(Array.isArray(values[f.key]) ? (values[f.key] as Item[]).length : String(values[f.key] ?? "").trim()))
    if (missing) return void toast.error(`Please fill in ${missing.label}.`, { duration: 2500 })
    const data: Record<string, string | string[]> = {}
    setUploading(true)
    try {
      for (const f of stage.fields) {
        const v = values[f.key]
        if (f.type === "attach") data[f.key] = await Promise.all((Array.isArray(v) ? v : []).map((it) => (typeof it === "string" ? it : uploadReceipt(it))))
        else data[f.key] = typeof v === "string" ? v.trim() : ""
      }
    } catch (e) {
      setUploading(false)
      return void toast.error((e as Error).message, { duration: 2500 })
    }
    setUploading(false)
    save.mutate({ bid, stage: n, data }, { onSuccess: () => setOpen(null) })
  }

  const confirm = () => {
    if (!ask) return
    if (ask.kind === "tick") save.mutate({ bid, stage: ask.n, data: {} })
    else undo.mutate({ bid, stage: ask.n }, { onSuccess: () => setOpen((o) => (o === ask.n ? null : o)) })
    setAsk(null)
  }

  // drawn in document.body, outside the scaled dashboard, so it always covers the whole screen
  return createPortal(
    <div className="fixed inset-0 z-[120] flex justify-end bg-black/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Status timeline — ${carTitle}`}
        onClick={(e) => e.stopPropagation()}
        style={drawerPanelStyle(zoom)}
        className="relative flex w-full max-w-[705px] flex-col overflow-y-auto bg-white px-5 pb-10 pt-6 shadow-2xl sm:px-[34px]"
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-5 top-5 text-[#212123] transition-opacity hover:opacity-70">
          <X className="size-6" strokeWidth={1.8} />
        </button>

        <h2 className="text-[22px] font-medium leading-tight text-[#212123]">Status timeline</h2>
        <p className="mt-3 max-w-[520px] text-[14px] leading-[22px] text-[#656565]">
          {readOnly
            ? "What was recorded on each stage of this car."
            : "Every stage stands on its own. Open a stage, fill it in and save it whenever you are ready, in any order. A saved stage can be changed or undone."}
        </p>

        <ol className="mx-auto mt-[34px] flex w-full max-w-[490px] flex-col gap-[14px]">
          {stages.map((stage, i) => {
            const n = i + 1
            const isDone = completed.has(n)
            const isOpen = open === n
            const expands = stage.kind === "form"
            const ticks = stage.kind === "tick" && !isDone && !readOnly
            const canUndo = !readOnly && n > 3 && isDone && (stage.kind === "form" || stage.kind === "tick")
            const detail = saved?.[n]
            const clickable = expands || ticks
            return (
              <li key={stage.title}>
                <button
                  type="button"
                  disabled={!clickable || busy}
                  aria-expanded={expands ? isOpen : undefined}
                  onClick={() => (expands ? openStage(n) : setAsk({ kind: "tick", n }))}
                  className={`flex w-full items-start gap-[18px] rounded-[10px] border px-[18px] py-[14px] text-left transition-colors ${
                    isOpen
                      ? "border-[#3d53a0] bg-[#3d53a0] text-white"
                      : isDone
                        ? "border-[#34c759]/60 bg-[#e8f8ee]"
                        : "border-[#e6e6e6] bg-white"
                  } ${clickable && !isOpen ? "cursor-pointer hover:border-[#3d53a0]/50" : "cursor-default"}`}
                >
                  <CircleCheck className={`mt-[3px] size-[22px] shrink-0 ${isOpen ? "text-white" : isDone ? "text-[#34c759]" : "text-[#d4d4d4]"}`} strokeWidth={1.8} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={`flex gap-[18px] text-[17px] font-medium leading-[24px] ${isOpen ? "text-white" : isDone ? "text-[#34c759]" : "text-[#4a4a4a]"}`}>
                      <span>{two(n)}</span>
                      <span>{stage.title}</span>
                    </span>
                    <span className={`mt-[2px] block pl-[38px] text-[12px] leading-[17px] ${isOpen ? "text-white/90" : "text-[#6b6b6b]"}`}>{stage.text}</span>
                    {isDone && detail?.on && !isOpen && <span className="mt-[2px] block pl-[38px] text-[12px] leading-[17px] text-[#34c759]">Completed {detail.on}</span>}
                  </span>
                  {expands && <ChevronDown className={`mt-[3px] size-[18px] shrink-0 transition-transform ${isOpen ? "rotate-180 text-white" : "text-[#212123]"}`} aria-hidden />}
                </button>

                {isOpen && (
                  <div className="mt-[10px] rounded-[10px] bg-[#eceef0] px-[18px] pb-[18px] pt-[16px]">
                    <h3 className="text-[19px] font-medium text-[#212123]">{stage.heading}</h3>
                    {stage.fields.map((f) => (
                      <Field key={f.key} field={f} value={values[f.key]} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} disabled={readOnly || busy} />
                    ))}
                    {!readOnly && (
                      <div className="mt-[18px] flex items-center justify-between gap-3">
                        {canUndo ? (
                          <button type="button" disabled={busy} onClick={() => setAsk({ kind: "undo", n })} className="h-[40px] rounded-[8px] px-[4px] text-[14px] font-medium text-[#ff383c] hover:underline disabled:opacity-50">
                            Undo this stage
                          </button>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => submit(n)}
                          className="h-[40px] w-[131px] rounded-[8px] bg-[#f0652e] text-[15px] font-semibold text-white transition-colors hover:bg-[#d9561f] disabled:opacity-60"
                        >
                          {busy ? "Saving…" : "Save"}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {canUndo && stage.kind === "tick" && (
                  <button type="button" disabled={busy} onClick={() => setAsk({ kind: "undo", n })} className="mt-[6px] text-[13px] font-medium text-[#ff383c] hover:underline disabled:opacity-50">
                    Undo this stage
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      </aside>

      {ask && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/30 p-4" onClick={(e) => { e.stopPropagation(); setAsk(null) }}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={ask.kind === "tick" ? "Confirm stage" : "Confirm undo"}
            onClick={(e) => e.stopPropagation()}
            style={dialogPanelStyle(zoom)}
            className="flex w-full max-w-[420px] flex-col overflow-y-auto rounded-[14px] bg-white p-6 shadow-2xl"
          >
            <h3 className="text-[19px] font-semibold leading-tight text-[#212123]">{ask.kind === "tick" ? "Mark this stage as completed?" : "Undo this stage?"}</h3>
            <p className="mt-3 text-[14px] leading-[21px] text-[#656565]">
              {ask.kind === "tick" ? (
                <>
                  Stage {two(ask.n)}, <b className="text-[#212123]">{name(ask.n)}</b>, will be recorded as completed and the bidder will be told.
                </>
              ) : (
                <>
                  Stage {two(ask.n)}, <b className="text-[#212123]">{name(ask.n)}</b>, will no longer be completed and what was saved on it is removed. Other stages are not affected. The bidder will be told.
                </>
              )}
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setAsk(null)} className="h-[44px] flex-1 rounded-[8px] border border-[#d8d8d8] text-[15px] font-semibold text-[#212123] hover:bg-[#f4f4f4]">
                Cancel
              </button>
              <button
                type="button"
                onClick={confirm}
                className={`h-[44px] flex-1 rounded-[8px] text-[15px] font-semibold text-white ${ask.kind === "tick" ? "bg-[#3d53a0] hover:bg-[#33468a]" : "bg-[#ff383c] hover:bg-[#e02d31]"}`}
              >
                {ask.kind === "tick" ? "Yes, complete it" : "Yes, undo it"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
