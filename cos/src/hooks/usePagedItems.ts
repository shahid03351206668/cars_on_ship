import { useState } from "react"

// Splits a list into pages. `resetKey` identifies the current filter/search:
// when it changes the list goes back to page 1 (worked out while rendering,
// so no effect is needed).
export function usePagedItems<T>(items: T[], resetKey: string, perPage: number, initialPage = 1) {
  const [state, setState] = useState({ key: resetKey, page: initialPage })

  const requested = state.key === resetKey ? state.page : 1
  const totalPages = Math.max(1, Math.ceil(items.length / perPage))
  const page = Math.min(requested, totalPages)

  return {
    pageItems: items.slice((page - 1) * perPage, page * perPage),
    page,
    totalPages,
    setPage: (next: number) => setState({ key: resetKey, page: next }),
  }
}
