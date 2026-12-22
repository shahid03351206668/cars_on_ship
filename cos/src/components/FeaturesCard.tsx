import { Check } from "lucide-react"

/** The "Features" card at the bottom of a car's detail page: the features saved on the Ad, three to a row. */
export default function FeaturesCard({ features }: { features?: string[] }) {
  const list = (features ?? []).filter(Boolean)
  if (!list.length) return null

  return (
    <div className="rounded-[7px] bg-white p-6 sm:p-8">
      <h2 className="mb-6 text-[28px] font-semibold leading-none text-[#212123]">Features</h2>
      <ul className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((f) => (
          <li key={f} className="flex items-start gap-4 text-[17px] leading-6 text-[#212123]">
            <span className="mt-[1px] flex size-6 shrink-0 items-center justify-center rounded-full bg-[#F0652E]">
              <Check className="size-3.5 text-white" strokeWidth={3} />
            </span>
            <span className="min-w-0 break-words">{f}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
