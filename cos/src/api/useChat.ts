import { fetchAPIAuthPost, BASE_URL } from "./vehicles" // adjust to your actual import path

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ChatRoom {
  room_id: string
  seller: string
  buyer: string
  status: "Open" | "Closed" | "Archived"
  last_message_at: string | null
}

// The ad an Offer message-card is about — deliberately a small, flat
// shape (not the full Ad document) matching what chat._serialize_offer_card
// returns on the backend.
export interface ChatOfferAd {
  name: string
  make: string
  model: string
  year: string | number
  price: number | null
  currency?: string
  image: string | null
}

// The offer payload carried by a ChatMessage when message_type is "Offer".
export interface ChatOffer {
  name: string
  amount: number
  /** The currency the buyer typed the offer in; the binding figure is amount_in_ad_currency (in ad_currency). */
  currency?: string
  amount_in_ad_currency?: number
  ad_currency?: string
  creation: string
  status: string
  /** 1 = Priority Buyer (earliest Active offer on the ad); null when not Active. */
  rank?: number | null
  ad: ChatOfferAd
}

export interface ChatMessage {
  name: string
  room: string
  sender: string
  sender_role: "Buyer" | "Seller" | "Sales User"
  message: string
  message_type: "Text" | "File" | "System" | "Offer"
  is_read: 0 | 1
  sent_at: string
  // Present (non-null) only when message_type === "Offer".
  offer?: ChatOffer | null
}

// A room is now a conversation with a PERSON, not with an ad — no
// ad/make/model/year here anymore. The ad that originally started the
// conversation is still recorded on the backend (Chat Room.ad) but isn't
// surfaced in the inbox/chat UI.
export interface InboxRoom {
  room_id: string
  my_role: "Buyer" | "Sales User"   // what the CURRENT user is, in THIS room
  other_user: string                // the counterparty in this room
  other_user_full_name: string
  other_user_avatar: string | null
  last_message: string | null
  last_message_at: string | null
  unread_count: number
}

