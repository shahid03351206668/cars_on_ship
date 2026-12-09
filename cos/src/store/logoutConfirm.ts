import { create } from "zustand";

// The "Log out?" confirmation. It lives in a store (and is rendered once at the
// app root) so every Logout button — app, buyer, seller, importer, auction —
// asks the same way: `ask(logout)` opens it, and `logout` runs only on "Log out".
interface LogoutConfirmState {
  onConfirm: (() => void) | null;
  ask: (onConfirm: () => void) => void;
  hide: () => void;
}

export const useLogoutConfirm = create<LogoutConfirmState>((set) => ({
  onConfirm: null,
  ask: (onConfirm) => set({ onConfirm }),
  hide: () => set({ onConfirm: null }),
}));
