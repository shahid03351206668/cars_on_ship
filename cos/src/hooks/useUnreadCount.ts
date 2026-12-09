import { useEffect, useRef, useState } from "react"
import { fetchAPIAuthPost } from "../api/vehicles"
import type { SocketMessageData } from "./useChatSocket"

async function fetchUnreadTotal(): Promise<number> {
  const response = await fetchAPIAuthPost(
    "cars_on_ship.chat.get_unread_total",
    {}
  )
  return (response as { total: number }).total
}

export function useUnreadCount(currentUser: string): number {
  const [total, setTotal] = useState(0)

  // Keep currentUser in a ref so event listeners always see the latest value
  // without needing to re-register themselves
  const currentUserRef = useRef(currentUser)
  useEffect(() => {
    currentUserRef.current = currentUser
  }, [currentUser])

  // Stable fetch function via ref — never changes, so no dependency issues
  const fetchTotalRef = useRef(async () => {
    if (!currentUserRef.current) return
    try {
      const count = await fetchUnreadTotal()
      console.log("[useUnreadCount] fetched total:", count)
      setTotal(count)
    } catch (e) {
      console.error("[useUnreadCount] fetchTotal failed:", e)
    }
  })

  // On mount — fetch once
  useEffect(() => {
    console.log("[useUnreadCount] mounted, currentUser:", currentUser)
    fetchTotalRef.current()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // On window focus — re-fetch
  useEffect(() => {
    const onFocus = () => fetchTotalRef.current()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [])

  // Socket: new message from other user → increment locally
  useEffect(() => {
    const handleChatMessage = (event: Event) => {
      const data = (event as CustomEvent<SocketMessageData>).detail
      if (data.sender === currentUserRef.current) return
      console.log("[useUnreadCount] chatMessage from other user, incrementing")
      setTotal((prev) => prev + 1)
    }
    window.addEventListener("chatMessage", handleChatMessage)
    return () => window.removeEventListener("chatMessage", handleChatMessage)
  }, [])

  // Room marked read → re-fetch from backend
  useEffect(() => {
    const handleRoomRead = () => {
      console.log("[useUnreadCount] roomMarkedRead fired, re-fetching...")
      fetchTotalRef.current()
    }
    window.addEventListener("roomMarkedRead", handleRoomRead)
    return () => window.removeEventListener("roomMarkedRead", handleRoomRead)
  }, [])

  return total
}