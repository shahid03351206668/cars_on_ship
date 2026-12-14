// pages/WalletPayments.tsx
import { useState } from 'react'
import { PlusCircle, ArrowUpRight, Clock, CreditCard, ImageOff } from 'lucide-react'
import { useOfferMoney } from '@/lib/useMoney'
import { BASE_URL } from "../../api/vehicles"
import { useSellerActiveOffers, useOffersByStatus } from "../../api/useoffer"
import { useWallet, useWalletTransactions, type WalletTransaction } from "../../api/payments"
import { DepositDialog } from "../auction/BidDialogs"

// The wallet is the same one the Auction User sees: Seller, Buyer and Auction User share one Customer, so the
// balance, the money held for bids and the history below all come from the server (nothing is made up here).

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(currency: string, amount: number) {
  return `${currency}${Math.abs(amount).toLocaleString()}`
}

const DASH = '-'
const dmy = (iso: string) => iso.split('-').reverse().join('-')

const STATUS_CLASSES: Record<WalletTransaction['status'], string> = {
  Completed: 'text-emerald-500',
  Pending: 'text-amber-500',
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function SummaryCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 sm:px-5 sm:py-4 bg-white border border-gray-100 shadow-sm rounded-xl">
      <div className="text-orange-500 shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-[11px] text-gray-400 font-medium uppercase tracking-wide truncate">{label}</p>
        <p className="text-base sm:text-lg font-bold leading-tight text-gray-900 truncate">{value}</p>
      </div>
    </div>
  )
}

// ─── Offer thumbnail ────────────────────────────────────────────────────────
// Neutral gray placeholder (a plain "no image" icon) when there's no image
// at all, or when the real image URL fails to load — never another car's
// photo or a colorful icon standing in for a missing image.
function OfferThumb({ src, alt }: { src: string | null; alt: string }) {
  const [imgError, setImgError] = useState(false)
  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={alt}
        className="object-cover w-20 border border-gray-200 rounded-md h-14 shrink-0"
        onError={() => setImgError(true)}
      />
    )
  }
  return (
    <div className="flex items-center justify-center w-20 h-14 border border-gray-200 rounded-md bg-gray-100 shrink-0">
      <ImageOff className="w-5 h-5 text-gray-300" />
    </div>
  )
}

// ─── Page Component ───────────────────────────────────────────────────────────
// One row in the Active Offers card (offers made to a seller, or made by a buyer).
interface PanelOffer {
  name: string
  make: string
  model: string
  year: string
  image: string | null
  amount: number
  /** The currency the buyer typed the offer in; the binding figure is amount_in_ad_currency (in ad_currency). */
  currency?: string
  amount_in_ad_currency?: number
  ad_currency?: string
  who: string
}

const absoluteImage = (src: string | null) =>
  src ? (src.startsWith('http') ? src : `${BASE_URL}${src}`) : null

