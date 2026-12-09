import { useState } from "react"
import { useCatalogueModels, useCatalogueSpec, type CatalogueOption, type CatalogueSpec, type SpecKind } from "@/api/catalogue"
import type { AuctionLot, Photo } from "@/api/japanAuction"
import CarImage from "@/components/ui/CarImage"
import { DASH, textOr } from "@/lib/auctionFormat"

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const heading = (s: string) => cap(s.replace(/^exterier/i, "exterior"))

// The provider's tables, split the way their page does: description / safety / comfort on the left.
const LEFT = ["Description", "Safe equipment", "Comfort"]

const BAR = "bg-[#b9c8d9] px-4 py-[6px] text-[15px] font-medium text-[#212123]"
const ROW = "flex min-h-[30px] items-center justify-between gap-4 border-b border-[#ececec] px-4 py-[3px] text-[14px] text-[#212123]"

function Mark({ kind, value }: { kind: SpecKind; value: string }) {
  if (kind === "exist") return <span aria-label="Exists" className="inline-block size-[11px] rounded-full bg-[#212123]" />
  if (kind === "option")
    return <span aria-label="Option" className="inline-block size-[11px] rounded-full border border-[#212123] bg-gradient-to-r from-[#212123] from-50% to-white to-50%" />
  if (kind === "unknown") return <span aria-label="Unknown" className="text-[16px] font-bold leading-none">–</span>
  return <span className="text-right">{value || DASH}</span>
}

function Section({ title, rows }: { title: string; rows: CatalogueSpec["sections"][number]["rows"] }) {
  return (
    <div>
      <h3 className={BAR}>{heading(title)}</h3>
      {rows.map((r, i) => (
        <div key={i} className={ROW}>
          <span>{cap(r.label)}</span>
          <Mark kind={r.kind} value={r.value} />
        </div>
      ))}
    </div>
  )
}

