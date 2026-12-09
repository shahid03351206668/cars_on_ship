import { useParams, useNavigate } from 'react-router-dom'
import FollowSellerButton from '@/components/FollowSellerButton'
import { Loader2, AlertCircle, Car as CarIcon } from 'lucide-react'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { useSellerProfileDetail, useSellerAds } from '../../hooks/useVehicles'
import { BASE_URL, fetchAPIAuthPost, fetchFavoriteAds, type FavoriteAdResponse } from '../../api/vehicles'
import { CarCard } from '../../components/ui/CarCard'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resolveImage(src?: string | null): string | null {
  if (!src) return null
  return src.startsWith('http') ? src : `${BASE_URL}${src}`
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ImporterDetail() {
  const { user } = useParams<{ user: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data: profile, isLoading: profileLoading, error: profileError } = useSellerProfileDetail(user)
  const { data: ads = [], isLoading: adsLoading } = useSellerAds(user)

  // Same favorite wiring as BuyerHome's CarGrid, so the heart icon on
  // these shared CarCards actually works here too instead of being inert.
  const { data: favoriteAds = [] } = useQuery<FavoriteAdResponse[]>({
    queryKey: ['favoriteAds'],
    queryFn: fetchFavoriteAds,
    staleTime: 1000 * 60 * 5,
  })
  const favoriteAdIds = new Set(favoriteAds.map((fav) => fav.ad))

  const { mutate: toggleFavorite, isPending: isFavoritePending } = useMutation({
    mutationFn: async ({ adName }: { adName: string }) =>
      await fetchAPIAuthPost('cars_on_ship.api.toggle_favorite', { ad: adName }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['favoriteAds'] })
      queryClient.invalidateQueries({ queryKey: ['favoriteAdsCount'] })
      queryClient.invalidateQueries({ queryKey: ['favoriteAdsFull'] })
      queryClient.invalidateQueries({ queryKey: ['ads'] })
    },
  })

  if (profileLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#f8f9fa]">
        <Loader2 className="h-8 w-8 animate-spin text-[#FC7844]" />
      </div>
    )
  }

  if (profileError || !profile) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#f8f9fa]">
        <div className="text-center">
          <AlertCircle className="mx-auto mb-4 h-12 w-12 text-red-500" />
          <p className="text-gray-600">Importer not found</p>
          <button
            onClick={() => navigate('/buyer?tab=importers')}
            className="mt-4 rounded-[7px] bg-[#FC7844] px-4 py-2 text-white hover:bg-[#e86a35]"
          >
            Back
          </button>
        </div>
      </div>
    )
  }

  const avatarUrl = resolveImage(profile.image)
  const memberSince = profile.creation
    ? new Date(profile.creation).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : '—'
  const dob = profile.date_of_birth
    ? new Date(profile.date_of_birth).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : '—'

  return (
    // Set container to full screen height (h-screen) and lock main scroll (overflow-hidden)
    <div className="p-4 h-screen w-full overflow-hidden">
      <div className="h-full grid grid-cols-12 gap-6">

        {/* Left Column: Fixed Profile Section matching full height */}
        <div className="col-span-12 lg:col-span-5 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm flex flex-col justify-between overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <div className="space-y-5">
            {/* Header Name */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-[24px] font-bold text-gray-900">{profile.full_name}</h1>
              <FollowSellerButton seller={user} />
            </div>

            {/* Avatar + status panel are grouped in their own wrapper,
                deliberately OUTSIDE the parent's space-y-5 flow. space-y-5
                assigns margin-top to every direct child, which was
                clobbering the panel's negative margin below and pushing
                it straight down instead of pulling it up over the avatar
                — this wrapper is the fix, matching how BuyerHome's
                ImporterCard keeps the pair un-managed by any space-y
                container. */}
            <div>
              {/* Avatar — enlarged, sits BEHIND the status panel below it
                  (lower stacking level), same as ImporterCard's avatar, so
                  the panel's top edge overlaps and covers its lower portion. */}
              <div className="relative z-0 mx-auto flex h-64 w-64 items-center justify-center">
                {/* Blurred shadow anchored to the avatar's own bottom edge —
                    identical technique to ImporterCard, so it scales with
                    the avatar rather than a fixed pixel offset. */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-2 left-1/2 z-0 h-10 w-44 -translate-x-1/2 rounded-full bg-black/25 blur-2xl"
                />

                <div className="relative z-10 h-full w-full overflow-hidden rounded-full border-4 border-white bg-gray-100 shadow-lg">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={profile.full_name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[36px] font-bold text-gray-400">
                      {profile.full_name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                  )}
                </div>
              </div>

              {/* Status panel — pulled up under the avatar via negative
                  margin AND painted above it (higher z-index), so it
                  overlaps in FRONT of the avatar's lower portion.
                  Translucent + backdrop-blurred (frosted glass) so the
                  sliver of avatar sitting behind the panel's top edge
                  shows through softly, matching the reference. */}
              <div className="relative z-20 -mt-10 space-y-3 rounded-2xl bg-gray-100/50 px-6 pb-5 pt-14 backdrop-blur-md">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-gray-700">Member Since:</span>
                  <span className="font-semibold text-gray-900">{memberSince}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-gray-700">Verification Badge</span>
                  <span className={`font-semibold ${profile.verified ? 'text-green-600' : 'text-gray-400'}`}>
                    {profile.verified ? 'Verified' : 'Not Verified'}
                  </span>
                </div>
              </div>
            </div>

            {/* Personal Information */}
            <div className="h-[1px] w-full bg-black"></div>
            <div className="space-y-3 ">
              <h3 className="text-sm font-bold text-gray-900">Personal Information</h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className=" font-medium">Full Name:</span>
                  <span className=" ">{profile.full_name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className=" font-medium">Email:</span>
                  <span className=" ">{profile.email || '—'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className=" font-medium">Phone Number</span>
                  <span className=" ">{profile.phone || '—'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className=" font-medium">Date of Birth</span>
                  <span className=" ">{dob}</span>
                </div>
                <div className="flex justify-between items-center pb-3">
                  <span className=" font-medium">Nationality</span>
                  <span className=" ">{profile.nationality || '—'}</span>
                </div>
              </div>
            </div>

            {/* Shipping & Address Information */}
            <div className="h-[1px] w-full bg-black"></div>
            <div className="space-y-3 ">
              <h3 className="text-sm font-bold text-gray-900">Shipping & Address Information</h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-medium">Default Port:</span>
                  <span className="">{profile.default_port || '—'}</span>
                </div>
                <div className="flex justify-between items-start gap-4">
                  <span className="font-medium  shrink-0">Shipping Address:</span>
                  <span className="text-right">{profile.shipping_address || '—'}</span>
                </div>
                <div className="flex justify-between items-start gap-4">
                  <span className="font-medium shrink-0">Billing Address:</span>
                  <span className="text-right">{profile.billing_address || '—'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="font-medium">Preferred Shipping Route:</span>
                  <span className="">{profile.preffered_shipping_route || '—'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Independent Scrollable Section */}
        <div
          className="col-span-12 lg:col-span-7 h-full overflow-y-auto pr-2
            [scrollbar-color:#FC7844_#f3f4f6] [scrollbar-width:thin]
            [&::-webkit-scrollbar]:w-2
            [&::-webkit-scrollbar-track]:bg-gray-100
            [&::-webkit-scrollbar-track]:rounded-full
            [&::-webkit-scrollbar-thumb]:bg-[#FC7844]
            [&::-webkit-scrollbar-thumb]:rounded-full"
        >
          {adsLoading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[#FC7844]" />
            </div>
          )}

          {!adsLoading && ads.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <CarIcon className="mb-3 h-12 w-12 text-gray-300" />
              <p className="text-sm text-gray-600">This importer has no listed cars yet</p>
            </div>
          )}

          {!adsLoading && ads.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-12">
              {ads.map((car) => (
                <CarCard
                  key={car.name}
                  car={car}
                  isFavorite={favoriteAdIds.has(car.name)}
                  onFavoriteToggle={(e) => {
                    e.stopPropagation()
                    if (isFavoritePending) return
                    toggleFavorite({ adName: car.name })
                  }}
                  isLoading={isFavoritePending}
                />
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}