import { formatPKR } from "@/lib/formatPKR"
import type { RequestCardData } from "@/lib/requestCard"

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div className="flex gap-3 text-[12px]">
      <dt className="w-[100px] shrink-0 text-[#656565]">{label}</dt>
      <dd className="min-w-0 font-semibold text-[#212123]">{value}</dd>
    </div>
  )
}

export default function ChatRequestCard({ data }: { data: RequestCardData }) {
  const title = [data.make, data.model, data.variant].filter(Boolean).join(" ") || "Car request"
  const years = [data.from_year, data.to_year].filter(Boolean).join(" - ")
  const from = formatPKR(data.from_budget)
  const to = formatPKR(data.to_budget)
  const budget = from && to ? `${from} — ${to}` : from ?? to ?? null

  return (
    <div className="w-full rounded-2xl border border-gray-200 bg-white p-4 text-[#212123] shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#F0652E]">Car request</p>
      <p className="mt-1 break-words text-[20px] font-semibold leading-tight">{title}</p>

      <dl className="mt-3 space-y-1.5 rounded-xl bg-[#EDEEF0] p-3">
        <Row label="Color Preference" value={data.colour} />
        <Row label="Series" value={years} />
        <Row label="Mileage" value={data.mileage ? `Maximum ${Number(data.mileage).toLocaleString()}` : null} />
        <Row label="Condition" value={data.condition} />
        <Row label="Target Budget" value={budget} />
      </dl>

      <p className="mt-3 text-[12px] text-[#656565]">
        I can help with this car request — let's chat.
      </p>
    </div>
  )
}
