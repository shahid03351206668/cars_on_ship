import { useEffect } from "react"
import { createPortal } from "react-dom"
import { Download, X } from "lucide-react"
import toast from "react-hot-toast"
import { BASE_URL } from "@/api/vehicles"

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp"])
const OFFICE_EXTENSIONS = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"])

function resolveUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  return new URL(path, BASE_URL).toString()
}

function extensionOf(path: string): string {
  const clean = path.split("?")[0].split("#")[0]
  const parts = clean.split(".")
  return parts.length > 1 ? (parts.pop() as string).toLowerCase() : ""
}

// The `download` attribute is ignored for cross-origin links, so the file is
// fetched as a blob to force a real download.
async function downloadReport(url: string, filename: string) {
  try {
    const res = await fetch(url, { credentials: "include" })
    if (!res.ok) throw new Error("Failed to fetch file")
    const blobUrl = URL.createObjectURL(await res.blob())
    const link = document.createElement("a")
    link.href = blobUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(blobUrl)
  } catch {
    toast.error("Failed to download report")
  }
}

// The auction sheet in a popup over the current page: images and PDFs show
// right there, Word/Excel files through Google's viewer, and there is always a
// Download button.
export default function AuctionReportDialog({
  report,
  onClose,
}: {
  report: string
  onClose: () => void
}) {
  const url = resolveUrl(report)
  const ext = extensionOf(report)
  const filename = report.split("/").pop() || "auction-report"

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previous
    }
  }, [onClose])

  let body
  if (IMAGE_EXTENSIONS.has(ext)) {
    body = <img src={url} alt="Auction sheet" className="mx-auto max-h-[70vh] w-auto max-w-full object-contain" />
  } else if (ext === "pdf") {
    body = <iframe src={url} title="Auction sheet" className="h-[70vh] w-full rounded-lg border border-gray-200" />
  } else if (OFFICE_EXTENSIONS.has(ext)) {
    body = (
      <iframe
        src={`https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`}
        title="Auction sheet"
        className="h-[70vh] w-full rounded-lg border border-gray-200"
      />
    )
  } else {
    body = (
      <p className="py-16 text-center text-sm text-gray-500">
        This file can't be previewed here. Use the Download button to open it.
      </p>
    )
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Auction sheet"
        className="relative flex max-h-[90vh] w-full max-w-[820px] flex-col rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-[18px] font-semibold text-[#212123]">Auction Sheet</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadReport(url, filename)}
              className="flex items-center gap-2 rounded-[8px] border border-[#D8D8D8] px-4 py-2 text-sm font-medium text-[#212123] hover:bg-gray-50"
            >
              <Download className="h-4 w-4" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#212123] hover:bg-gray-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">{body}</div>
      </div>
    </div>,
    document.body
  )
}
