// 80,000,000 -> "PKR 8.00 crore", 250,000 -> "PKR 2.50 lakh"
export function formatPKR(value?: number | string | null): string | null {
  const n = Number(value)
  if (!n) return null
  if (n >= 1e7) return `PKR ${(n / 1e7).toFixed(2)} crore`
  if (n >= 1e5) return `PKR ${(n / 1e5).toFixed(2)} lakh`
  return `PKR ${n.toLocaleString()}`
}
