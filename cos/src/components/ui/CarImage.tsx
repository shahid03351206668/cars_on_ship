import { useState } from "react"
import { Car } from "lucide-react"

// A car photo that never falls back to some other car's picture: with no
// image (or one that fails to load) it shows the site's one default
// placeholder — a grey box with a faint car icon. It takes the same sizing
// classes the <img> would, so it drops in anywhere.
export default function CarImage({
  src,
  alt = "",
  className = "",
  iconClassName = "h-12 w-12",
  onClick,
}: {
  src?: string | null
  alt?: string
  className?: string
  iconClassName?: string
  onClick?: () => void
}) {
  // Remember WHICH address failed, so a new src gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!src || failedSrc === src) {
    return (
      <div onClick={onClick} className={`flex items-center justify-center bg-[#E8E8E8] ${className}`}>
        <Car className={`text-gray-300 ${iconClassName}`} strokeWidth={1.25} />
      </div>
    )
  }

  return <img src={src} alt={alt} className={className} onClick={onClick} onError={() => setFailedSrc(src)} />
}
