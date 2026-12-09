import { useRef } from "react"
import { X } from "lucide-react"
import toast from "react-hot-toast"

export const MAX_IMAGES = 5 // same limit as the server

// The payment screenshots of a manual deposit: pick several images, each can be removed again.
export default function ReceiptPicker({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div>
      {files.map((f, i) => (
        <div key={`${f.name}-${i}`} className="mt-[8px] flex h-[40px] items-center justify-between gap-3 rounded-[8px] border border-[#e6e6e6] bg-[#fafafa] px-[14px] text-[14px] text-[#212123]">
          <span className="truncate">{f.name}</span>
          <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))} className="shrink-0 text-[#6b6b6b] hover:text-[#d93025]">
            <X className="size-[16px]" />
          </button>
        </div>
      ))}
      {files.length < MAX_IMAGES && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => ref.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ref.current?.click() } }}
          className="mt-[8px] flex h-[46px] cursor-pointer items-center justify-between gap-3 rounded-[8px] border border-dashed border-[#bdbdbd] bg-[#fafafa] px-[16px] text-[14px] hover:bg-[#f3f3f3]"
        >
          <span className="truncate text-[#6b6b6b]">{files.length ? "Add another screenshot" : "Attach a screenshot of your payment"}</span>
          <span className="shrink-0 text-[#3d53a0]">Attach</span>
        </div>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? [])
          e.target.value = ""
          const good = picked.filter((f) => f.type.startsWith("image/") && f.size <= 5 * 1024 * 1024)
          if (good.length < picked.length) toast.error("Only images under 5 MB can be attached.", { duration: 2500 })
          if (files.length + good.length > MAX_IMAGES) toast.error(`You can attach up to ${MAX_IMAGES} images.`, { duration: 2500 })
          onChange([...files, ...good].slice(0, MAX_IMAGES))
        }}
      />
    </div>
  )
}
