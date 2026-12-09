import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, MessageCircleQuestion } from "lucide-react"
import toast from "react-hot-toast"
import { answerQuestion, getSellerEnquiries, type SellerEnquiry } from "@/api/adQuestions"
import { toAbsoluteImage } from "@/api/callBackRequests"
import { formatPKR } from "@/lib/formatPKR"

const MAX_ANSWER = 1000

function EnquiryCard({ enquiry }: { enquiry: SellerEnquiry }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [text, setText] = useState("")
  const image = toAbsoluteImage(enquiry.image)
  const title = [enquiry.make, enquiry.model, enquiry.year].filter(Boolean).join(" ")
  const price = formatPKR(enquiry.price)

  const send = useMutation({
    mutationFn: () => answerQuestion(enquiry.name, text.trim()),
    onSuccess: () => {
      setText("")
      toast.success("Answer sent")
      queryClient.invalidateQueries({ queryKey: ["seller-enquiries"] })
      queryClient.invalidateQueries({ queryKey: ["ad-questions", enquiry.ad] })
    },
    onError: (err: Error) => toast.error(err?.message || "Couldn't send your answer"),
  })

  return (
    <article className="rounded-[14px] bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-4 rounded-[10px] border border-gray-200 p-3">
        {image ? (
          <img src={image} alt={title} className="h-[54px] w-[88px] shrink-0 object-contain" />
        ) : (
          <div className="h-[54px] w-[88px] shrink-0 rounded bg-gray-100" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] text-[#212123]">{title || enquiry.ad}</p>
          {price && <p className="text-[15px] font-medium text-[#F0652E]">{price}</p>}
        </div>
        <button
          type="button"
          onClick={() => navigate(`/seller/car/${enquiry.ad}`)}
          className="shrink-0 rounded-[8px] bg-[#212123] px-4 py-2 text-[13px] font-medium text-white hover:bg-black"
        >
          View Details
        </button>
      </div>

      <p className="mt-5 text-[14px] font-medium text-[#212123]">Enquiry</p>
      <p className="mt-2 inline-block max-w-[90%] rounded-[10px] border border-gray-200 bg-[#FAFAFA] px-4 py-3 text-[14px] text-[#212123] sm:max-w-[60%]">
        {enquiry.question}
      </p>
      <p className="mt-1 text-[12px] text-gray-500">{enquiry.asker_name}</p>

      {enquiry.answer ? (
        <div className="mt-5 flex flex-col items-end">
          <p className="text-[14px] font-medium text-[#212123]">Your response</p>
          <p className="mt-2 max-w-[90%] rounded-[10px] bg-[#E9E9EA] px-4 py-3 text-[14px] text-[#212123] sm:max-w-[60%]">
            {enquiry.answer}
          </p>
        </div>
      ) : (
        <div className="mt-5">
          <label className="text-[14px] font-medium text-[#212123]">Answer this Enquiry</label>
          <textarea
            value={text}
            maxLength={MAX_ANSWER}
            onChange={(e) => setText(e.target.value)}
            placeholder="you will type here"
            className="mt-2 h-[110px] w-full resize-none rounded-[10px] border border-gray-300 p-4 text-[14px] outline-none placeholder:text-gray-500 focus:border-[#F0652E]"
          />
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={!text.trim() || send.isPending}
              onClick={() => send.mutate()}
              className="rounded-[8px] bg-[#F0652E] px-9 py-2 text-[13px] font-medium text-white transition hover:bg-[#d9561f] disabled:opacity-60"
            >
              {send.isPending ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

export default function Enquiries() {
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["seller-enquiries"],
    queryFn: () => getSellerEnquiries("all"),
    staleTime: 30 * 1000,
  })

  return (
    <div className="mx-auto w-full max-w-none space-y-4 py-2">
      {isLoading && (
        <div className="flex items-center justify-center py-24 text-gray-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}
      {isError && <p className="py-24 text-center text-sm text-red-500">Couldn't load enquiries. Please try again.</p>}
      {!isLoading && !isError && data.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 py-24 text-center text-[#9898A2]">
          <MessageCircleQuestion className="h-12 w-12" strokeWidth={1.25} />
          <p className="text-[18px]">No enquiries yet</p>
        </div>
      )}
      {data.map((enquiry) => (
        <EnquiryCard key={enquiry.name} enquiry={enquiry} />
      ))}
    </div>
  )
}
