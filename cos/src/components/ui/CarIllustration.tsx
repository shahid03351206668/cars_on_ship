import { useId } from "react"

function Wheel({ cx, rimId }: { cx: number; rimId: string }) {
  return (
    <g>
      <circle cx={cx} cy={184} r={45} fill="#171A20" />
      <circle cx={cx} cy={184} r={37} fill="#0E1014" />
      <circle cx={cx} cy={184} r={26} fill={`url(#${rimId})`} />
      {[0, 72, 144, 216, 288].map((deg) => (
        <rect
          key={deg}
          x={cx - 3.2}
          y={184 - 24}
          width={6.4}
          height={21}
          rx={3}
          fill="#8D96A3"
          transform={`rotate(${deg} ${cx} 184)`}
        />
      ))}
      <circle cx={cx} cy={184} r={7} fill="#59616D" />
      <circle cx={cx} cy={184} r={26} fill="none" stroke="#6E7784" strokeWidth={1.2} />
    </g>
  )
}

// A clean silver sedan, side-on — used where a car photo is wanted but a
// request has none (e.g. the seller's Requested Cars cards).
export default function CarIllustration({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "")
  const body = `${id}-body`
  const glass = `${id}-glass`
  const rim = `${id}-rim`
  const shade = `${id}-shade`
  const blur = `${id}-blur`

  return (
    <svg
      viewBox="0 0 640 250"
      className={className}
      role="img"
      aria-label="Car"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.55" stopColor="#E4E7EC" />
          <stop offset="1" stopColor="#B7BDC7" />
        </linearGradient>
        <linearGradient id={glass} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5E6F88" />
          <stop offset="0.5" stopColor="#2A3342" />
          <stop offset="1" stopColor="#1B212B" />
        </linearGradient>
        <radialGradient id={rim} cx="0.4" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#F4F6F8" />
          <stop offset="1" stopColor="#9AA3AF" />
        </radialGradient>
        <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8F97A3" stopOpacity="0" />
          <stop offset="1" stopColor="#6C7480" stopOpacity="0.55" />
        </linearGradient>
        <filter id={blur} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* ground shadow */}
      <ellipse cx="322" cy="226" rx="278" ry="13" fill="#000" opacity="0.28" filter={`url(#${blur})`} />

      {/* body */}
      <path
        d="M62 188 C48 186 44 170 46 154 C48 138 54 128 74 122 L150 110 C168 82 196 66 232 62 L372 60 C412 62 442 82 468 108 L548 120 C574 126 590 140 594 160 C597 174 594 186 582 190 Z"
        fill={`url(#${body})`}
        stroke="#A5ACB7"
        strokeWidth="1.2"
      />
      <path d="M62 188 L582 190 L588 168 L56 166 Z" fill={`url(#${shade})`} />

      {/* roof / hood highlights */}
      <path d="M180 92 C198 72 222 66 250 65 L370 63 C396 64 416 76 436 92 L430 90 C410 78 392 72 368 72 L250 74 C226 75 204 82 186 96 Z" fill="#fff" opacity="0.7" />
      <path d="M474 112 L546 123 C560 126 574 132 584 142 L578 142 C566 135 554 131 542 129 L476 118 Z" fill="#fff" opacity="0.6" />

      {/* glass */}
      <path d="M166 108 C180 86 202 75 232 73 L292 71 L292 108 Z" fill={`url(#${glass})`} />
      <path d="M302 71 L368 70 C396 72 420 88 442 108 L302 108 Z" fill={`url(#${glass})`} />
      <path d="M312 78 L360 77 C376 79 392 88 404 98 L312 98 Z" fill="#fff" opacity="0.08" />

      {/* panel lines & handles */}
      <g stroke="#9AA3AF" strokeWidth="1.4" fill="none" strokeLinecap="round">
        <path d="M228 112 C226 140 226 160 228 182" />
        <path d="M297 110 L299 182" />
        <path d="M376 108 L378 182" />
        <path d="M150 112 L440 112" opacity="0.7" />
      </g>
      <rect x="252" y="126" width="26" height="5" rx="2.5" fill="#8E96A3" />
      <rect x="326" y="125" width="26" height="5" rx="2.5" fill="#8E96A3" />

      {/* lights, grille, mirror */}
      <path d="M552 126 C568 128 582 137 590 150 L558 147 Z" fill="#F4F7FB" stroke="#98A2B0" strokeWidth="1" />
      <path d="M48 140 L67 135 L67 153 L47 153 Z" fill="#D63A3A" />
      <rect x="578" y="158" width="14" height="18" rx="4" fill="#C9CED6" />
      <path d="M440 104 L462 106 L460 114 L438 112 Z" fill="#C4CAD3" stroke="#98A2B0" strokeWidth="0.8" />

      {/* wheel arches + wheels */}
      <Wheel cx={152} rimId={rim} />
      <Wheel cx={500} rimId={rim} />
    </svg>
  )
}
