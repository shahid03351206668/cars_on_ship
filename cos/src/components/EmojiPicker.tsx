import { useEffect, useRef } from "react"

const EMOJI_CATEGORIES: { label: string; emojis: string[] }[] = [
  {
    label: "Smileys",
    emojis: [
      "😀", "😁", "😂", "🤣", "😊", "🙂", "😉", "😍",
      "😘", "😜", "🤔", "😎", "😢", "😭", "😡", "😱",
      "🥳", "👍", "👎", "🙏", "👏", "💪", "🤝", "✌️",
    ],
  },
  {
    label: "Cars & Deals",
    emojis: [
      "🚗", "🚙", "🚕", "🚓", "🚌", "🏎️", "🛣️", "⛽",
      "🔧", "🔑", "📍", "✅", "❌", "💰", "💷", "📦",
    ],
  },
  {
    label: "Objects",
    emojis: [
      "📷", "📸", "📄", "📎", "✏️", "⏰", "📅", "🔥",
      "⭐", "❤️", "🎉", "👀", "💬", "📞", "🏠", "📝",
    ],
  },
]

interface EmojiPickerProps {
  onSelect: (emoji: string) => void
  onClose: () => void
}

export default function EmojiPicker({ onSelect, onClose }: EmojiPickerProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose()
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleEscape)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleEscape)
    }
  }, [onClose])

  return (
    <div
      ref={ref}
      className="absolute bottom-14 right-0 w-72 max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg p-3 z-20"
    >
      {EMOJI_CATEGORIES.map((cat) => (
        <div key={cat.label} className="mb-2 last:mb-0">
          <p className="text-[11px] font-semibold text-gray-400 uppercase mb-1 px-1">
            {cat.label}
          </p>
          <div className="grid grid-cols-8 gap-1">
            {cat.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSelect(emoji)}
                className="text-xl leading-none hover:bg-gray-100 rounded-lg p-1.5 transition-colors"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}