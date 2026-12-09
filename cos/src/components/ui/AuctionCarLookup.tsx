import { useState } from "react"
import { Loader2, Search } from "lucide-react"
import toast from "react-hot-toast"
import { findCar, useAuctionHouses, type FoundCar } from "@/api/auctionVerification"

const labelCls = "block mb-2 text-sm font-bold text-gray-800"
const fieldCls =
  "w-full px-4 py-2.5 border border-[#999DA5] rounded-lg focus:ring-2 focus:ring-[#FC7844] focus:border-transparent outline-none transition text-[#2E2E2E] placeholder:text-gray-400"

// A car at auction is identified by its auction house + auction date + lot number together (a lot number alone repeats at
// every house on every day). The seller fills those three and searches; when exactly that car exists in the auction
// service, its details are handed to the form below.
export default function AuctionCarLookup({
  found,
  onFound,
}: {
  found: FoundCar | null
  onFound: (car: FoundCar) => void
}) {
  const housesQuery = useAuctionHouses()
  const houses = housesQuery.data ?? []
  const [house, setHouse] = useState("")
  const [date, setDate] = useState("")
  const [lot, setLot] = useState("")
  const [busy, setBusy] = useState(false)

  const search = async () => {
    if (!house.trim() || !date || !lot.trim()) {
      toast.error("Enter the auction house, the auction date and the lot number.", { duration: 2500 })
      return
    }
    setBusy(true)
    try {
      const car = await findCar(house.trim(), date, lot.trim())
      onFound(car)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "We could not search the auction service right now.", { duration: 2500 })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-[#E4E4E4] bg-[#FAFAFA] p-4">
      <div>
        <h2 className="text-[15px] font-bold text-gray-900">Find your car in the auction</h2>
        <p className="mt-0.5 text-xs text-gray-500">
          Enter the auction house, date and lot number together. If we find that exact car, its details fill the form below.
        </p>
      </div>

      <div>
        <label className={labelCls}>Auction House</label>
        {houses.length > 0 ? (
          <select value={house} onChange={(e) => setHouse(e.target.value)} className={`${fieldCls} appearance-none bg-white cursor-pointer ${house ? "" : "text-gray-400"}`}>
            <option value="" className="text-black">Select auction house</option>
            {houses.map((h) => (
              <option key={h} value={h} className="text-black">{h}</option>
            ))}
          </select>
        ) : (
          <input type="text" value={house} onChange={(e) => setHouse(e.target.value)} placeholder="e.g. USS Tokyo" className={fieldCls} />
        )}
      </div>

      <div>
        <label className={labelCls}>Auction Date</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
      </div>

      <div>
        <label className={labelCls}>Lot Number</label>
        <input
          type="text"
          inputMode="numeric"
          value={lot}
          onChange={(e) => setLot(e.target.value.replace(/\D/g, "").slice(0, 9))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search() } }}
          placeholder="1234"
          className={fieldCls}
        />
      </div>

      <button
        type="button"
        onClick={() => void search()}
        disabled={busy}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#FC7844] text-sm font-semibold text-white transition-colors hover:bg-[#E8632F] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        {busy ? "Searching…" : "Search"}
      </button>

      {found && (
        <p className="rounded-lg bg-[#E6F4EA] px-3 py-2 text-xs text-[#1E7B34]">
          Found: {found.year} {found.make} {found.model} ({found.auction_house}, lot {found.lot_number}).{" "}
          {found.has_auction_sheet ? "Its auction sheet is available, so this ad will be verified." : "No auction sheet is available for this car."}
        </p>
      )}
    </div>
  )
}
