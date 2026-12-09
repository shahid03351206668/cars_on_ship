import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import { authGet, authPost, getCsrfToken, getStoredSid } from "./auth"

// The Auctioneer's own profile (doctype Auctioneer Profile), through cars_on_ship.auctioneer.
const BASE_URL = import.meta.env.VITE_API_BASE_URL as string
const method = (name: string) => `/api/method/cars_on_ship.auctioneer.${name}`
export const PROFILE_KEY = ["auctioneer", "profile"]

export interface AuctioneerProfile {
  full_name: string
  image: string
  email: string
  employee_code: string
  designation: string
  joining_date: string // "2025-01-15"
  country: string
  mobile_number: string
  office_tel: string
  office_fax: string
  port: string
  completion: number // percent of the profile that is filled in
  security: {
    password_changed_on: string
    last_login: { ip: string; at: string } | null
  }
}

export type ProfileChanges = Partial<
  Pick<AuctioneerProfile, "full_name" | "employee_code" | "designation" | "email" | "joining_date" | "country" | "mobile_number" | "office_tel" | "office_fax" | "port" | "image">
>

export const useAuctioneerProfile = () =>
  useQuery({ queryKey: PROFILE_KEY, queryFn: () => authGet<AuctioneerProfile>(method("get_profile")), staleTime: 5 * 60 * 1000, retry: false })

export const useUpdateProfile = (done = "Your profile was saved") => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (changes: ProfileChanges) => authPost<AuctioneerProfile>(method("update_profile"), changes),
    onSuccess: (data) => {
      qc.setQueryData(PROFILE_KEY, data)
      toast.success(done, { duration: 2500 })
    },
    onError: (e: Error) => toast.error(e.message, { duration: 2500 }),
  })
}

export interface LoginEntry {
  ip: string
  at: string
}

export const useLoginHistory = (enabled: boolean) =>
  useQuery({ queryKey: [...PROFILE_KEY, "logins"], queryFn: () => authGet<LoginEntry[]>(method("get_login_history")), enabled, staleTime: 0 })

/** Uploads a picture and returns its address on the server. */
export async function uploadPhoto(file: File): Promise<string> {
  const sid = getStoredSid()
  const body = new FormData()
  body.append("file", file)
  body.append("is_private", "0")
  const res = await fetch(`${BASE_URL}/api/method/upload_file`, {
    method: "POST",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken(), ...(sid ? { "X-Frappe-Session-Id": sid } : {}) },
    body,
  })
  const url = res.ok ? ((await res.json()) as { message?: { file_url?: string } }).message?.file_url : undefined
  if (!url) throw new Error("The picture couldn't be uploaded. Please try again.")
  return url
}
