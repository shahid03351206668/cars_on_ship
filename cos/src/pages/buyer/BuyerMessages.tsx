import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Send, Plus, Smile, ChevronLeft, Loader2, MessagesSquare } from "lucide-react";
import {
  getMessages,
  sendMessage,
  getMyInbox,
  markRoomRead,
  uploadChatFile,
  getActiveDealPartners,
  type ChatMessage,
  type ChatOffer,
  type InboxRoom,
} from "../../api/useChat";
import toast from "react-hot-toast";
import { useAuthStore } from "../../store/auth";
import { useChatSocket } from "../../hooks/useChatSocket"
import { zonedTimeToUtc, utcToZonedString, SYSTEM_TIMEZONE } from "../../lib/timezone"
import EmojiPicker from "../../components/EmojiPicker";
import ChatAttachment from "../../components/ChatAttachment";
import ChatRequestCard from "../../components/ChatRequestCard";
import ChatAdCard from "../../components/ChatAdCard";
import { parseAdCard } from "../../lib/adCard";
import { isRequestCardMessage, parseRequestCard } from "../../lib/requestCard";
import ChatMessageOffer from "../../components/ui/ChatMessageOffer";

// ─── File upload constraints (kept in sync with the backend) ─────────────────
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ACCEPTED_FILE_TYPES = ".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.txt";

// ─── Helpers ──────────────────────────────────────────────────────────────────
//
// `sent_at` is a naive Frappe datetime string in SYSTEM_TIMEZONE
// (Europe/London) — not UTC, not the viewer's own zone. zonedTimeToUtc
// resolves the real UTC instant first (same fix as notifications.ts's
// formatNotificationTime), and everything below then formats that
// instant with NO explicit `timeZone` option — letting the browser show
// it in whatever zone the viewer's own device is actually set to, same
// as `formatNotificationTime`'s approach, rather than a stored profile
// preference that can go stale or be unset.

// Sorts the inbox so the conversation with the most recent activity is
// always first — getMyInbox() already returns rows pre-sorted by
// COALESCE(last_message_at, creation) DESC on the backend, but every
// subsequent in-place update to the `inbox` state (sending a message, an
// offer card, a file, or a socket-pushed incoming message all use
// setInbox(prev => prev.map(...))) preserves array order rather than
// re-sorting it. Without this, a room that just became the most recent
// stays wherever it was until the page reloads and re-fetches. Applied
// once, right before rendering, rather than after every setInbox call
// site — a single point of truth is much harder to accidentally miss.
function sortInboxByRecency(rooms: InboxRoom[]): InboxRoom[] {
  return [...rooms].sort((a, b) => {
    const aTime = a.last_message_at ? zonedTimeToUtc(a.last_message_at, SYSTEM_TIMEZONE)?.getTime() ?? 0 : 0
    const bTime = b.last_message_at ? zonedTimeToUtc(b.last_message_at, SYSTEM_TIMEZONE)?.getTime() ?? 0 : 0
    return bTime - aTime
  })
}

