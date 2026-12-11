import { useQuery } from "@tanstack/react-query"

// Country name (as in English, e.g. "Pakistan") from an ISO 3166 region code.
function regionName(code: string): string | null {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? null
  } catch {
    return null
  }
}

// Where the visitor is browsing from. Asks a free IP-to-country service
// (the visitor's own IP is what it sees); if that is slow, blocked or down,
// falls back to the region in the browser's language setting (e.g. "en-PK").
async function detectVisitorCountry(): Promise<string | null> {
  try {
    const res = await fetch("https://api.country.is", { signal: AbortSignal.timeout(3000) })
    if (res.ok) {
      const json = (await res.json()) as { country?: string }
      if (json.country) {
        const name = regionName(json.country)
        if (name) return name
      }
    }
  } catch {
    // fall through to the browser-language guess
  }

  const region = navigator.language?.split("-")[1]
  return region ? regionName(region) : null
}

export function useVisitorCountry(enabled = true) {
  return useQuery({
    queryKey: ["visitor-country"],
    queryFn: detectVisitorCountry,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  })
}
