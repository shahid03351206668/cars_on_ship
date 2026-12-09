import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, MessageCircleQuestion } from "lucide-react"
import toast from "react-hot-toast"
import { askQuestion, getAdQuestions, MAX_QUESTION_LENGTH } from "@/api/adQuestions"

function initial(name: string) {
  return (name.trim()[0] || "?").toUpperCase()
}

function formatDate(creation: string) {
  const d = new Date(creation.replace(" ", "T"))
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

function Avatar({ name, tone }: { name: string; tone: "buyer" | "seller" }) {
  return (
    <span
      className={`mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ${
        tone === "seller" ? "bg-[#F0652E]" : "bg-[#3F4F9B]"
      }`}
    >
      {initial(name)}
    </span>
  )
}

// "Questions about this vehicle": anyone reads it, a signed-in buyer asks.
// `canAsk` is false for the seller's own ad; `onLoginRequired` opens the login
// prompt for guests (omit it where everyone is already signed in).
export default function AdQuestionsSection({
  adName,
  isAuthenticated,
  canAsk = true,
  onLoginRequired,
}: {
  adName: string
  isAuthenticated: boolean
  canAsk?: boolean
  onLoginRequired?: () => void
}) {
  const queryClient = useQueryClient()
  const [text, setText] = useState("")
  const [page, setPage] = useState(1)

  const { data, isLoading, isError } = useQuery({
    queryKey: ["ad-questions", adName, page],
    queryFn: () => getAdQuestions(adName, page),
    staleTime: 15 * 1000,
    placeholderData: (prev) => prev,
  })

  const ask = useMutation({
    mutationFn: () => askQuestion(adName, text.trim()),
    onSuccess: () => {
      setText("")
      setPage(1)
      queryClient.invalidateQueries({ queryKey: ["ad-questions", adName] })
      toast.success("Question sent — the seller will be notified")
    },
    onError: (err: Error) => toast.error(err?.message || "Couldn't send your question"),
  })

  const submit = () => {
    if (!isAuthenticated) return onLoginRequired?.()
    if (!text.trim() || ask.isPending) return
    ask.mutate()
  }

  const items = data?.items ?? []
  const pages = data?.pages ?? 1

  return (
    <section className="flex max-h-[700px] flex-col rounded-[14px] bg-white px-6 py-7 shadow-sm sm:px-8">
      <h3 className="shrink-0 text-[26px] font-medium leading-tight text-[#212123]">Questions about this vehicle</h3>

      {canAsk ? (
        <div className="mt-6 shrink-0">
          <label htmlFor="ad-question" className="mb-2 block text-[15px] text-[#212123]">
            Your Question
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <input
                id="ad-question"
                value={text}
                maxLength={MAX_QUESTION_LENGTH}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                onFocus={() => !isAuthenticated && onLoginRequired?.()}
                placeholder="Enter your Question here"
                className="h-[44px] w-full rounded-[8px] border border-[#999DA5] px-4 pr-20 text-[14px] text-[#212123] outline-none placeholder:text-gray-500 focus:border-[#F0652E]"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13px] text-gray-500">
                {text.length}/{MAX_QUESTION_LENGTH}
              </span>
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={ask.isPending || (isAuthenticated && !text.trim())}
              className="h-[44px] rounded-[8px] bg-[#F0652E] px-7 text-[16px] font-medium text-white transition hover:bg-[#d9561f] disabled:opacity-60"
            >
              {ask.isPending ? "Sending…" : "Ask Question"}
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-[14px] text-gray-500">
          Buyers can ask questions here and you answer them from Enquiries.
        </p>
      )}

      <div className="orange-scroll mt-6 min-h-0 flex-1 overflow-y-auto pr-3">
      {isLoading && <p className="py-10 text-center text-sm text-gray-400">Loading questions…</p>}
      {isError && <p className="py-10 text-center text-sm text-red-500">Couldn't load questions.</p>}

      {!isLoading && !isError && items.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 py-10 text-center text-[13px] leading-5 text-[#212123]">
          <MessageCircleQuestion className="h-7 w-7" strokeWidth={1.4} />
          <p>
            There are no questions yet.
            <br />
            Ask the seller and their answer will show here.
          </p>
        </div>
      )}

      {items.length > 0 && (
        <ul className="divide-y divide-gray-200">
          {items.map((q) => (
            <li key={q.name} className="space-y-5 py-6 first:pt-0">
              <div className="flex gap-3">
                <Avatar name={q.asker_name} tone="buyer" />
                <div className="min-w-0">
                  <p className="break-words text-[16px] text-[#212123]">{q.question}</p>
                  <p className="mt-1 text-[13px] text-gray-500">
                    {q.asker_name} - {formatDate(q.asked_on)}
                  </p>
                </div>
              </div>
              {q.answer ? (
                <div className="flex gap-3">
                  <Avatar name={q.answered_by_name || "S"} tone="seller" />
                  <div className="min-w-0">
                    <p className="break-words text-[16px] text-[#212123]">{q.answer}</p>
                    <p className="mt-1 text-[13px] text-gray-500">
                      {q.answered_by_name || "Seller"}
                      {q.answered_within ? ` - Answered ${q.answered_within}` : ""}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="pl-[34px] text-[13px] italic text-gray-400">Waiting for the seller's answer</p>
              )}
            </li>
          ))}
        </ul>
      )}
      </div>

      {pages > 1 && (
        <nav className="mt-4 flex shrink-0 items-center justify-end gap-1 text-[14px]">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="flex h-9 w-9 items-center justify-center disabled:opacity-30"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPage(n)}
              className={`h-9 w-9 rounded-[8px] ${n === page ? "bg-gray-100 font-medium" : "hover:bg-gray-50"}`}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="flex h-9 w-9 items-center justify-center disabled:opacity-30"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </nav>
      )}
    </section>
  )
}
