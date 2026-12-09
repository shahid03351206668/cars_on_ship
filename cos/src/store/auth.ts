import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser } from "../api/auth";

export interface AuthState {
  user: AuthUser | null;
  sid: string | null;
  isAuthenticated: boolean;
  hasHydrated: boolean;
  setUser: (user: AuthUser) => void;
  logout: () => void;
  setHasHydrated: (value: boolean) => void;
}

type SetState = (
  partial: Partial<AuthState> | ((state: AuthState) => Partial<AuthState>)
) => void;

export const useAuthStore = create<AuthState>()(
  persist(
    (set: SetState) => ({
      user: null,
      sid: null,
      isAuthenticated: false,
      // Starts false on every load. Flips to true once persist has finished
      // reading back from localStorage (see onRehydrateStorage below).
      // Components that gate an action on auth state (e.g. the favorite
      // heart button) should wait for this before trusting
      // isAuthenticated/user — otherwise there's a brief window right after
      // page load/navigation where isAuthenticated is still its initial
      // `false`, even for an already-logged-in user, and any click in that
      // window incorrectly looks like a guest.
      hasHydrated: false,

      setUser: (user: AuthUser) =>
        set({ user, sid: user.sid, isAuthenticated: true }),

      logout: () => {
        fetch(`${import.meta.env.VITE_API_BASE_URL}/api/method/logout`, {
          credentials: "include",
        }).catch(() => {});
        set({ user: null, sid: null, isAuthenticated: false });
      },

      setHasHydrated: (value: boolean) => set({ hasHydrated: value }),
    }),
    {
      name: "cos-auth",
      partialize: (state: AuthState): Partial<AuthState> => ({
        user: state.user,
        sid: state.sid,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);