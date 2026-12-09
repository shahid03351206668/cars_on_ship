// store/useRecentlyWatched.ts

import { create } from "zustand"
import { persist, createJSONStorage } from "zustand/middleware"
import { useAuthStore } from "./auth"

const MAX_RECENT = 20

// ─── Key resolver ─────────────────────────────────────────────────────────────
// Reads auth state directly (outside React) so it works anywhere.
// Guest  → "cos-recently-watched-guest"
// User   → "cos-recently-watched-user-{user.name}"

function getStorageKey(): string {
  const { isAuthenticated, user } = useAuthStore.getState()
  if (isAuthenticated && user?.name) {
    return `cos-recently-watched-user-${user.name}`
  }
  return "cos-recently-watched-guest"
}

// ─── Dynamic storage adapter ──────────────────────────────────────────────────
// Zustand persist calls getItem/setItem with the store `name` as the key.
// We ignore that and resolve our own key on every call.

const dynamicStorage = createJSONStorage(() => ({
  getItem: () => localStorage.getItem(getStorageKey()),
  setItem: (_: string, value: string) => localStorage.setItem(getStorageKey(), value),
  removeItem: () => localStorage.removeItem(getStorageKey()),
}))

// ─── Store interface ──────────────────────────────────────────────────────────

interface RecentlyWatchedStore {
  adIds: string[]
  // Real per-ad "last viewed" timestamp (epoch ms), keyed by ad id. This is
  // what the "Filter by days" dropdown on the Recently Viewed page uses —
  // adIds alone only tells you order, not how long ago something was seen.
  viewedAt: Record<string, number>
  addAd: (id: string) => void
  clearAll: () => void
}

// Fills in a viewed timestamp for any id that doesn't have one yet. This
// only matters for ids stored before viewedAt existed (or if storage is
// ever corrupted/edited by hand). Treating them as "viewed just now" rather
// than leaving them undefined (which would otherwise make them sort as
// infinitely old, or crash date math) is a one-time, self-healing fallback:
// every id gets a real timestamp the moment it's actually re-viewed via
// addAd again.
function backfillViewedAt(
  adIds: string[],
  viewedAt: Record<string, number>
): Record<string, number> {
  const filled: Record<string, number> = { ...viewedAt }
  const now = Date.now()
  adIds.forEach((id) => {
    if (typeof filled[id] !== "number") filled[id] = now
  })
  return filled
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useRecentlyWatched = create<RecentlyWatchedStore>()(
  persist(
    (set) => ({
      adIds: [],
      viewedAt: {},
      addAd: (id) =>
        set((state) => {
          const now = Date.now()
          const newIds = [id, ...state.adIds.filter((x) => x !== id)].slice(0, MAX_RECENT)
          const idSet = new Set(newIds)

          // Always stamp the freshly-(re)viewed id with "now"; keep existing
          // timestamps for everything else still in the window.
          const nextViewedAt: Record<string, number> = { ...state.viewedAt, [id]: now }
          Object.keys(nextViewedAt).forEach((key) => {
            if (!idSet.has(key)) delete nextViewedAt[key]
          })

          return { adIds: newIds, viewedAt: nextViewedAt }
        }),
      clearAll: () => set({ adIds: [], viewedAt: {} }),
    }),
    {
      name: "cos-recently-watched", // placeholder — dynamicStorage ignores this
      storage: dynamicStorage,
      // Runs right after the persisted state is read back in. Mutating the
      // rehydrated `state` object here is the documented zustand-persist
      // pattern for post-processing before it's applied to the store.
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.viewedAt = backfillViewedAt(state.adIds, state.viewedAt ?? {})
        }
      },
    }
  )
)

// ─── Sync helper ──────────────────────────────────────────────────────────────
// Call this after login and after logout so the in-memory state reloads
// from the correct key for the new auth context.

export function syncRecentlyWatchedToAuthState(): void {
  const raw = localStorage.getItem(getStorageKey())
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as {
        state?: { adIds?: string[]; viewedAt?: Record<string, number> }
      }
      const adIds = parsed?.state?.adIds ?? []
      const viewedAt = backfillViewedAt(adIds, parsed?.state?.viewedAt ?? {})
      useRecentlyWatched.setState({ adIds, viewedAt })
    } catch {
      useRecentlyWatched.setState({ adIds: [], viewedAt: {} })
    }
  } else {
    useRecentlyWatched.setState({ adIds: [], viewedAt: {} })
  }
}