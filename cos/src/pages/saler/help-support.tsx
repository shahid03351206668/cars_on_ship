// pages/SellerHelpSupport.tsx
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Search, Phone, MessageCircle, Mail, MapPin,
  AlertCircle, ChevronDown,
  Ship, Receipt, FileText, Truck, UserCog, AlertTriangle,
} from 'lucide-react'
import { getCsrfToken, BASE_URL } from "../../api/vehicles";

// ─── Types ────────────────────────────────────────────────────────────────────

interface HelpCard {
  name: string
  title: string
  sub_title: string
  question_1?: string; answer_1?: string
  question_2?: string; answer_2?: string
  question_3?: string; answer_3?: string
  question_4?: string; answer_4?: string
}

interface FAQ {
  question: string
  answer: string
}

// ─── Auth helper ──────────────────────────────────────────────────────────────

const getStoredAuth = (): { sid: string | null } => {
  try {
    const raw = localStorage.getItem("cos-auth");
    if (!raw) return { sid: null };
    const parsed = JSON.parse(raw) as { state?: { sid?: string } };
    return { sid: parsed?.state?.sid ?? null };
  } catch {
    return { sid: null };
  }
};

const authHeaders = (): Record<string, string> => {
  const { sid } = getStoredAuth();
  return {
    "X-Frappe-CSRF-Token": getCsrfToken(),
    ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
  };
};

// ─── API ──────────────────────────────────────────────────────────────────────

const getHelpCards = async (): Promise<HelpCard[]> => {
  const url = new URL(`/api/resource/Seller Help And Support`, BASE_URL);
  url.searchParams.set("fields", JSON.stringify([
    "name", "title", "sub_title",
    "question_1", "answer_1",
    "question_2", "answer_2",
    "question_3", "answer_3",
    "question_4", "answer_4",
  ]));
  url.searchParams.set("limit", "100");

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: authHeaders(),
  });

  if (!res.ok) throw new Error("Failed to fetch help cards");
  const json = await res.json();
  return (json.data as HelpCard[]) ?? [];
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const extractFAQs = (card: HelpCard): FAQ[] =>
  ([1, 2, 3, 4] as const)
    .map((n) => ({
      question: card[`question_${n}` as keyof HelpCard] as string | undefined,
      answer: card[`answer_${n}` as keyof HelpCard] as string | undefined,
    }))
    .filter((f): f is FAQ => Boolean(f.question && f.answer));

// 24×24 orange icons, no surrounding box (matches reference)
const CARD_ICONS = [
  <Ship className="w-6 h-6 text-orange-500" />,
  <Receipt className="w-6 h-6 text-orange-500" />,
  <FileText className="w-6 h-6 text-orange-500" />,
  <Truck className="w-6 h-6 text-orange-500" />,
  <UserCog className="w-6 h-6 text-orange-500" />,
  <AlertTriangle className="w-6 h-6 text-orange-500" />,
];

// ─── Static contact options ───────────────────────────────────────────────────

const CONTACT_OPTIONS = [
  { icon: <Phone className="w-5 h-5 text-orange-500" />, label: 'Phone Support', detail: 'Available: Mon–Fri, 9 AM – 6 PM' },
  { icon: <MessageCircle className="w-5 h-5 text-orange-500" />, label: 'Live Chat', detail: 'Status: Online' },
  { icon: <Mail className="w-5 h-5 text-orange-500" />, label: 'Email Support', detail: 'support@carsonship.com' },
  { icon: <MapPin className="w-5 h-5 text-orange-500" />, label: 'Office Address', detail: 'View on Map' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

function HelpCardTile({
  card,
  icon,
  isSelected,
  onClick,
}: {
  card: HelpCard
  icon: React.ReactNode
  isSelected: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`
        flex items-center gap-4 px-5 py-[18px] text-left transition-all rounded-xl border
        grow-0 shrink-0 basis-[calc(50%-8px)] md:basis-[calc(33.333%-11px)] lg:basis-[calc(25%-12px)]
        ${isSelected
          ? 'border-orange-400 bg-orange-50'
          : 'border-gray-200 bg-white hover:border-orange-300 hover:bg-orange-50/40'}
      `}
    >
      {/* Bare 24×24 orange icon — no border box */}
      <div className="shrink-0">{icon}</div>

      <div className="min-w-0">
        <p className="text-[16px] font-bold leading-tight text-black truncate">
          {card.title}
        </p>
        {card.sub_title && (
          <p className="text-[12px] text-black mt-1 leading-snug line-clamp-2">
            {card.sub_title}
          </p>
        )}
      </div>
    </button>
  )
}

function FAQItem({ faq }: { faq: FAQ }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-b border-gray-100 last:border-0">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center justify-between w-full gap-4 py-4 text-left"
      >
        <span className="text-[13px] font-medium text-gray-800">{faq.question}</span>
        <ChevronDown
          className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <p className="pb-4 text-[13px] text-gray-500 leading-relaxed">{faq.answer}</p>
      )}
    </div>
  )
}

function CardGridSkeleton() {
  return (
    <div className="flex flex-wrap justify-center gap-4 animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="h-[88px] bg-gray-100 rounded-xl grow-0 shrink-0 basis-[calc(50%-8px)] md:basis-[calc(33.333%-11px)] lg:basis-[calc(25%-12px)]"
        />
      ))}
    </div>
  )
}

