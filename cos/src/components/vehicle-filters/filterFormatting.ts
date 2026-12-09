// src/components/vehicle-filters/filterFormatting.ts
//
// Pure formatting helpers used by FilterFormControls.tsx.
// Kept in their own file (no component exports here) so react-refresh's
// "only export components" rule doesn't flag FilterFormControls.tsx.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ""

/**
 * Splits a label like "Automatic (42)" into { label: "Automatic", count: "(42)" }.
 * Returns count: null when there's no trailing "(N)" segment.
 */
export function splitLabelCount(full: string): { label: string; count: string | null } {
  const match = full.match(/^(.*?)\s*\((\d[\d,]*)\)$/)
  if (!match) return { label: full, count: null }
  return { label: match[1].trim(), count: `(${match[2]})` }
}

/**
 * Resolves an ERPNext attach-field path to a full URL.
 * - Already absolute (http/https) → returned as-is
 * - Relative path like /files/Muscle Car.png → prepended with VITE_API_BASE_URL
 */
export function resolveAttachUrl(path: string | undefined | null): string | undefined {
  if (!path) return undefined
  if (path.startsWith("http://") || path.startsWith("https://")) return path
  return `${API_BASE_URL}${path}`
}