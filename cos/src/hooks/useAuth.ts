import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  loginUser,
  registerUser,
  switchToBuyer,
  createBuyerProfile,
} from "../api/auth";
import type {
  LoginPayload,
  RegisterPayload,
  AuthUser,
  BuyerProfileSetupPayload,
} from "../api/auth";
import { useAuthStore } from "../store/auth";
import { syncRecentlyWatchedToAuthState } from "../store/useRecentlyWatched";
import { useWelcomeStore } from "../store/welcome";

// ─── useLogin ─────────────────────────────────────────────────

const STAFF_DESK_URL = "https://carsonship.com/app/cars-on-ship";

// After a login/register the visitor stays on the page they were on, unless
// a `redirectTo` is given. `onSuccess` lets the caller close its login dialog.
export const useLogin = (redirectTo?: string, onSuccess?: () => void) => {
  const setUser = useAuthStore((s: { setUser: (user: AuthUser) => void }) => s.setUser);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: LoginPayload) => {
      // Kill any existing Frappe session so the new login starts clean
      await fetch(`${import.meta.env.VITE_API_BASE_URL}/api/method/logout`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
      return loginUser(payload);
    },
    onSuccess: (user: AuthUser) => {
      setUser(user);
      syncRecentlyWatchedToAuthState();
      queryClient.clear(); // drop previous user's profile/inbox/unread caches
      // Staff (System Users) work in the Frappe desk, not in this app.
      // (An Auctioneer never goes to the desk, whatever their account type says.)
      if (user.user_type === "System User" && !(user.roles ?? []).includes("Auctioneer")) {
        window.location.assign(STAFF_DESK_URL);
        return;
      }
      // An Auctioneer always lands on their own dashboard.
      if ((user.roles ?? []).includes("Auctioneer")) navigate("/auctioneer", { replace: true });
      else if (redirectTo) navigate(redirectTo, { replace: true });
      toast.success(`Logged in successfully. Welcome back, ${user.username || user.name}!`);
      onSuccess?.();
    },
  });
};

// ─── useRegister ──────────────────────────────────────────────

export const useRegister = (redirectTo?: string, onSuccess?: () => void) => {
  const setUser = useAuthStore((s: { setUser: (user: AuthUser) => void }) => s.setUser);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: RegisterPayload) => registerUser(payload),
    onSuccess: (user: AuthUser) => {
      setUser(user);
      syncRecentlyWatchedToAuthState();
      queryClient.clear();
      if (redirectTo) navigate(redirectTo, { replace: true });
      // Registering also logs the person in; the popup (rendered at the app
      // root) is what tells them the account was created.
      useWelcomeStore.getState().show();
      onSuccess?.();
    },
  });
};

// ─── useLogout ────────────────────────────────────────────────

export const useLogout = () => {
  const logout = useAuthStore((s: { logout: () => void }) => s.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return () => {
    logout();
    queryClient.clear();
    syncRecentlyWatchedToAuthState();
    navigate("/", { replace: true });
  };
};

// ─── useSwitchToBuyer ───────────────────────────────────────────
// Seller already has the Buyer role + a Buyer Profile doc — one-click switch.

export const useSwitchToBuyer = () => {
  const setUser = useAuthStore((s: { setUser: (u: AuthUser) => void }) => s.setUser);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: switchToBuyer,
    onSuccess: (user: AuthUser) => {
      setUser(user);
      queryClient.invalidateQueries({ queryKey: ["profile-snippet"] });
      navigate("/buyer", { replace: true });
    },
  });
};

// ─── useCreateBuyerProfile ──────────────────────────────────────
// First time a Seller switches to Buyer mode — collects minimal details,
// creates the Buyer Profile doc, grants the Buyer role, same account.

export const useCreateBuyerProfile = () => {
  const setUser = useAuthStore((s: { setUser: (u: AuthUser) => void }) => s.setUser);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: BuyerProfileSetupPayload) => createBuyerProfile(payload),
    onSuccess: (user: AuthUser) => {
      setUser(user);
      queryClient.invalidateQueries({ queryKey: ["profile-snippet"] });
      navigate("/buyer", { replace: true });
    },
  });
};