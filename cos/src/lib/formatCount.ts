// 950 -> "950", 13600 -> "13.6k", 2000 -> "2k"
export function formatCount(n: number): string {
  if (n < 1000) return String(n)
  return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`
}
