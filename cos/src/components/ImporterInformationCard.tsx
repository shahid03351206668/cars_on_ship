import { useState } from "react"
import { createPortal } from "react-dom"
import { Link } from "react-router-dom"
import { ArrowRight, Globe, User } from "lucide-react"
import FollowSellerButton from "@/components/FollowSellerButton"
import AuthDialog from "@/components/ui/AuthDialog"
import { useAuthStore } from "@/store/auth"

interface ImporterProfile {
  company?: string
  full_name?: string
  website_url?: string
  creation?: string
  /** How many cars this seller has listed. */
  cars_imported?: number
  /** e.g. "within 2 hours" — worked out from how fast they answer chats. */
  response_time?: string | null
  /** The seller chose to hide who they are. */
  hide_identity?: number | boolean
}

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <>
      <dt className="font-light text-white/90">{label}</dt>
      <dd className="font-semibold text-white">{value}</dd>
    </>
  )
}

// "Importer information" card on the ad pages: who the seller is, how long
// they've been around, and the Follow button (followers get a notification
// when the seller posts a new ad).
export default function ImporterInformationCard({
  sellerProfile,
  sellerUser,
  location,
}: {
  sellerProfile?: ImporterProfile
  sellerUser?: string | null
  location?: string
}) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [showAuthDialog, setShowAuthDialog] = useState(false)

  const year = sellerProfile?.creation ? new Date(sellerProfile.creation).getFullYear() : NaN
  const websiteUrl = sellerProfile?.website_url
  // Only when the seller ticked "hide identity" on their profile: no name and
  // no profile link. Otherwise their name (company, else full name) is shown.
  const hidden = !!sellerProfile?.hide_identity
  const identity = hidden ? "Identity Hidden" : sellerProfile?.company || sellerProfile?.full_name || "Seller"
  const imported = sellerProfile?.cars_imported
  const response = sellerProfile?.response_time

  const profileLinkClass =
    "flex w-full items-center justify-between gap-3 border-t border-white/20 px-6 py-4 text-left text-[16px] font-semibold transition-colors hover:text-[#F0652E]"
  const profileLinkBody = (
    <>
      <span className="flex items-center gap-3">
        <User className="h-[22px] w-[22px]" strokeWidth={1.5} />
        View Profile
      </span>
      <ArrowRight className="h-[22px] w-[22px]" strokeWidth={1.75} />
    </>
  )

  return (
    <div className="overflow-hidden rounded-[14px] bg-[#212123] text-white">
      <div className="px-6 pb-6 pt-6">
        <h3 className="text-[22px] font-medium leading-tight sm:text-[24px]">Importer information</h3>

        <span className="mt-5 inline-block max-w-full truncate rounded-[8px] bg-[#4A4A4C] px-4 py-2.5 text-[16px] font-light">
          {identity}
        </span>

        <dl className="mt-5 grid grid-cols-[120px_1fr] gap-x-3 gap-y-3 text-[15px] sm:grid-cols-[135px_1fr]">
          <Row label="Seller since:" value={Number.isNaN(year) ? null : String(year)} />
          <Row label="Location:" value={location} />
          <Row
            label="Import history:"
            value={imported != null ? `${imported.toLocaleString()} ${imported === 1 ? "Car" : "Cars"} Imported` : null}
          />
          <Row label="Response:" value={response ? `Usually replies ${response}` : null} />
        </dl>
      </div>

      {websiteUrl && (
        <a
          href={websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 border-t border-white/20 px-6 py-4 text-[16px] font-semibold transition-colors hover:text-[#F0652E]"
        >
          <span className="flex items-center gap-3">
            <Globe className="h-[22px] w-[22px]" strokeWidth={1.5} />
            Visit seller website
          </span>
          <ArrowRight className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </a>
      )}

      {sellerUser && !hidden && (
        // The profile page needs an account: guests get the login dialog instead of being sent home.
        isAuthenticated ? (
          <Link to={`/buyer/importerdetail/${encodeURIComponent(sellerUser)}`} className={profileLinkClass}>
            {profileLinkBody}
          </Link>
        ) : (
          <button type="button" onClick={() => setShowAuthDialog(true)} className={profileLinkClass}>
            {profileLinkBody}
          </button>
        )
      )}

      <div className="flex justify-end border-t border-white/20 px-6 py-5">
        <FollowSellerButton seller={sellerUser} tone="importer" />
      </div>

      {showAuthDialog &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
            onClick={() => setShowAuthDialog(false)}
          >
            <div
              className="relative grid w-full max-w-[900px] overflow-hidden rounded-[7px] bg-white shadow-2xl md:grid-cols-2"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setShowAuthDialog(false)}
                className="absolute right-4 top-4 z-10 text-lg text-gray-400 transition-colors hover:text-gray-700"
                aria-label="Close dialog"
              >
                ✕
              </button>
              <AuthDialog onClose={() => setShowAuthDialog(false)} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
