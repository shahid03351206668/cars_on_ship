import { useState } from "react"
import { Loader2, Plus, UserCheck, UserPlus } from "lucide-react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import { useAuthStore } from "@/store/auth"
import AuthDialog from "@/components/ui/AuthDialog"
import { followSeller, getFollowStatus, unfollowSeller, type FollowState } from "@/api/cosNotifications"

// Follow / Following for a seller. Followers get a notification whenever the
// seller posts a new ad. Hidden on your own profile and ads.
export default function FollowSellerButton({
  seller,
  tone = "light",
  className = "",
}: {
  seller?: string | null
  /** "dark" for the dark seller cards; "importer" is the orange button in the Importer information card. */
  tone?: "light" | "dark" | "importer"
  className?: string
}) {
  const { user, isAuthenticated, hasHydrated } = useAuthStore()
  const queryClient = useQueryClient()
  const [showLogin, setShowLogin] = useState(false)

  const isSelf = !!user?.name && user.name === seller
  const queryKey = ["follow-status", seller, user?.name ?? "guest"]

  const { data } = useQuery({
    queryKey,
    queryFn: () => getFollowStatus(seller as string),
    enabled: !!seller && !isSelf,
    staleTime: 1000 * 60,
  })

  const toggle = useMutation({
    mutationFn: (follow: boolean) => (follow ? followSeller(seller as string) : unfollowSeller(seller as string)),
    onSuccess: (state: FollowState, follow) => {
      queryClient.setQueryData(queryKey, state)
      toast.success(follow ? "You'll be notified when this seller posts a new car" : "Unfollowed")
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again."),
  })

  if (!seller || isSelf) return null

  const following = !!data?.following
  const followers = data?.followers ?? 0

  const handleClick = () => {
    if (!hasHydrated || toggle.isPending) return
    if (!isAuthenticated) {
      setShowLogin(true)
      return
    }
    toggle.mutate(!following)
  }

  const importer = tone === "importer"
  const idle = importer
    ? "bg-[#F0652E] text-white hover:bg-[#d9561f]"
    : tone === "dark"
      ? "border border-white text-white hover:bg-white/10"
      : "border border-[#F0652E] text-[#F0652E] hover:bg-[#F0652E]/5"
  const active = importer
    ? "border border-white/40 bg-white/10 text-white hover:bg-white/20"
    : tone === "dark"
      ? "bg-white text-[#212123] hover:bg-gray-200"
      : "bg-[#212123] text-white hover:bg-black"

  return (
    <>
      <div className={`inline-flex items-center gap-3 ${className}`}>
        <button
          type="button"
          onClick={handleClick}
          disabled={toggle.isPending}
          aria-pressed={following}
          className={`inline-flex items-center gap-2 rounded-[8px] font-medium transition-colors disabled:opacity-60 ${
            importer ? "h-12 px-5 text-[18px]" : "h-9 px-4 text-[14px]"
          } ${following ? active : idle}`}
        >
          {toggle.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : importer ? (
            following ? <UserCheck className="h-[22px] w-[22px]" strokeWidth={1.5} /> : <UserPlus className="h-[22px] w-[22px]" strokeWidth={1.5} />
          ) : following ? (
            <UserCheck className="h-4 w-4" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          {following ? "Following" : "Follow"}
        </button>
        {followers > 0 && (
          <span
            className={`text-[13px] ${importer ? "order-first text-white/70" : tone === "dark" ? "text-gray-300" : "text-[#656565]"}`}
          >
            {followers.toLocaleString()} {followers === 1 ? "follower" : "followers"}
          </span>
        )}
      </div>

      {showLogin && <AuthDialog onClose={() => setShowLogin(false)} />}
    </>
  )
}
