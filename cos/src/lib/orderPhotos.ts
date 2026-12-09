// Photo galleries always list exterior photos first, then interior (and any
// untyped ones), each group keeping its own order.
interface PhotoRow {
  image?: string | null
  image_type?: string | null
}

export function exteriorFirstUrls(rows?: PhotoRow[] | null, fallback?: string[] | null): string[] {
  if (rows && rows.length > 0) {
    const withImage = rows.filter((r) => !!r.image)
    const exterior = withImage.filter((r) => r.image_type?.toLowerCase() === "exterior")
    const others = withImage.filter((r) => r.image_type?.toLowerCase() !== "exterior")
    return [...exterior, ...others].map((r) => r.image as string)
  }
  return fallback ?? []
}
