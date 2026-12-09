import { useState } from "react"
import { useChatSocket } from "../hooks/testSocket"
import type { SocketMessageData, AppSocket } from "../hooks/testSocket"

interface AppSocketWithId extends AppSocket {
  id?: string
}

interface ExtendedWindow extends Window {
  appSocket?: AppSocketWithId
  __socketTestUtils?: {
    subscribeToRoom: (roomId: string) => void
    simulateIncomingMessage: (data: SocketMessageData) => void
  }
}

declare const window: ExtendedWindow

export function ChatTestComponent() {
  const [activeRoom, setActiveRoom] = useState<string | null>(null)
  const [messages, setMessages] = useState<SocketMessageData[]>([])
  const [testRoomId, setTestRoomId] = useState("")

  const handleMessage = (data: SocketMessageData) => {
    console.log("🎯 MESSAGE RECEIVED IN COMPONENT:", data)
    setMessages(prev => [...prev, data])
  }

  useChatSocket({
    activeRoomId: activeRoom,
    currentUser: "current_user_id",
    onMessage: handleMessage,
  })

  const subscribeToRoom = () => {
    if (testRoomId) {
      console.log("📌 Subscribing to room:", testRoomId)
      setActiveRoom(testRoomId)
    }
  }

  const unsubscribeFromRoom = () => {
    console.log("📌 Unsubscribing from room")
    setActiveRoom(null)
    setMessages([])
  }

  return (
    <div style={{ padding: "20px", border: "1px solid #ccc" }}>
      <h2>🧪 Chat Socket Test</h2>

      <div style={{ marginBottom: "20px" }}>
        <h3>Socket Status</h3>
        <p>Connected: <strong>{window.appSocket?.connected ? "✅ Yes" : "❌ No"}</strong></p>
        <p>Socket ID: <strong>{window.appSocket?.id ?? "N/A"}</strong></p>
        <p>Active Room: <strong>{activeRoom ?? "None"}</strong></p>
      </div>

      <div style={{ marginBottom: "20px" }}>
        <h3>Test Room Subscription</h3>
        <input
          type="text"
          placeholder="Enter room ID"
          value={testRoomId}
          onChange={(e) => setTestRoomId(e.target.value)}
          style={{ padding: "8px", marginRight: "10px" }}
        />
        <button onClick={subscribeToRoom} style={{ padding: "8px 16px", marginRight: "10px" }}>
          Subscribe
        </button>
        <button onClick={unsubscribeFromRoom} style={{ padding: "8px 16px" }}>
          Unsubscribe
        </button>
      </div>

      <div>
        <h3>Messages Received ({messages.length})</h3>
        <div style={{
          maxHeight: "300px",
          overflowY: "auto",
          border: "1px solid #ddd",
          padding: "10px",
          backgroundColor: "#f9f9f9"
        }}>
          {messages.length === 0 ? (
            <p style={{ color: "#999" }}>No messages yet...</p>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                style={{
                  padding: "10px",
                  marginBottom: "10px",
                  backgroundColor: "#fff",
                  border: "1px solid #eee",
                  borderRadius: "4px"
                }}
              >
                <strong>{msg.sender}</strong> ({msg.sender_role})
                <p style={{ margin: "5px 0 0 0" }}>{msg.message}</p>
                <small style={{ color: "#999" }}>{new Date(msg.sent_at).toLocaleTimeString()}</small>
              </div>
            ))
          )}
        </div>
      </div>

      <div style={{ marginTop: "20px", padding: "10px", backgroundColor: "#f0f0f0" }}>
        <h3>Console Test Commands</h3>
        <p>Copy and paste in browser console:</p>
        <code style={{ display: "block", padding: "10px", backgroundColor: "#fff", marginBottom: "10px" }}>
          window.__socketTestUtils.subscribeToRoom('{testRoomId || "room_123"}')
        </code>
        <code style={{ display: "block", padding: "10px", backgroundColor: "#fff", marginBottom: "10px" }}>
          window.__socketTestUtils.simulateIncomingMessage({JSON.stringify({
            room_id: testRoomId || "room_123",
            message_id: "msg_test",
            sender: "test_user",
            sender_role: "Buyer",
            message: "Test message",
            sent_at: new Date().toISOString()
          }, null, 2)})
        </code>
      </div>
    </div>
  )
}