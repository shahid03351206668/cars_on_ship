import { create } from "zustand";

// Whether the "account created" popup is showing. It lives in a store (and
// is rendered once at the app root) rather than inside the register dialog,
// because registering also logs the person in — which swaps the guest header
// (and the dialog in it) for the signed-in one before the popup could appear.
interface WelcomeState {
  open: boolean;
  show: () => void;
  hide: () => void;
}

export const useWelcomeStore = create<WelcomeState>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
