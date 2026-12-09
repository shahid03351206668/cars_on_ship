// Icons exported from the Figma design are a set of vector pieces placed with
// percentage insets inside a fixed-size box; this renders one the same way.
export default function FigIcon({
  src,
  size,
  inset = "0%",
  pad = "0%",
  flipY = false,
  className = "",
}: {
  src: string
  size: number
  /** CSS inset of the artwork inside the box (e.g. "8.33%"). */
  inset?: string
  /** CSS inset of the image inside the artwork (negative = stroke overflow). */
  pad?: string
  flipY?: boolean
  className?: string
}) {
  return (
    <span
      className={`relative block shrink-0 overflow-clip ${className}`}
      style={{ width: size, height: size, transform: flipY ? "scaleY(-1)" : undefined }}
      aria-hidden
    >
      <span className="absolute" style={{ inset }}>
        <span className="absolute" style={{ inset: pad }}>
          <img alt="" className="block size-full max-w-none" src={src} />
        </span>
      </span>
    </span>
  )
}
