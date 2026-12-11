import { CURRENCIES, useCurrencyStore, type Currency } from "@/store/currency"

// The visitor's price currency. The browser's guess is what shows first; picking here
// replaces it and is remembered on this browser. Prices are estimates, ads stay in PKR.
export default function CurrencySwitcher({ dark = false, className = "" }: { dark?: boolean; className?: string }) {
  const currency = useCurrencyStore((s) => s.currency)
  const setCurrency = useCurrencyStore((s) => s.setCurrency)

  return (
    <select
      aria-label="Show prices in"
      title="Show prices in this currency"
      value={currency}
      onChange={(e) => setCurrency(e.target.value as Currency)}
      className={`h-8 cursor-pointer rounded-lg border px-2 text-xs font-semibold outline-none ${
        dark
          ? "border-white/20 bg-[#212123] text-white hover:bg-white/5"
          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
      } ${className}`}
    >
      {CURRENCIES.map((c) => (
        <option key={c} value={c} className="bg-white text-gray-800">
          {c}
        </option>
      ))}
    </select>
  )
}