function FAQSkeleton() {
  return (
    <div className="animate-pulse">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="py-4 border-b border-gray-100 last:border-0">
          <div className="h-4 bg-gray-100 rounded w-3/4" />
        </div>
      ))}
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SellerHelpSupport() {
  const [query, setQuery] = useState('')
  const [selectedCardName, setSelectedCardName] = useState<string | null>(null)

  const { data: cards = [], isLoading, isError } = useQuery({
    queryKey: ['seller-help-cards'],
    queryFn: getHelpCards,
  })

  // Live filter by card.title as the user types — case-insensitive,
  // whitespace-trimmed. Falls back to the full list when the search box
  // is empty so the page behaves exactly as before with no query.
  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return cards
    return cards.filter((c) => c.title?.toLowerCase().includes(q))
  }, [cards, query])

  // If the currently-selected card gets filtered out by a new search, fall
  // back to the first visible match instead of pointing at a hidden card.
  const effectiveSelected =
    selectedCardName && filteredCards.some((c) => c.name === selectedCardName)
      ? selectedCardName
      : filteredCards[0]?.name ?? null

  const selectedCard = filteredCards.find((c) => c.name === effectiveSelected) ?? null
  const faqs = selectedCard ? extractFAQs(selectedCard) : []

  return (
    <div className="py-2 max-w-none mx-auto space-y-5">

      {/* ── Section 1: Hero + Search + Categories ── */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">

        {/* Hero */}
        <div className="px-8 pt-8 pb-6 text-center">
          <h1 className="text-[32px] font-bold text-gray-900 tracking-tight">
            How Can We Help You Today?
          </h1>
          <p className="mt-1 text-[16px] text-[#212123]">
            Find answers, track issues, or contact our support team.
          </p>
          <form
            onSubmit={(e) => e.preventDefault()}
            className="relative max-w-lg mx-auto mt-5"
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search help articles, shipment issues, payments..."
              className="w-full pl-4 pr-28 py-2.5 rounded-lg border border-[#9c9c9c] text-[16px] text-[#212123] outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition bg-white"
            />
            <button
              type="submit"
              className="absolute right-1 top-1 bottom-1 px-4 bg-orange-500 hover:bg-orange-600 text-white rounded-md text-sm font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Search className="w-4 h-4" />
              Search
            </button>
          </form>
        </div>

        {/* Categories */}
        <div className="px-8 py-6">
          <p className="text-[18px] font-medium text-black mb-4">Quick Help Categories</p>

          {isLoading && <CardGridSkeleton />}

          {isError && (
            <div className="flex items-center gap-2 py-6 justify-center text-red-400">
              <AlertCircle className="w-4 h-4" />
              <p className="text-sm">Failed to load help categories. Please try again.</p>
            </div>
          )}

          {!isLoading && !isError && filteredCards.length === 0 && (
            <p className="text-sm text-gray-400 py-6 text-center">
              {query.trim()
                ? `No help categories match "${query.trim()}".`
                : 'No help categories available.'}
            </p>
          )}

          {!isLoading && !isError && filteredCards.length > 0 && (
            // flex-wrap + justify-center: full rows fill the width, and any
            // partial last row (e.g. 2 cards under a row of 4) is centered —
            // this also gracefully re-centers whatever subset survives a
            // search, at every breakpoint, with no layout changes needed.
            <div className="flex flex-wrap justify-center gap-4">
              {filteredCards.map((card, idx) => (
                <HelpCardTile
                  key={card.name}
                  card={card}
                  icon={CARD_ICONS[idx % CARD_ICONS.length]}
                  isSelected={effectiveSelected === card.name}
                  onClick={() => setSelectedCardName(card.name)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Section 2: FAQ ── */}
      <div className="bg-white border border-gray-200 rounded-2xl px-8 py-6">
        <p className="text-[18px] font-medium text-black mb-1">Frequently Asked Questions</p>

        {selectedCard && (
          <p className="text-[11px] text-gray-400 mb-3">
            {selectedCard.title}
            {selectedCard.sub_title ? ` · ${selectedCard.sub_title}` : ''}
          </p>
        )}

        {isLoading && <FAQSkeleton />}

        {isError && (
          <div className="flex items-center gap-2 py-6 justify-center text-red-400">
            <AlertCircle className="w-4 h-4" />
            <p className="text-sm">Failed to load FAQs. Please try again later.</p>
          </div>
        )}

        {!isLoading && !isError && faqs.length === 0 && (
          <p className="text-sm text-gray-400 py-6 text-center">No FAQs available for this category.</p>
        )}

        {!isLoading && !isError && faqs.length > 0 && (
          <div>
            {faqs.map((faq, idx) => (
              <FAQItem key={idx} faq={faq} />
            ))}
          </div>
        )}
      </div>

      {/* ── Section 3: Contact ── */}
      <div className="bg-white border border-gray-200 rounded-2xl px-8 py-6">
        <p className="text-[18px] font-medium text-black mb-4">Contact Our Support Team</p>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {CONTACT_OPTIONS.map((c) => (
            <div
              key={c.label}
              className="flex flex-col items-center gap-2.5 p-4 text-center bg-white border border-gray-200 rounded-xl  transition-all  "
            >
              <div
                className="flex items-center justify-center rounded-lg bg-white  transition-colors border border-[#9c9c9c]"
                style={{ width: 40, height: 40, border: '1px solid #000' }}
              >
                {c.icon}
              </div>
              <div>
                <p className="text-[13px] font-semibold text-black">{c.label}</p>
                <p className="text-[11px] text-black mt-0.5">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  )
}