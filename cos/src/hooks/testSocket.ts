import { useEffect } from "react"

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SocketMessageData {
  room_id: string
  message_id: string
  sender: string
  sender_role: "Buyer" | "Seller" | "Sales User"
  message: string
  sent_at: string
}

export interface AppSocket {
  connected: boolean
  emit: (event: string, ...args: unknown[]) => void
  on: (event: string, handler: (...args: unknown[]) => void) => void
  off: (event: string, handler: (...args: unknown[]) => void) => void
}

interface ExtendedSocket extends AppSocket {
  onAny?: (handler: (event: string, ...args: unknown[]) => void) => void
  id?: string
}

interface SocketTestUtils {
  getStatus: () => void
  subscribeToRoom: (roomId: string) => void
  unsubscribeFromRoom: (roomId: string) => void
  sendTestMessage: (roomId: string, message: string) => void
  simulateIncomingMessage: (data: SocketMessageData) => void
  listenerCount: (event: string) => number
  clearAllListeners: () => void
  logAllEvents: boolean
}

interface ExtendedWindow extends Window {
  appSocket?: ExtendedSocket
  __socketTestUtils?: SocketTestUtils
}

declare const window: ExtendedWindow

// ─── Socket Test Utilities ─────────────────────────────────────────────────────

function initializeSocketTestUtils(): SocketTestUtils {
  const eventLog: Map<string, number> = new Map()
  let logAllEventsFlag = false

  const utils: SocketTestUtils = {
    getStatus: () => {
      const socket = window.appSocket
      console.group('🔍 Socket Status')
      console.log('Connected:', socket?.connected ?? false)
      console.log('Socket ID:', socket?.id ?? 'N/A')
      console.log('Event Log:', Object.fromEntries(eventLog))
      console.groupEnd()
    },

    subscribeToRoom: (roomId: string) => {
      const socket = window.appSocket
      if (!socket) {
        console.error('❌ Socket not initialized')
        return
      }
      console.log(`📍 [Test] Subscribing to room: ${roomId}`)
      socket.emit('task_subscribe', roomId)
    },

    unsubscribeFromRoom: (roomId: string) => {
      const socket = window.appSocket
      if (!socket) {
        console.error('❌ Socket not initialized')
        return
      }
      console.log(`📍 [Test] Unsubscribing from room: ${roomId}`)
      socket.emit('task_unsubscribe', roomId)
    },

    sendTestMessage: (roomId: string, message: string) => {
      const socket = window.appSocket
      if (!socket) {
        console.error('❌ Socket not initialized')
        return
      }
      const testData: SocketMessageData = {
        room_id: roomId,
        message_id: `test_${Date.now()}`,
        sender: 'test_user',
        sender_role: 'Sales User',
        message,
        sent_at: new Date().toISOString(),
      }
      console.log('📤 [Test] Emitting chat_message:', testData)
      socket.emit('chat_message', testData)
    },

    simulateIncomingMessage: (data: SocketMessageData) => {
      console.log('📥 [Test] Simulating incoming message:', data)
      window.dispatchEvent(
        new CustomEvent('chatMessage', { detail: data })
      )
      eventLog.set(
        'chat_message_simulated',
        (eventLog.get('chat_message_simulated') ?? 0) + 1
      )
    },

    listenerCount: (event: string) => {
      const count = eventLog.get(event) ?? 0
      console.log(`📊 Event "${event}" fired ${count} times`)
      return count
    },

    clearAllListeners: () => {
      console.log('🧹 [Test] Clearing all test listeners')
      eventLog.clear()
    },

    get logAllEvents(): boolean {
      return logAllEventsFlag
    },

    set logAllEvents(value: boolean) {
      logAllEventsFlag = value
      console.log(`📡 Event logging: ${value ? 'ON' : 'OFF'}`)
    },
  }

  return utils
}

/**
 * Development hook to expose socket test utilities to the browser console.
 */
export function useSocketTestUtils(): void {
  useEffect(() => {
    if (!window.__socketTestUtils) {
      window.__socketTestUtils = initializeSocketTestUtils()
      console.log('✅ Socket test utils initialized')
      console.log('📋 Available commands:')
      console.log('  - window.__socketTestUtils?.getStatus()')
      console.log('  - window.__socketTestUtils?.subscribeToRoom(roomId)')
      console.log('  - window.__socketTestUtils?.unsubscribeFromRoom(roomId)')
      console.log('  - window.__socketTestUtils?.sendTestMessage(roomId, message)')
      console.log('  - window.__socketTestUtils?.simulateIncomingMessage(data)')
      console.log('  - window.__socketTestUtils?.listenerCount(event)')
      console.log('  - window.__socketTestUtils?.clearAllListeners()')
      console.log('  - window.__socketTestUtils?.logAllEvents = true/false')
    }

    const socket = window.appSocket
    if (socket?.onAny) {
      socket.onAny((event: string, ...args: unknown[]) => {
        if (window.__socketTestUtils?.logAllEvents) {
          console.log(`📡 [SOCKET EVENT] ${event}:`, args)
        }
      })
    }
  }, [])
}

// ─── Chat Socket Hook ─────────────────────────────────────────────────────────

interface UseChatSocketParams {
  activeRoomId: string | null
  currentUser: string
  onMessage: (data: SocketMessageData) => void
}

/**
 * Subscribes to a Chat Room via Frappe's socket.io
 */
export function useChatSocket({
  activeRoomId,
  currentUser,
  onMessage,
}: UseChatSocketParams): void {
  useEffect(() => {
    if (!activeRoomId) return

    const socket = window.appSocket
    if (!socket) {
      console.warn("[Chat] window.appSocket not available")
      return
    }

    let joined = false

    const joinRoom = () => {
      if (joined) return
      console.log("[Chat] Subscribing to room:", activeRoomId)
      socket.emit("task_subscribe", activeRoomId)
      joined = true
    }

    const handleChatMessage = (...args: unknown[]) => {
      const data = args[0] as SocketMessageData
      if (!data || data.room_id !== activeRoomId) return
      if (data.sender === currentUser) return
      console.log("[Chat] Message received:", data)
      onMessage(data)
    }

    if (socket.connected) {
      joinRoom()
    } else {
      socket.on("connect", joinRoom)
    }

    socket.on("chat_message", handleChatMessage)

    return () => {
      if (joined) {
        console.log("[Chat] Unsubscribing from room:", activeRoomId)
        socket.emit("task_unsubscribe", activeRoomId)
      }
      socket.off("connect", joinRoom)
      socket.off("chat_message", handleChatMessage)
    }
  }, [activeRoomId, currentUser, onMessage])
}