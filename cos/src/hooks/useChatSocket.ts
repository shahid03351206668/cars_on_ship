import { useEffect } from "react"

export interface SocketMessageData {
  room_id: string
  message_id: string
  sender: string
  sender_role: "Buyer" | "Seller" | "Sales User"
  message: string
  message_type: "Text" | "File" | "System"
  sent_at: string
}

interface UseChatSocketParams {
  activeRoomId: string | null
  currentUser: string
  onMessage: (data: SocketMessageData) => void
}

export function useChatSocket({
  activeRoomId,
  currentUser,
  onMessage,
}: UseChatSocketParams) {
  useEffect(() => {
    if (!activeRoomId) return

    const handleChatMessage = (event: Event) => {
      const customEvent = event as CustomEvent<SocketMessageData>
      const data = customEvent.detail

      if (data.room_id !== activeRoomId) return
      if (data.sender === currentUser) return

      onMessage(data)
    }

    window.addEventListener("chatMessage", handleChatMessage)

    return () => {
      window.removeEventListener("chatMessage", handleChatMessage)
    }
  }, [activeRoomId, currentUser, onMessage])
}