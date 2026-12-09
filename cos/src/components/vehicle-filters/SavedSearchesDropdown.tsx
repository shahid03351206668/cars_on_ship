// Saved Searches list shown under the "Saved Searches" link in the home
// filter panel (Figma 3412:17207). Click a row to run that search; the bin
// deletes it (and any alert on it).

import { Trash2 } from "lucide-react"
import { useAuthStore } from "@/store/auth"
import { useSavedSearches, useSavedSearchActions } from "@/hooks/useSavedSearches"
import type { SearchFilters } from "@/api/savedSearches"
import { buildSearchSummary } from "@/utils/searchSummary"

export default function SavedSearchesDropdown({
  onApply,
}: {
  onApply: (filters: SearchFilters) => void
}) {
  const { isAuthenticated } = useAuthStore()
  const { data: saved = [], isLoading } = useSavedSearches()
  const { remove } = useSavedSearchActions()

  let body: React.ReactNode
  if (!isAuthenticated) {
    body = <p className="px-4 py-3 text-[16px] text-[#656565]">Log in to see your saved searches.</p>
  } else if (isLoading) {
    body = (
      <div className="space-y-2 p-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[44px] animate-pulse rounded-[9px] bg-gray-100" />
        ))}
      </div>
    )
  } else if (saved.length === 0) {
    body = (
      <p className="px-4 py-3 text-[16px] text-[#656565]">
        No saved searches yet. Search for a car and choose “Save this Search”.
      </p>
    )
  } else {
    body = (
      <ul className="max-h-[300px] overflow-y-auto divide-y divide-[#D8D8D8]">
        {saved.map((s) => (
          <li key={s.name}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => onApply(s.filters)}
              onKeyDown={(e) => { if (e.key === "Enter") onApply(s.filters) }}
              className="group flex h-[44px] cursor-pointer items-center gap-3 rounded-[9px] px-4 font-['Karla',sans-serif] text-[16px] font-medium text-[#656565] transition-colors hover:bg-[#F0652E]/5 hover:text-[#F0652E]"
            >
              <span className="min-w-0 flex-1 truncate">{s.title || buildSearchSummary(s.filters)}</span>
              <button
                type="button"
                aria-label="Delete saved search"
                disabled={remove.isPending}
                onClick={(e) => { e.stopPropagation(); remove.mutate(s.name) }}
                className="shrink-0 text-[#141B34] disabled:opacity-40"
              >
                <Trash2 className="h-[18px] w-[18px]" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="absolute left-0 right-0 top-full z-[9999] mt-2 rounded-[12px] bg-white p-2 shadow-[6px_20px_26px_rgba(0,0,0,0.15)]">
      {body}
    </div>
  )
}
