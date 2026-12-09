import { useEffect, useState } from "react"
import CarImage from "@/components/ui/CarImage"
import { useNavigate } from "react-router-dom"
import { Car } from "lucide-react"
import { BASE_URL, type Ad } from "@/api/vehicles"
import { useAdDetail, useMakes } from "@/hooks/useVehicles"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel"

const MAX_IMAGES = 10
const MAX_DOTS = 4

function plainText(html?: string | null) {
  return (html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
}

// Card for the "Cars under offers" page: photo with make logo, title,
// two-line description, then "N Offers" and "View Details". Every part has a
// fixed size (one-line title, two-line description, fixed photo ratio), so all
// cards in a row are exactly the same height.
export default function UnderOfferCard({ car, offers }: { car: Ad; offers: number }) {
  const navigate = useNavigate()
  const [api, setApi] = useState<CarouselApi>()
  const [current, setCurrent] = useState(0)
  const [logoFailed, setLogoFailed] = useState(false)
  const { data: detail } = useAdDetail(car.name)
  const { data: makes = [] } = useMakes()

  const makeInfo = makes.find((m) => m.name === car.make)
  const logoUrl =
    makeInfo?.logo && !logoFailed
      ? makeInfo.logo.startsWith("http")
        ? makeInfo.logo
        : `${BASE_URL}${makeInfo.logo}`
      : null

  const attachments = detail?.attachments ?? []
  const exterior = attachments.filter((a) => a.image_type?.toLowerCase() === "exterior" && a.image).map((a) => a.image)
  const interior = attachments.filter((a) => a.image_type?.toLowerCase() !== "exterior" && a.image).map((a) => a.image)
  let fallback: string[] = []
  if (Array.isArray(car.images)) fallback = car.images
  else if (car.images) fallback = String(car.images).split(",").map((u: string) => u.trim()).filter(Boolean)
  const all = exterior.length + interior.length > 0 ? [...exterior, ...interior] : fallback
  const images = all.slice(0, MAX_IMAGES).map((src) => (src.startsWith("http") ? src : `${BASE_URL}${src}`))

  useEffect(() => {
    if (!api) return
    const onSelect = () => setCurrent(api.selectedScrollSnap())
    api.on("select", onSelect)
    return () => {
      api.off("select", onSelect)
    }
  }, [api])

  const path = `/cars/${car.name}`
  const title = [car.make, car.model, car.year].filter(Boolean).join(" ")

  return (
    <div className="flex h-full flex-col rounded-[18px] border border-[#E4E4E4] bg-white p-[9px]">
      <div className="group/carousel relative overflow-hidden rounded-[14px] bg-[#E8E8E8]">
        {images.length > 0 ? (
          <Carousel setApi={setApi} opts={{ loop: true }} className="w-full">
            <CarouselContent>
              {images.map((src, index) => (
                <CarouselItem key={index}>
                  <CarImage
                    src={src}
                    alt={title}
                    onClick={() => navigate(path)}
                    iconClassName="h-16 w-16"
                    className="aspect-[1.36] w-full cursor-pointer object-cover"
                  />
                </CarouselItem>
              ))}
            </CarouselContent>

            {images.length > 1 && (
              <>
                <CarouselPrevious className="absolute left-2 top-1/2 h-7 w-7 -translate-y-1/2 bg-white/90 text-[#212123] opacity-0 shadow-sm ring-1 ring-black/5 transition-opacity hover:bg-white group-hover/carousel:opacity-100" />
                <CarouselNext className="absolute right-2 top-1/2 h-7 w-7 -translate-y-1/2 bg-white/90 text-[#212123] opacity-0 shadow-sm ring-1 ring-black/5 transition-opacity hover:bg-white group-hover/carousel:opacity-100" />
              </>
            )}
          </Carousel>
        ) : (
          <div
            onClick={() => navigate(path)}
            className="flex aspect-[1.36] w-full cursor-pointer items-center justify-center"
          >
            <Car className="h-16 w-16 text-gray-300" />
          </div>
        )}

        {car.make && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-[9] flex h-[30px] items-center rounded-[6px] bg-white/85 px-2 shadow-sm ring-1 ring-black/5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={car.make}
                className="h-[20px] max-w-[56px] object-contain"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <span className="text-[12px] font-semibold text-[#212123]">{car.make}</span>
            )}
          </div>
        )}

        {images.length > 1 && (
          <>
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-[9] flex -translate-x-1/2 items-center gap-1.5">
              {Array.from({ length: Math.min(images.length, MAX_DOTS) }, (_, i) => (
                <span
                  key={i}
                  className={`h-[6px] w-[6px] rounded-full ${
                    i === current % MAX_DOTS ? "bg-[#4A4A4C]" : "bg-[#4A4A4C]/40"
                  }`}
                />
              ))}
            </div>
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 z-[9] rounded-[6px] bg-[#D9D9D9] px-2 py-1 text-[11px] font-medium text-[#212123]">
              {current + 1}/{images.length}
            </span>
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col px-1 pb-1 pt-4">
        <h3 className="truncate text-[22px] font-semibold leading-tight text-[#212123]">{title || car.name}</h3>
        <p className="mt-2 line-clamp-2 min-h-[40px] text-[14px] leading-5 text-[#212123]">
          {plainText(car.description)}
        </p>

        <div className="mt-auto grid grid-cols-2 gap-3 pt-4">
          <button
            type="button"
            onClick={() => navigate(path)}
            className="h-[42px] rounded-[6px] border border-[#F0652E] bg-white text-[15px] text-[#F0652E] transition-colors hover:bg-[#FFF4EF]"
          >
            {offers} {offers === 1 ? "Offer" : "Offers"}
          </button>
          <button
            type="button"
            onClick={() => navigate(path)}
            className="h-[42px] rounded-[6px] bg-[#3D53A0] text-[15px] text-white transition-colors hover:bg-[#33468A]"
          >
            View Details
          </button>
        </div>
      </div>
    </div>
  )
}
