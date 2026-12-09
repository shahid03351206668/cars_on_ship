// The live connection, owned by the React app so a normal frontend deploy is
// all it takes. Uses the Socket.IO client the page already loads from the CDN
// (window.io) — no extra npm dependency.
//
// The socket server checks the session id with Frappe and puts this browser in
// the logged-in user's private room; chat messages and notifications addressed
// to that user are re-dispatched here as window events (chatMessage,
// cosNotification) so any component can listen without touching the socket.

import { BASE_URL } from "@/api/vehicles"

interface SocketLike {
  on(event: string, handler: (payload: unknown) => void): void
  disconnect(): void
}

declare global {
  interface Window {
    io?: (url: string, options: Record<string, unknown>) => SocketLike
  }
}

let socket: SocketLike | null = null
let currentSid: string | null = null

const dispatch = (name: string, detail: unknown) =>
  window.dispatchEvent(new CustomEvent(name, { detail }))

export function disconnectCosSocket() {
  if (socket) socket.disconnect()
  socket = null
  currentSid = null
}

export function connectCosSocket(sid: string) {
  if (!sid || (socket && currentSid === sid)) return

  if (!window.io) {
    console.warn("[Socket] Socket.IO client script is not loaded — live updates are off")
    return
  }

  disconnectCosSocket()
  currentSid = sid

  const s = window.io(BASE_URL, { path: "/cos-socket/", auth: { sid } })
  socket = s

  s.on("connect", () => {
    console.log("[Socket] connected — live updates on")
    dispatch("cosSocketConnected", {})
  })
  s.on("connect_error", (err) => {
    console.warn("[Socket] connection failed:", (err as Error)?.message ?? err)
  })
  s.on("chat_message", (data) => dispatch("chatMessage", data))
  s.on("notification", (data) => {
    console.log("[Socket] notification received")
    dispatch("cosNotification", data)
  })
}
