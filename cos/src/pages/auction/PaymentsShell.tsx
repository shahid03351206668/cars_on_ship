import { useState } from "react"
import { Calendar, ChevronDown, Search } from "lucide-react"

// The filter bar of the two money pages (General Purchase, Payments & Invoice).

export interface Filter {
  chassis: string
  all: boolean
  from: string
  to: string
  display: string
}

const inputCls = "h-[41px] w-full rounded-[10px] border border-[#d8d8d8] bg-white px-[14px] text-[14px] text-[#2e2e2e] outline-none focus:border-[#3d53a0]"

export function Filters({ options, onSearch }: { options: readonly string[]; onSearch: (f: Filter) => void }) {
  const [f, setF] = useState<Filter>({ chassis: "", all: true, from: "", to: "", display: options[0] })
  const set = (p: Partial<Filter>) => setF((o) => ({ ...o, ...p }))
  const label = "mb-[6px] block text-[18px] font-medium text-[#212123]"
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(f)
      }}
      className="flex flex-wrap items-end gap-x-6 gap-y-4 rounded-[10px] bg-white px-5 py-4"
    >
      <label className="w-full sm:w-[244px]">
        <span className={label}>Chassis No</span>
        <input value={f.chassis} onChange={(e) => set({ chassis: e.target.value })} placeholder="Chassis No" className={inputCls} />
      </label>
      <div>
        <span className={label}>Date:</span>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex h-[41px] cursor-pointer items-center gap-2 text-[18px] font-medium text-[#212123]">
            <input type="checkbox" checked={f.all} onChange={(e) => set({ all: e.target.checked })} className="size-[20px] accent-[#3d53a0]" />
            All Time
          </label>
          {(["from", "to"] as const).map((k) => (
            <label key={k} className="relative block w-[176px]">
              <span className="sr-only">{k === "from" ? "From" : "To"}</span>
              <input
                type="date"
                disabled={f.all}
                value={f[k]}
                onChange={(e) => set({ [k]: e.target.value })}
                className={`${inputCls} pr-9 disabled:bg-[#f4f4f4] disabled:text-[#9a9a9a]`}
              />
              <Calendar className="pointer-events-none absolute right-3 top-1/2 size-[17px] -translate-y-1/2 text-[#212123]" strokeWidth={1.5} />
            </label>
          ))}
        </div>
      </div>
      <label className="w-full sm:w-[244px]">
        <span className={label}>Display</span>
        <span className="relative block">
          <select value={f.display} onChange={(e) => set({ display: e.target.value })} className={`${inputCls} appearance-none pr-9`}>
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-[20px] -translate-y-1/2" strokeWidth={1.5} />
        </span>
      </label>
      <button type="submit" className="flex h-[41px] items-center gap-2 rounded-[8.7px] bg-[#f0652e] px-5 text-[15.6px] font-medium text-white">
        <Search className="size-[15px]" /> Search
      </button>
    </form>
  )
}
