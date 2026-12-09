import WalletPayments from "../saler/wallet"

// The buyer's wallet is the same page as the seller's, with the buyer's own
// active offers in the side card.
export default function BuyerWallet() {
  return <WalletPayments role="buyer" />
}
