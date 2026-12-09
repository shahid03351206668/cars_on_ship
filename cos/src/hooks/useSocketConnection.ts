import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useAuthStore } from "@/store/auth"
import { connectCosSocket, disconnectCosSocket } from "@/lib/cosSocket"

// Keeps the live socket (lib/cosSocket.ts) in step with the login state and
// turns pushed notifications into cache refreshes, so the bell and the
// notification lists update the moment something happens.

export interface PushedNotification {
  name: string
  source?: "activity_log"
  category: string
  notification_type: string
  title: string
  message?: string | null
  link?: string | null
  is_read: 0 | 1
  creation: string
}

// Everything that shows notifications re-reads when one arrives.
const NOTIFICATION_QUERY_KEYS = [
  ["header-notifications"],
  ["account-activity-logs"],
  ["cos-notifications"],
  ["cos-notifications-unread"],
]

export function useSocketConnection() {
  const sid = useAuthStore((s) => s.sid)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const queryClient = useQueryClient()

  // Connect when logged in, drop the connection on logout.
  useEffect(() => {
    if (isAuthenticated && sid) connectCosSocket(sid)
    else disconnectCosSocket()
  }, [isAuthenticated, sid])

  // A pushed notification, or the socket coming back after a drop (anything
  // sent meanwhile was missed, so re-read).
  useEffect(() => {
    const refresh = () => {
      for (const queryKey of NOTIFICATION_QUERY_KEYS) {
        queryClient.invalidateQueries({ queryKey })
      }
    }
    window.addEventListener("cosNotification", refresh)
    window.addEventListener("cosSocketConnected", refresh)
    return () => {
      window.removeEventListener("cosNotification", refresh)
      window.removeEventListener("cosSocketConnected", refresh)
    }
  }, [queryClient])
}