function OffersCard({ offers, loading }: { offers: PanelOffer[]; loading: boolean }) {
  const offerMoney = useOfferMoney()
  return (
    /* Fixed height; the list scrolls inside once it overflows, so the offer count
       never changes the card's own height. */
    <div className="flex flex-col p-5 bg-white border border-gray-100 shadow-sm rounded-xl" style={{ height: '317px' }}>
      <h3 className="mb-4 text-sm font-semibold text-gray-700 shrink-0">Active Offers</h3>
      <div className="flex-1 pr-1 space-y-3 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-6 h-6 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : offers.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-gray-400">No active offers yet.</div>
        ) : (
          offers.map((offer) => (
            <div key={offer.name} className="flex items-start gap-3 p-3 transition-colors rounded-lg bg-gray-50 hover:bg-orange-50">
              <OfferThumb src={absoluteImage(offer.image)} alt={`${offer.make} ${offer.model}`} />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold text-gray-800 leading-tight truncate">
                  {offer.make} {offer.model} {offer.year}
                </p>
                <p className="text-[10px] text-gray-400 mt-1 truncate">{offer.who}</p>
                <div className="mt-1.5 text-[10px] space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Offer:</span>
                    <span className="font-semibold text-gray-800">{offerMoney(offer) ?? '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function SellerOffersPanel() {
  const { data = [], isLoading } = useSellerActiveOffers()
  return (
    <OffersCard
      loading={isLoading}
      offers={data.map((o) => ({ ...o, who: `From ${o.buyerName}` }))}
    />
  )
}

function BuyerOffersPanel() {
  const { data = [], isLoading } = useOffersByStatus('active')
  return (
    <OffersCard
      loading={isLoading}
      offers={data.map((o) => ({ name: o.name, make: o.make, model: o.model, year: o.year, image: o.image, amount: o.amount, currency: o.currency, amount_in_ad_currency: o.amount_in_ad_currency, ad_currency: o.ad_currency, who: `To ${o.importerName}` }))}
    />
  )
}

function ActiveOffersPanel({ role }: { role: 'seller' | 'buyer' }) {
  return role === 'buyer' ? <BuyerOffersPanel /> : <SellerOffersPanel />
}

// The same wallet page for both dashboards; only the Active Offers card differs
// (offers you received as a seller / offers you made as a buyer).
export default function WalletPayments({ role = 'seller' }: { role?: 'seller' | 'buyer' }) {
  const [depositOpen, setDepositOpen] = useState(false)
  const { data: wallet } = useWallet()
  const { data: transactions = [], isLoading: txLoading } = useWalletTransactions()
  const currency = wallet ? `${wallet.currency} ` : ''
  const money = (n?: number) => (wallet && n !== undefined ? fmt(currency, n) : DASH)

  return (
    // px-3/sm:px-4/md:px-6 gives this page its own edge spacing on mobile
    // instead of depending on a parent layout to provide it.
    <div className="mx-auto w-full max-w-none space-y-6 py-2">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Summary Row.
              Was a flat `grid-cols-3` at every screen size — on phones
              under ~480px that squeezes icon + label + value (e.g.
              "£10,010") into ~110px per card. Stacked below `xs` (480px,
              this project's custom breakpoint), 3-across from xs up. */}
          <div className="grid grid-cols-1 xs:grid-cols-3 gap-3">
            <SummaryCard
              icon={<CreditCard className="w-5 h-5" />}
              label="Wallet Balance"
              value={money(wallet?.balance)}
            />
            <SummaryCard
              icon={<Clock className="w-5 h-5" />}
              label="On-hold Advances"
              value={money(wallet?.on_hold)}
            />
            <SummaryCard
              icon={<ArrowUpRight className="w-5 h-5" />}
              label="Remaining Balance"
              value={money(wallet?.available)}
            />
          </div>

          {/* Cards section */}
          <div className="p-5 bg-white border border-gray-100 shadow-sm rounded-xl">
            <h3 className="mb-4 text-sm font-semibold text-gray-700">Deposit</h3>
            <div className="flex flex-wrap items-center justify-center xs:justify-start gap-4 sm:gap-6">
              {/* The whole tile is the button. It opens the same deposit dialog the Auction User uses
                  (manual deposit: pick the account, enter the amount, attach the screenshots). */}
              <button
                type="button"
                onClick={() => setDepositOpen(true)}
                className="flex flex-col items-center justify-center w-full max-w-[224px] xs:w-56 gap-2 text-gray-400 transition-colors border-2 border-gray-200 border-dashed h-36 rounded-2xl hover:border-orange-400 hover:text-orange-500"
              >
                <PlusCircle className="w-7 h-7" />
                <span className="text-xs font-medium leading-tight text-center">Add balance to your wallet</span>
              </button>
              <p className="max-w-[320px] text-xs leading-5 text-gray-500">
                Transfer the money to one of our accounts, attach a screenshot, and it is added to your wallet once our team has checked it.
                The same wallet is used on your Seller, Buyer and Auction dashboards.
              </p>
            </div>
          </div>
        </div>

        <ActiveOffersPanel role={role} />
      </div>

      {depositOpen && <DepositDialog onClose={() => setDepositOpen(false)} onDone={() => setDepositOpen(false)} />}

      {/* Transaction History Table.
          overflow-x-auto was already present — that's the correct pattern
          for a wide, many-column table on mobile: let it scroll internally
          rather than trying to squeeze columns down. Left untouched. */}
      <div className="overflow-hidden bg-white border border-gray-100 shadow-sm rounded-xl">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-700">Transaction History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-white bg-gray-900">
                {['Date', 'Transaction ID', 'Type', 'Description', 'Ship ID', 'Amount', 'Status'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-medium text-[12px] tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {txLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                    Loading…
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                    No transactions yet
                  </td>
                </tr>
              ) : transactions.map((tx, i) => (
                <tr key={tx.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{dmy(tx.date)}</td>
                  <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{tx.transaction_id}</td>
                  <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{tx.type}</td>
                  <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{tx.description}</td>
                  <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{tx.ship_id || DASH}</td>
                  <td className="px-4 py-3 font-medium text-gray-700 whitespace-nowrap">
                    {tx.amount < 0 ? '-' : '+'}{tx.currency ? `${tx.currency} ` : currency}{Math.abs(tx.amount).toLocaleString()}
                  </td>
                  <td className={`px-4 py-3 font-semibold whitespace-nowrap ${STATUS_CLASSES[tx.status]}`}>{tx.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}