// The pictures of the auctioned car: the first one large, the rest in a grid under it. Clicking a picture opens the
// original size in a new tab.
function Pictures({ photos, alt }: { photos: Photo[]; alt: string }) {
  if (photos.length === 0) return null
  const [first, ...rest] = photos
  return (
    <div className="mb-8 space-y-2">
      <a href={first.big} target="_blank" rel="noreferrer" className="block border border-[#e3e3e3] bg-white p-[6px]">
        <CarImage src={first.big} alt={alt} className="mx-auto block h-[200px] w-full object-contain sm:h-[300px]" iconClassName="h-14 w-14" />
      </a>
      {rest.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {rest.map((p, i) => (
            <a key={p.big + i} href={p.big} target="_blank" rel="noreferrer" className="block overflow-hidden bg-[#eceef0]">
              <CarImage src={p.medium} alt={`${alt} ${i + 2}`} className="aspect-[5/3] w-full object-cover" iconClassName="h-10 w-10" />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

function Spec({ spec, lot }: { spec: CatalogueSpec; lot: AuctionLot }) {
  const left = spec.sections.filter((s) => LEFT.includes(s.title))
  const right = spec.sections.filter((s) => !LEFT.includes(s.title))

  return (
    <div>
      {/* the photos of THIS car from the auction, not the catalogue's pictures of the variant */}
      <Pictures photos={lot.photos} alt={`${lot.make} ${lot.model} ${lot.year || ""}`.trim()} />

      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">{left.map((s) => <Section key={s.title} {...s} />)}</div>
        <div className="min-w-0 space-y-6">{right.map((s) => <Section key={s.title} {...s} />)}</div>
      </div>

      <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-[#767676]">
        <span className="flex items-center gap-2"><Mark kind="exist" value="" /> Exists</span>
        <span className="flex items-center gap-2"><Mark kind="unknown" value="" /> Unknown</span>
        <span className="flex items-center gap-2"><Mark kind="option" value="" /> Option</span>
      </p>

      {spec.gear_ratio && (
        <div className="mt-6 overflow-x-auto">
          <h3 className={BAR}>Gear ratio</h3>
          <table className="w-full min-w-[560px] text-center text-[14px] text-[#212123]">
            <thead>
              <tr className="bg-[#eeeeee]">
                {spec.gear_ratio.headers.map((h, i) => <th key={i} className="px-2 py-[6px] font-normal">{h || DASH}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                {spec.gear_ratio.headers.map((_, i) => <td key={i} className="border-b border-[#ececec] px-2 py-[6px]">{textOr(spec.gear_ratio?.values[i])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {spec.colours.length > 0 && (
        <div className="mt-6">
          <h3 className={BAR}>Original car colours</h3>
          <ul className="flex flex-wrap gap-x-6 gap-y-3 px-4 py-4 text-[13px] text-[#212123]">
            {spec.colours.map((c, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="size-[18px] shrink-0 rounded-[2px] border border-[#d8d8d8]" style={{ background: c.hex }} />
                <span>{c.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

const COLS = "grid-cols-[minmax(0,90px)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,.7fr)_minmax(0,1.3fr)_minmax(0,.7fr)_minmax(0,.7fr)_minmax(0,.8fr)]"

function Picker({ options, selected, onPick }: { options: CatalogueOption[]; selected: string | null; onPick: (id: string) => void }) {
  const matched = options.filter((o) => o.matched)
  const [all, setAll] = useState(false)
  const shown = all || matched.length === 0 ? options : matched

  return (
    <div>
      <p className="mb-2 text-[14px] font-medium text-[#212123]">
        {matched.length > 0 && !all
          ? `Matching variants (${matched.length})`
          : matched.length > 0
            ? `All variants (${options.length})`
            : "We couldn't find an exact match for this vehicle. Please choose a variant from the list."}
      </p>
      <div className="max-h-[300px] overflow-auto rounded-[8px] border border-[#dcdcdc]">
        <div className="min-w-[720px]">
          <div className={`grid ${COLS} gap-2 bg-[#b9c8d9] px-4 py-[6px] text-[13px] font-medium text-[#212123]`}>
            <span>Release</span><span>Modification</span><span>Chassis ID</span><span>Engine</span><span>Drive</span><span>Gearbox</span><span>Power hp</span><span>Price th.yen</span>
          </div>
          {shown.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onPick(o.id)}
              aria-pressed={selected === o.id}
              className={`grid w-full ${COLS} gap-2 border-t border-[#ececec] px-4 py-[6px] text-left text-[13px] text-[#212123] hover:bg-[#e6f2fc] ${selected === o.id ? "bg-[#dbe7ff]" : ""}`}
            >
              <span className="truncate">{o.period}</span>
              <span className="truncate font-medium">{textOr(o.modification)}</span>
              <span className="truncate">{o.chassis}</span>
              <span className="truncate">{textOr(o.engine)}</span>
              <span className="truncate">{textOr(o.drive)}</span>
              <span className="truncate">{textOr(o.gearbox)}</span>
              <span className="truncate">{textOr(o.power)}</span>
              <span className="truncate">{textOr(o.price)}</span>
            </button>
          ))}
        </div>
      </div>
      {matched.length > 0 && options.length > matched.length && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[13px] font-medium text-[#3d53a0] hover:underline">
          {all ? "Show matching variants only" : `Show all variants (${options.length})`}
        </button>
      )}
    </div>
  )
}

// The Cars catalogue tab: the modifications of this car's make and model, and the specification of the chosen one.
export default function CatalogueTab({ lot }: { lot: AuctionLot }) {
  const models = useCatalogueModels(lot)
  const [pick, setPick] = useState<string | null>(null)
  const id = pick ?? models.data?.selected ?? null
  const spec = useCatalogueSpec(id)

  const note = "rounded-[10px] bg-[#f4f4f4] px-5 py-6 text-[14px]"
  if (lot.make_id <= 0 || lot.model_id <= 0) return <p className={`${note} text-[#767676]`}>{DASH} There is no catalogue entry for this car.</p>
  if (models.isLoading) return <p className={`${note} text-[#767676]`}>Loading the catalogue…</p>
  if (models.isError) return <p className={`${note} text-[#ff2d55]`}>{(models.error as Error).message}</p>
  if (!models.data || models.data.options.length === 0) return <p className={`${note} text-[#767676]`}>{DASH} There is no catalogue entry for this car.</p>

  return (
    <section className="space-y-8">
      <h2 className="text-[24px] font-medium leading-[30px] text-[#212123]">
        Cars catalogue: {textOr(models.data.make)} {textOr(models.data.model)}
      </h2>
      <Picker options={models.data.options} selected={id} onPick={setPick} />
      {id && spec.isLoading && <p className={`${note} text-[#767676]`}>Loading the specification…</p>}
      {id && spec.isError && <p className={`${note} text-[#ff2d55]`}>{(spec.error as Error).message}</p>}
      {spec.data && <Spec spec={spec.data} lot={lot} />}
    </section>
  )
}
