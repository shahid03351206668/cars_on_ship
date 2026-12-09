import { create } from "zustand"
import { persist } from "zustand/middleware"

const MAX_RECENT = 20

// The Japanese auction lots a user opened, newest first, with when each was last viewed.
// Kept in this browser, per user name, so one browser can hold several people's lists.
interface Watched {
  ids: string[]
  viewedAt: Record<string, number>
}

interface State {
  byUser: Record<string, Watched>
  addLot: (user: string, lotId: string) => void
  clearAll: (user: string) => void
}

export const useRecentlyWatchedLots = create<State>()(
  persist(
    (set) => ({
      byUser: {},
      addLot: (user, lotId) =>
        set((state) => {
          const mine = state.byUser[user] ?? { ids: [], viewedAt: {} }
          const ids = [lotId, ...mine.ids.filter((x) => x !== lotId)].slice(0, MAX_RECENT)
          const viewedAt: Record<string, number> = { ...mine.viewedAt, [lotId]: Date.now() }
          Object.keys(viewedAt).forEach((k) => {
            if (!ids.includes(k)) delete viewedAt[k]
          })
          return { byUser: { ...state.byUser, [user]: { ids, viewedAt } } }
        }),
      clearAll: (user) => set((state) => ({ byUser: { ...state.byUser, [user]: { ids: [], viewedAt: {} } } })),
    }),
    { name: "cos-recently-watched-lots" },
  ),
)
