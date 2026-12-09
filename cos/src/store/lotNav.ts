import { create } from "zustand"

// The lots shown in the results list the person just opened a lot from, in order,
// so the lot page's Previous / Next buttons can step through them.
interface LotNavState {
  ids: string[]
  setIds: (ids: string[]) => void
}

export const useLotNav = create<LotNavState>((set) => ({
  ids: [],
  setIds: (ids) => set({ ids }),
}))