function avatarFallback(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function groupByDate(messages: ChatMessage[]) {
  const groups: { date: string; messages: ChatMessage[] }[] = [];
  for (const msg of messages) {
    // Group by calendar day as seen on the viewer's own device — resolve
    // the true instant first (sent_at is naive London time), then let the
    // browser format it in its own local zone (no explicit timeZone).
    const instant = zonedTimeToUtc(msg.sent_at, SYSTEM_TIMEZONE);
    const date = instant
      ? instant.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
      : "";
    const last = groups[groups.length - 1];
    if (last && last.date === date) {
      last.messages.push(msg);
    } else {
      groups.push({ date, messages: [msg] });
    }
  }
  return groups;
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

function Avatar({
  src,
  name,
  size = 40,
}: {
  src?: string | null;
  name: string;
  size?: number;
}) {
  const [imgError, setImgError] = useState(false);
  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        style={{ width: size, height: size }}
        className="rounded-full object-cover flex-shrink-0"
        onError={() => setImgError(true)}
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      className="rounded-full bg-gray-300 flex items-center justify-center text-gray-600 font-semibold flex-shrink-0"
    >
      {avatarFallback(name || "?")}
    </div>
  );
}

// ─── Inbox Item ───────────────────────────────────────────────────────────────

function InboxItem({
  room,
  isActive,
  onClick,
  formatInboxTime,
}: {
  room: InboxRoom;
  isActive: boolean;
  onClick: () => void;
  formatInboxTime: (iso: string | null) => string;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 text-left rounded-[14px] bg-white border transition-shadow duration-200 ${
        isActive
          ? "border-transparent shadow-[0_10px_28px_rgba(0,0,0,0.14)]"
          : "border-[#D8D8D8] hover:bg-gray-50"
      }`}
    >
      <Avatar
        src={room.other_user_avatar}
        name={room.other_user_full_name || room.other_user}
        size={44}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-black truncate">
            {room.other_user_full_name || room.other_user}
          </span>
          <span className="text-[11px] text-gray-400 flex-shrink-0">
            {formatInboxTime(room.last_message_at)}
          </span>
        </div>
        <p className="text-xs text-black truncate mt-0.5">
          {room.last_message || "No messages yet"}
        </p>
      </div>
      {room.unread_count > 0 && (
        <span className="w-5 h-5 rounded-full bg-[#FC7844] text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
          {room.unread_count > 9 ? "9+" : room.unread_count}
        </span>
      )}
    </button>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BuyerMessages() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  // The same page is the Auction User's Messages (/auction/messages): no buyer-only links there.
  const inAuction = window.location.pathname.startsWith("/auction");

  const roomIdFromUrl = searchParams.get("room");
  const sellerFromUrl = searchParams.get("seller");

  const [activeRoomId, setActiveRoomId] = useState<string | null>(
    roomIdFromUrl,
  );

  const [inbox, setInbox] = useState<InboxRoom[]>([]);
  const [inboxLoading, setInboxLoading] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [hasOlder, setHasOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [sidebarTab, setSidebarTab] = useState<"chat" | "deals">(
    "chat",
  );

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  const currentUser = useAuthStore((s) => s.user?.name) ?? "";

  // ── Timestamp display ─────────────────────────────────────────────────────
  // sent_at / last_message_at are naive strings in SYSTEM_TIMEZONE
  // (Europe/London) — zonedTimeToUtc resolves the real instant first, same
  // as formatNotificationTime. No explicit `timeZone` is passed to the
  // toLocale*/String calls below, so the browser shows it in whatever zone
  // the viewer's own device is actually set to.
  const formatTime = useCallback(
    (iso: string) => {
      const instant = zonedTimeToUtc(iso, SYSTEM_TIMEZONE);
      if (!instant) return "";
      return instant.toLocaleString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    [],
  );

  const formatInboxTime = useCallback(
    (iso: string | null) => {
      if (!iso) return "";
      const instant = zonedTimeToUtc(iso, SYSTEM_TIMEZONE);
      if (!instant) return "";
      const now = new Date();
      const sameDay =
        instant.getFullYear() === now.getFullYear() &&
        instant.getMonth() === now.getMonth() &&
        instant.getDate() === now.getDate();
      if (sameDay) {
        return instant.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        });
      }
      return instant.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    },
    [],
  );

  const activeRoom = inbox.find((r) => r.room_id === activeRoomId) ?? null;

  // ── "My Deals" inbox filter ──────────────────────────────────────────────
  // Every user id the current user has an ACTIVE offer with, in either
  // direction — as the buyer, or as the seller on their own ad (see
  // get_active_deal_partners() in api.py). Needed because this inbox is
  // unified (a room's other_user can be someone I'm buying from OR
  // someone buying from me), so "does this conversation have a live deal"
  // can't be answered from myActiveOffers alone (that only covers offers
  // *I* made as a buyer).
  const { data: activeDealPartners = [] } = useQuery({
    queryKey: ["activeDealPartners"],
    queryFn: getActiveDealPartners,
    staleTime: 1000 * 60,
  });
  const activeDealPartnerSet = useMemo(() => new Set(activeDealPartners), [activeDealPartners]);

  // ── Load inbox ──────────────────────────────────────────────────────────────
  const loadInbox = useCallback(async () => {
    try {
      setInboxLoading(true);
      const data = await getMyInbox();
      setInbox(data);
    } catch {
      // silently fail
    } finally {
      setInboxLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  // ── Load messages ───────────────────────────────────────────────────────────
  const loadMessages = useCallback(async (roomId: string) => {
    setMessagesLoading(true)
    setHasOlder(true)
    try {
      const data = await getMessages(roomId, 30)
      setMessages(data.reverse())
      await markRoomRead(roomId)
      setInbox((prev) =>
        prev.map((r) =>
          r.room_id === roomId ? { ...r, unread_count: 0 } : r
        )
      )
      window.dispatchEvent(new CustomEvent("roomMarkedRead"))
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "Failed to load messages")
    } finally {
      setMessagesLoading(false)
    }
  }, [])

  useEffect(() => {
    if (activeRoomId) {
      loadMessages(activeRoomId);
    }
  }, [activeRoomId, loadMessages]);

  useEffect(() => {
    setShowEmojiPicker(false);
  }, [activeRoomId]);

  // ── Scroll to bottom ────────────────────────────────────────────────────────
  const messagesLoadingRef = useRef(messagesLoading)
  useEffect(() => { messagesLoadingRef.current = messagesLoading }, [messagesLoading])

  const loadingOlderRef = useRef(loadingOlder)
  useEffect(() => { loadingOlderRef.current = loadingOlder }, [loadingOlder])

  useEffect(() => {
    if (!messagesLoading && !loadingOlderRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "instant" })
    }
  }, [messagesLoading])

  useEffect(() => {
    if (!messagesLoadingRef.current && !loadingOlderRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages])

  // ── Real-time socket subscription ───────────────────────────────────────────
  const handleIncomingMessage = useCallback(
    (data: {
      room_id: string
      message_id: string
      sender: string
      sender_role: "Buyer" | "Seller" | "Sales User"
      message: string
      message_type: "Text" | "File" | "System" | "Offer"
      sent_at: string
      offer?: ChatOffer | null
    }) => {
      setMessages((prev) => {
        if (prev.some((m) => m.name === data.message_id)) return prev
        return [
          ...prev,
          {
            name: data.message_id,
            room: data.room_id,
            sender: data.sender,
            sender_role: data.sender_role,
            message: data.message,
            message_type: data.message_type ?? "Text",
            is_read: 0,
            sent_at: data.sent_at,
            offer: data.offer ?? undefined,
          },
        ]
      })

      setInbox((prev) =>
        prev.map((r) => {
          if (r.room_id !== data.room_id) return r
          const isActiveRoom = data.room_id === activeRoomId
          const preview =
            data.message_type === "File"
              ? "📎 Attachment"
              : data.message_type === "Offer"
                ? "🏷️ Offer"
                : isRequestCardMessage(data.message)
                  ? "🚗 Car request"
                  : data.message
          return {
            ...r,
            last_message: preview,
            last_message_at: data.sent_at,
            unread_count: isActiveRoom ? 0 : r.unread_count + 1,
          }
        })
      )

      markRoomRead(data.room_id)
        .then(() => window.dispatchEvent(new CustomEvent("roomMarkedRead")))
        .catch(() => {})
    },
    [activeRoomId],
  )

  useChatSocket({
    activeRoomId,
    currentUser,
    onMessage: handleIncomingMessage,
  })

  // ── Load older messages ─────────────────────────────────────────────────────
  const handleLoadOlder = async () => {
    if (!activeRoomId || !hasOlder || loadingOlder || messages.length === 0)
      return;
    const oldest = messages[0].sent_at;
    setLoadingOlder(true);
    try {
      const older = await getMessages(activeRoomId, 30, oldest);
      if (older.length === 0) {
        setHasOlder(false);
      } else {
        setMessages((prev) => [...older.reverse(), ...prev]);
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  // ── Send text message ───────────────────────────────────────────────────────
  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || !activeRoomId || sending) return;
    setInputText("");
    setSending(true);

    const optimisticMsg: ChatMessage = {
      name: `temp-${Date.now()}`,
      room: activeRoomId,
      sender: currentUser,
      sender_role: activeRoom?.my_role ?? "Buyer",
      message: text,
      message_type: "Text",
      is_read: 0,
      sent_at: utcToZonedString(new Date(), SYSTEM_TIMEZONE),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      await sendMessage(activeRoomId, text);
      setInbox((prev) =>
        prev.map((r) =>
          r.room_id === activeRoomId
            ? {
                ...r,
                last_message: text,
                last_message_at: utcToZonedString(new Date(), SYSTEM_TIMEZONE),
              }
            : r,
        ),
      );
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "Failed to send message");
      setInputText(text);
      setMessages((prev) => prev.filter((m) => m.name !== optimisticMsg.name));
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  // ── Emoji picker ────────────────────────────────────────────────────────────
  const handleEmojiSelect = (emoji: string) => {
    setInputText((prev) => prev + emoji);
    inputRef.current?.focus();
  };

  // ── File upload ─────────────────────────────────────────────────────────────
  const handleFileButtonClick = () => {
    if (!activeRoomId || uploadingFile) return;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeRoomId) return;

    if (file.size > MAX_FILE_SIZE) {
      toast.error("File is too large. Max size is 10MB");
      return;
    }

    setUploadingFile(true);
    try {
      const uploaded = await uploadChatFile(activeRoomId, file);
      const payload = JSON.stringify({
        url: uploaded.file_url,
        name: uploaded.file_name || file.name,
        type: uploaded.content_type || file.type,
      });

      await sendMessage(activeRoomId, payload, "File");

      const optimisticMsg: ChatMessage = {
        name: `temp-${Date.now()}`,
        room: activeRoomId,
        sender: currentUser,
        sender_role: activeRoom?.my_role ?? "Buyer",
        message: payload,
        message_type: "File",
        is_read: 0,
        sent_at: utcToZonedString(new Date(), SYSTEM_TIMEZONE),
      };
      setMessages((prev) => [...prev, optimisticMsg]);

      setInbox((prev) =>
        prev.map((r) =>
          r.room_id === activeRoomId
            ? {
                ...r,
                last_message: "📎 Attachment",
                last_message_at: utcToZonedString(new Date(), SYSTEM_TIMEZONE),
              }
            : r,
        ),
      );
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "Failed to upload file");
    } finally {
      setUploadingFile(false);
    }
  };

  // ── Select room ─────────────────────────────────────────────────────────────
  const handleSelectRoom = (room: InboxRoom) => {
    setActiveRoomId(room.room_id);
    setSearchParams({
      room: room.room_id,
      seller: room.other_user,
    });
  };

  // ── Mobile: back from an open conversation to the inbox list ───────────────
  // Below `md` the sidebar and chat panel are mutually exclusive (one
  // screen at a time), same pattern as WhatsApp Web / most chat apps.
  // This clears the active room WITHOUT calling navigate(-1), which is
  // reserved for leaving the page entirely.
  const handleBackToInbox = () => {
    setActiveRoomId(null);
    setSearchParams({});
  };

  const grouped = groupByDate(messages);
  const sortedInbox = sortInboxByRecency(inbox);
  // "My Deals" narrows the (already-recency-sorted) inbox down to only
  // conversations with a live active offer behind them, in either
  // direction — see activeDealPartnerSet above.
  const visibleInbox = sidebarTab === "deals"
    ? sortedInbox.filter((room) => activeDealPartnerSet.has(room.other_user))
    : sortedInbox;

  return (
    <div data-fill-page data-fixed-page className="flex min-h-[420px] flex-1 overflow-hidden rounded-[20px] bg-[#EBEBEB]">
      {/* ── Sidebar ─────────────────────────────────────────────────────────────
          Below md: full width, and hidden entirely once a room is open
          (chat panel takes over the whole screen). From md up: fixed
          width, always visible side-by-side with the chat panel — same
          as the original design. */}
      <div
        className={`
          ${activeRoomId ? "hidden md:flex" : "flex"}
          w-full md:w-72 lg:w-80 xl:w-96 flex-shrink-0 bg-white border-r border-gray-200 flex-col
        `}
      >
        <div className="flex h-[64px] shrink-0 items-center gap-3 bg-[#212123] px-5">
          <MessagesSquare className="h-5 w-5 text-white" strokeWidth={1.75} />
          <span className="text-base font-semibold text-white">Message</span>
        </div>

        <div className="flex items-center gap-2 px-4 pt-4 pb-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {[
            { label: "My Chat", value: "chat" as const },
            { label: "My Deals", value: "deals" as const },
          ].map((tab) => (
            <button
              key={tab.value}
              onClick={() => setSidebarTab(tab.value)}
              className={`shrink-0 whitespace-nowrap rounded-[8px] px-4 py-2 text-xs font-medium transition-colors ${
                sidebarTab === tab.value
                  ? "bg-[#212123] text-white"
                  : "bg-[#D9D9D9] text-[#212123] hover:bg-[#CFCFCF]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {inboxLoading ? (
            <div className="flex flex-col gap-3 p-4">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="flex items-center gap-3 animate-pulse">
                  <div className="w-11 h-11 rounded-full bg-gray-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 bg-gray-200 rounded w-3/4" />
                    <div className="h-2.5 bg-gray-100 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : visibleInbox.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 gap-2 px-6 text-center">
              <span className="text-[24px]">💬</span>
              <p className="text-xs text-gray-400">
                {sidebarTab === "deals"
                  ? "No active deals yet."
                  : inAuction ? "No conversations yet." : "No conversations yet. Message a seller from My Offers."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 px-4 py-3">
              {visibleInbox.map((room) => (
                <InboxItem
                  key={room.room_id}
                  room={room}
                  isActive={room.room_id === activeRoomId}
                  onClick={() => handleSelectRoom(room)}
                  formatInboxTime={formatInboxTime}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Chat panel ──────────────────────────────────────────────────────── */}
      {activeRoomId ? (
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className="flex h-[64px] shrink-0 items-center gap-2 bg-[#212123] px-3 sm:gap-3 sm:px-6">
            {/* Mobile-only back button — returns to the inbox list instead
                of leaving the page. Hidden at md+ since both panes are
                visible together there, so there's nothing to "go back" to. */}
            <button
              onClick={handleBackToInbox}
              className="md:hidden text-gray-400 hover:text-white transition-colors shrink-0"
              aria-label="Back to conversations"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <p className="truncate text-[20px] font-normal text-white sm:text-[26px]">
                {activeRoom?.other_user_full_name ||
                  activeRoom?.other_user ||
                  sellerFromUrl ||
                  "Seller"}
              </p>
            </div>
          </div>

          <div
            ref={messagesContainerRef}
            className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-1 bg-[#EBEBEB] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
          >
            {hasOlder && messages.length >= 30 && (
              <div className="flex justify-center mb-3">
                <button
                  onClick={handleLoadOlder}
                  disabled={loadingOlder}
                  className="text-xs text-gray-400 hover:text-gray-600 px-4 py-1.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 transition-colors"
                >
                  {loadingOlder ? "Loading..." : "Load older messages"}
                </button>
              </div>
            )}

            {messagesLoading ? (
              <div className="flex flex-col items-center justify-center h-48 gap-3">
                <div className="w-7 h-7 border-[3px] border-[#FC7844] border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-gray-400">Loading messages...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 gap-2">
                <span className="text-[30px]">👋</span>
                <p className="text-sm text-gray-400">Start the conversation!</p>
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.date}>
                  <div className="flex items-center justify-center my-4">
                    <span className="text-[11px] text-black bg-gray-100 px-3 py-1 rounded-full">
                      {group.date}
                    </span>
                  </div>

                  {group.messages.map((msg) => {
                    const isMine = msg.sender === currentUser;
                    return (
                      <div
                        key={msg.name}
                        className={`flex items-end gap-2 mb-2 ${
                          isMine ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        {!isMine ? (
                          <Avatar
                            src={activeRoom?.other_user_avatar}
                            name={
                              activeRoom?.other_user_full_name ||
                              activeRoom?.other_user ||
                              "Seller"
                            }
                            size={32}
                          />
                        ) : (
                          <div className="w-8 h-8 flex-shrink-0" />
                        )}

                        {/* Offer messages skip the normal chat-bubble
                            styling (dark bg, narrow max-w, padding) —
                            ChatMessageOffer supplies its own card
                            background/border, and flex-1 lets it fill the
                            row the same way the offers panel above does,
                            instead of shrink-wrapping to a small box. */}
                        {msg.message_type === "Offer" ? (
                          <div className="flex-1 min-w-0">
                            {msg.offer ? (
                              <ChatMessageOffer offer={msg.offer} isMine={isMine} />
                            ) : (
                              <div className="px-3.5 py-2.5 rounded-2xl text-sm bg-gray-900 text-white italic opacity-70">
                                Offer unavailable
                              </div>
                            )}
                          </div>
                        ) : parseAdCard(msg.message) ? (
                          <div className="flex-1 min-w-0">
                            <ChatAdCard data={parseAdCard(msg.message)!} />
                          </div>
                        ) : parseRequestCard(msg.message) ? (
                          <div className="flex-1 min-w-0 max-w-[92%] sm:max-w-[420px]">
                            <ChatRequestCard data={parseRequestCard(msg.message)!} />
                          </div>
                        ) : (
                          /* max-w steps down as the viewport grows: wide on
                              mobile so bubbles use the narrow screen sensibly,
                              progressively narrower on larger screens so line
                              length stays readable instead of stretching
                              edge-to-edge on big monitors. */
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] lg:max-w-[65%] xl:max-w-[55%] dwide:max-w-[45%] px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl text-sm leading-relaxed ${
                              isMine
                                ? "bg-gray-900 text-white rounded-br-sm"
                                : "bg-white text-gray-900 rounded-bl-sm shadow-sm border border-gray-100"
                            }`}
                          >
                            {msg.message_type === "File" ? (
                              <ChatAttachment message={msg.message} isMine={isMine} />
                            ) : (
                              msg.message
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <p className="text-center text-[11px] text-black mt-1 mb-3">
                    {group.messages.length > 0
                      ? formatTime(
                          group.messages[group.messages.length - 1].sent_at,
                        )
                      : ""}
                  </p>
                </div>
              ))
            )}
            {uploadingFile && (
              <div className="flex items-center justify-end gap-2 mb-2">
                <div className="max-w-[85%] sm:max-w-[75%] lg:max-w-[65%] xl:max-w-[55%] dwide:max-w-[45%] px-4 py-2.5 rounded-2xl rounded-br-sm text-sm bg-gray-900/70 text-white flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Uploading file...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="relative flex items-center gap-3 border-t border-[#D6D6D6] bg-[#EBEBEB] px-4 py-3 sm:gap-4 sm:px-5">
            <button
              type="button"
              onClick={handleFileButtonClick}
              disabled={uploadingFile}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-black text-white rounded-full transition-colors disabled:opacity-40 shrink-0"
              title="Attach a file"
            >
              <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex h-[44px] min-w-0 flex-1 items-center gap-3 rounded-[10px] bg-[#F3F3F3] px-4">
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && !e.shiftKey && handleSend()
              }
              placeholder="Send message"
              className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 placeholder-gray-900 outline-none"
            />
            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              className="text-black hover:text-gray-600 transition-colors shrink-0"
              title="Emoji"
            >
              <Smile className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
            </div>
            {showEmojiPicker && (
              <EmojiPicker
                onSelect={handleEmojiSelect}
                onClose={() => setShowEmojiPicker(false)}
              />
            )}
            <button
              onClick={handleSend}
              disabled={!inputText.trim() || sending}
              className="text-black hover:text-[#FC7844] transition-colors disabled:opacity-30 shrink-0"
            >
              <Send className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>
        </div>
      ) : (
        // Empty-state placeholder — only shown at md+, since below md the
        // sidebar already occupies the full screen when no room is active
        // (there's no "beside the list" space for this to render into).
        <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-[#EBEBEB] gap-4">
          <span className="text-[36px] sm:text-5xl lg:text-6xl">💬</span>
          <p className="text-gray-500 font-medium text-base sm:text-lg">Select a conversation</p>
          {!inAuction && (
            <p className="text-sm sm:text-base text-gray-400">
              Or message a seller from{" "}
              <button
                className="text-[#FC7844] underline"
                onClick={() => navigate("/buyer/myoffer")}
              >
                My Offers
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}