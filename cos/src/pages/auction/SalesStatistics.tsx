import { useState, type CSSProperties } from "react"
import { useSalesStats, type AuctionLot, type SalesStats } from "@/api/japanAuction"

const spaced = (n: number) => n.toLocaleString("en-US").replace(/,/g, " ")

const SEL_BG = "#c5d1e6"
const FONT = "font-['Ubuntu_Condensed','Arial_Narrow',Arial,sans-serif]"

// The table is drawn for an 820px-wide area and every size below is in
// container-width units (1cqw = 1% of that area), so it scales as one piece:
// text, bars and rows keep their proportions at any width and can never
// wrap or overlap whatever font ends up being used.
const BASE = 820
const u = (px: number) => `${((px * 100) / BASE).toFixed(3)}cqw`
const size = (fontPx: number): CSSProperties => ({ fontSize: u(fontPx), lineHeight: 1.15 })

// condition matrix columns: grade | 7 mileage ranges | average
const MATRIX_COLS = "52fr 67fr 67fr 66fr 66fr 60fr 60fr 60fr 104fr"
const YEAR_COLS = "48fr 152fr"
const HEAD_H = 32
const YEAR_ROW_H = 30.5
const COND_ROW_H = 60

function YearTable({ stats, onPick }: { stats: SalesStats; onPick: (year: string) => void }) {
  const top = Math.max(1, ...stats.years.map(([, avg]) => avg))
  const most = Math.max(1, ...stats.years.map(([, , count]) => count)) // the orange bars show how many lots
  return (
    <div className={`${FONT} whitespace-nowrap text-[#1a1a1a]`}>
      <div className="grid items-center border-b border-[#e3e3e3] bg-white font-medium" style={{ height: u(HEAD_H), gridTemplateColumns: YEAR_COLS, ...size(12.5) }}>
        <span className="text-center">Year</span>
        <span className="text-center">Average price ¥</span>
      </div>
      {stats.years.map(([year, price, count], i) => {
        const selected = year === stats.selectedYear
        const pct = Math.min(88, (price / top) * 67)
        const volume = Math.max(4, (count / most) * 88)
        return (
          <div
            key={year}
            role="button"
            tabIndex={0}
            onClick={() => onPick(year)}
            onKeyDown={(e) => e.key === "Enter" && onPick(year)}
            className="grid cursor-pointer items-center"
            style={{ height: u(YEAR_ROW_H), gridTemplateColumns: YEAR_COLS, background: selected ? SEL_BG : i % 2 ? "#efefef" : "#fff" }}
          >
            <span className={`text-center font-medium ${selected ? "text-[#1d2d55]" : "text-[#3d53a0]"}`} style={size(13)}>
              {year}
            </span>
            <div className="relative h-full">
              <span
                className="absolute left-0 top-0 border border-[#f7c685] bg-gradient-to-r from-[#fcd9a0] to-[#fdecd2]"
                style={{ width: `${volume}%`, height: "42%" }}
              />
              <span
                className="absolute bottom-0 left-0 border border-[#f7c685] bg-gradient-to-r from-[#fcd9a0] to-[#fdecd2]"
                style={{ width: `${volume * 0.85}%`, height: "30%" }}
              />
              <span
                className={`absolute left-0 border bg-gradient-to-b from-[#f4f8fd] via-[#d3e3f6] to-[#e9f1fb] ${selected ? "border-[#4f7bb6]" : "border-[#b4c8e6]"}`}
                style={{ width: `${pct}%`, top: "24%", height: "52%" }}
              />
              <span className="absolute top-1/2 -translate-y-1/2" style={{ left: `calc(${pct}% + ${u(5)})`, ...size(12) }}>
                {spaced(price)}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Cell({ value, bar, selected }: { value: number; bar: number; selected: boolean }) {
  return (
    <div className={`relative h-full overflow-hidden ${selected ? "border border-[#8aa0c8]" : ""}`} style={selected ? { background: SEL_BG } : undefined}>
      <span className="absolute bottom-0 left-[6%] w-[36%] border border-b-0 border-[#f5b04a] bg-gradient-to-b from-[#fcd28e] to-[#fbbd5e]" style={{ height: `${bar}%` }} />
      <span className="absolute bottom-0 right-[6%] w-[36%] border border-b-0 border-[#f5b04a] bg-gradient-to-b from-[#fcd28e] to-[#fbbd5e]" style={{ height: `${bar}%` }} />
      <span className="absolute bottom-0 left-[34%] w-[32%] border-x border-[#b4c8e6] bg-gradient-to-r from-[#d6e4f6] via-[#f7fafe] to-[#c8daf2]" style={{ top: "22%" }} />
      <span className="absolute inset-x-0 text-center" style={{ top: u(3), ...size(12.5) }}>
        {spaced(value)}
      </span>
    </div>
  )
}

function ConditionMatrix({ stats }: { stats: SalesStats }) {
  const band = stats.selectedBand ? stats.selectedBand - 1 : -1
  return (
    <div className={`${FONT} whitespace-nowrap text-[#1a1a1a]`}>
      <div className="grid border-b border-[#e3e3e3] font-medium" style={{ height: u(HEAD_H), gridTemplateColumns: MATRIX_COLS, ...size(12.5) }}>
        <span className="flex items-center justify-center">Condition</span>
        {stats.ranges.map((r, i) => (
          <span
            key={r}
            className={`flex flex-col items-center justify-center ${i === band ? "font-bold" : ""}`}
            style={i === band ? { background: SEL_BG } : undefined}
          >
            {r}
            <span className="font-normal" style={size(9.5)}>th.km</span>
          </span>
        ))}
        <span className="flex flex-col items-center justify-center">
          Average price ¥
          <span style={size(11)}>Any mileage th.km</span>
        </span>
      </div>
      {stats.conditions.map((row, ri) => {
        const selectedRow = row.grade === stats.selectedCondition
        return (
          <div
            key={row.grade}
            className="grid border-b border-[#f0f0f0]"
            style={{ height: u(COND_ROW_H), gridTemplateColumns: MATRIX_COLS, background: ri % 2 ? "#efefef" : "#fff" }}
          >
            <span
              className={`flex items-center justify-center font-bold ${selectedRow ? "text-[#111]" : "text-[#a94a55]"}`}
              style={{ ...(selectedRow ? { background: SEL_BG } : {}), ...size(14) }}
            >
              {row.grade}
            </span>
            {row.cells.map((c, ci) =>
              c ? (
                <Cell key={ci} value={c[0]} bar={c[1]} selected={selectedRow && ci === band} />
              ) : (
                <span key={ci} className="flex items-center justify-center border-l border-[#f0f0f0] text-[#b5b5b5]" style={size(12.5)}>
                  -
                </span>
              ),
            )}
            {row.avg ? (
              <Cell value={row.avg[0]} bar={row.avg[1]} selected={false} />
            ) : (
              <span className="flex items-center justify-center text-[#b5b5b5]" style={size(12.5)}>
                -
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// Sales statistics for the lot's make + model; clicking a year shows that year's grid.
export default function SalesStatistics({ lot }: { lot: Pick<AuctionLot, "make" | "model" | "year" | "rate" | "mileage"> }) {
  const [year, setYear] = useState<string | undefined>()
  const { data, isLoading, isError, error } = useSalesStats(lot, year)

  if (isLoading && !data) return <p className="py-16 text-center text-[14px] text-[#9898a2]">Loading sales statistics…</p>
  if (isError) return <p className="py-16 text-center text-[14px] text-[#ff2d55]">{(error as Error).message}</p>
  if (!data || data.years.length === 0) {
    return <p className="py-16 text-center text-[14px] text-[#9898a2]">There are no sales statistics for this model yet.</p>
  }

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[760px] grid-cols-[200fr_610fr] gap-x-[1.2%]" style={{ containerType: "inline-size" }}>
        <YearTable stats={data} onPick={setYear} />
        <div className="self-start">
          <ConditionMatrix stats={data} />
        </div>
      </div>
    </div>
  )
}