export interface ChatFileUploadResult {
  file_url: string
  file_name: string
  content_type?: string | null
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Buyer Profile / Saler Profile store `image` as a path relative to the
// Frappe site (e.g. "/files/avatar.jpg"), same as everywhere else in the
// app that renders a profile image (see BuyerProfileSettings.tsx /
// ProfileSettings.tsx). get_my_inbox() sources other_user_avatar from
// those doctypes instead of User.user_image, so it needs the same
// BASE_URL prefixing before it'll actually load in an <img>.
function toAbsoluteFileUrl(path: string | null): string | null {
  if (!path) return null
  return path.startsWith("http") ? path : `${BASE_URL}${path}`
}

// ─── API calls ────────────────────────────────────────────────────────────────

/**
 * Get or create a Chat Room between the current user (buyer) and a
 * seller. `ad_id` is used server-side to resolve who the seller is (and
 * is stored on the room purely as "the ad this conversation started
 * from") — it does NOT create a new room if these two users already
 * have one open. Returns that shared room_id either way.
 */
export async function getOrCreateChatRoom(
  adId: string,
  sellerUser: string
): Promise<string> {
  const response = await fetchAPIAuthPost(
    "cars_on_ship.chat.get_or_create_room",
    { ad_id: adId, seller: sellerUser }
  )
  return (response as { room_id: string }).room_id
}

/**
 * Same as getOrCreateChatRoom, but for conversations that aren't about
 * any specific Ad at all — e.g. a Request Car sent to a chosen importer.
 * Omits ad_id entirely (the backend's seller-only branch doesn't require
 * it) rather than passing a fake Ad id.
 */
export async function getOrCreateChatRoomWithSeller(
  sellerUser: string
): Promise<string> {
  const response = await fetchAPIAuthPost(
    "cars_on_ship.chat.get_or_create_room",
    { seller: sellerUser }
  )
  return (response as { room_id: string }).room_id
}

/**
 * Fetch paginated messages for a room.
 * Pass `before` (ISO timestamp) for infinite-scroll upward pagination.
 */
/**
 * Seller-safe version of getOrCreateChatRoom() for the "Message" button
 * on the seller's Offers page. That function always treats the CALLER
 * as the buyer (fine for buyer-side pages), which is backwards for a
 * seller replying to someone else's offer — this hits the
 * offer_id-keyed backend endpoint instead, which resolves the offer's
 * actual buyer and confirms the caller owns the ad before returning the
 * shared room_id.
 */
export async function getOrCreateChatRoomForOffer(offerId: string): Promise<string> {
  const response = await fetchAPIAuthPost(
    "cars_on_ship.chat.get_or_create_room_for_offer",
    { offer_id: offerId }
  )
  return (response as { room_id: string }).room_id
}

export async function getMessages(
  roomId: string,
  limit = 30,
  before?: string
): Promise<ChatMessage[]> {
  const payload: Record<string, string> = {
    room_id: roomId,
    limit: String(limit),
  }
  if (before) payload.before = before
  const response = await fetchAPIAuthPost(
    "cars_on_ship.chat.get_messages",
    payload
  )
  return response as ChatMessage[]
}

/**
 * Send a message to a room.
 *   - Defaults to a plain "Text" message.
 *   - Pass messageType="File" with `message` set to a JSON string
 *     (e.g. JSON.stringify({ url, name, type })) for file/image
 *     attachments — see uploadChatFile() below.
 *   - Pass messageType="Offer" with `offer` set to an Offer doc name to
 *     share one of the buyer's own offers as a card in the chat. The
 *     backend re-derives everything else (amount, ad, status) server
 *     side and verifies the offer actually belongs to the sender and is
 *     for the seller in this room — the id is the only thing that needs
 *     to travel from here.
 */
export async function sendMessage(
  roomId: string,
  message: string,
  messageType: "Text" | "File" | "Offer" = "Text",
  offer?: string
): Promise<{ message_id: string }> {
  const payload: Record<string, string> = {
    room_id: roomId,
    message,
    message_type: messageType,
  }
  // Only included when actually provided — avoids sending an `offer` key
  // at all on Text/File messages, and avoids the "string | undefined
  // isn't assignable to Record<string, string>" type error from passing
  // offer: undefined directly.
  if (offer) payload.offer = offer

  const response = await fetchAPIAuthPost("cars_on_ship.chat.send_message", payload)
  return response as { message_id: string }
}

/**
 * Upload a file to be shared in a chat room. The file is stored as a
 * private ERPNext File attached to the Chat Room and the returned
 * `file_url` is what you pass into sendMessage() (as JSON, with
 * messageType="File") to actually post it as a chat message.
 *
 * NOTE: this uses XMLHttpRequest directly (instead of fetchAPIAuthPost)
 * because it needs multipart/form-data + upload progress. It assumes
 * cookie-based session auth + Frappe's CSRF token convention
 * (window.frappe.csrf_token / window.csrf_token). If fetchAPIAuthPost
 * uses a different auth scheme (e.g. an Authorization bearer header),
 * mirror that here instead.
 */
export async function uploadChatFile(
  roomId: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<ChatFileUploadResult> {
  const formData = new FormData()
  formData.append("room_id", roomId)
  formData.append("file", file)

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/method/cars_on_ship.chat.upload_chat_file", true)
    xhr.withCredentials = true

    const csrfToken =
      (window as unknown as { frappe?: { csrf_token?: string } }).frappe
        ?.csrf_token ??
      (window as unknown as { csrf_token?: string }).csrf_token
    if (csrfToken) {
      xhr.setRequestHeader("X-Frappe-CSRF-Token", csrfToken)
    }

    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText)
          resolve((json.message ?? json) as ChatFileUploadResult)
        } catch {
          reject(new Error("Failed to parse upload response"))
        }
      } else {
        try {
          const json = JSON.parse(xhr.responseText)
          reject(
            new Error(
              json._server_messages || json.exception || "Upload failed"
            )
          )
        } catch {
          reject(new Error("Upload failed"))
        }
      }
    }
    xhr.onerror = () => reject(new Error("Network error during upload"))
    xhr.send(formData)
  })
}

/**
 * Fetch the current user's unified inbox — every room where they are
 * a participant, whether they're the buyer or the seller in that room.
 * Used by both BuyerMessages.tsx and SellerMessages.tsx so switching
 * dashboards never hides existing conversations.
 *
 * other_user_full_name / other_user_avatar are resolved server-side from
 * Saler Profile (when I'm the Buyer) or Buyer Profile (when I'm the
 * Sales User) — not the User doctype — so this reflects the actual
 * profile info people fill in, not their raw Frappe user account. The
 * avatar path is converted to an absolute URL here since it comes back
 * as a site-relative path.
 */
export async function getMyInbox(): Promise<InboxRoom[]> {
  const response = await fetchAPIAuthPost("cars_on_ship.chat.get_my_inbox", {})
  const rooms = response as InboxRoom[]
  return rooms.map((room) => ({
    ...room,
    other_user_avatar: toAbsoluteFileUrl(room.other_user_avatar),
  }))
}

/**
 * Mark all messages in a room as read.
 */
export async function markRoomRead(roomId: string): Promise<void> {
  await fetchAPIAuthPost("cars_on_ship.chat.mark_room_read", {
    room_id: roomId,
  })
}



export async function getActiveDealPartners(): Promise<string[]> {
  const response = await fetchAPIAuthPost("cars_on_ship.api.get_active_deal_partners", {})
  return response as string[]
}
 