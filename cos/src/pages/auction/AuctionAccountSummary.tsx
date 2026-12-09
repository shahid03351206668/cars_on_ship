// The Account Summary section of the account pages. This is the design with sample figures; there is no account
// data on the server yet, so every value below comes from the constants that follow. Replace them with real
// figures when they are available.
const AS_OF = "15-10-2026"

const ROWS: { label: string; value: string; tone?: "orange" | "blue" }[] = [
  { label: "General Purchases", value: "39,746,000 JPY" },
  { label: "Current Balance", value: "13,438,836 JPY", tone: "orange" },
  { label: `Current Deposit in Total UN-Settled Purchases (${AS_OF})`, value: "43.29%" },
  { label: `Increase Deposit to 50% Still Need (${AS_OF})`, value: "1,590,836 JPY", tone: "blue" },
  { label: "Freight Amount", value: "836 JPY" },
  { label: "3 into Freight to be estimated", value: "1,590, JPY" },
]

export default function AuctionAccountSummary() {
  return (
    <section className="rounded-[14px] bg-white px-[24px] pb-[60px] pt-[24px] sm:px-[34px]">
      <h2 className="text-[20px] font-semibold leading-[26px] text-[#212123]">Account Summary ({AS_OF})</h2>

      <div className="mt-[40px] overflow-hidden rounded-[12px] border border-[#dcdcdc]">
        {ROWS.map((r, i) => (
          <div
            key={r.label}
            className={`grid grid-cols-1 sm:grid-cols-[48.6fr_51.4fr] ${i > 0 ? "border-t border-[#dcdcdc]" : ""} ${i === ROWS.length - 1 ? "sm:min-h-[84px]" : "sm:min-h-[68px]"}`}
          >
            <div className="flex items-center bg-[#e3f1fd] px-[26px] py-[16px] text-[19px] font-semibold leading-[26px] text-[#212123]">{r.label}</div>
            <div
              className={`flex items-center justify-end px-[44px] py-[16px] text-[19px] leading-[26px] ${
                r.tone === "orange" ? "font-semibold text-[#f0652e]" : r.tone === "blue" ? "font-semibold text-[#3d53a0]" : "text-[#6b6b73]"
              }`}
            >
              {r.value}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-[64px] space-y-[16px] text-[19px] leading-[30px] text-[#212123]">
        <p>Above is your current account summary. Please click&nbsp; for a more detailed report of your purchases and payments.</p>
        <p>If you have any questions please contact our accounts department (contact information above) or contact your sales agent.</p>
      </div>
    </section>
  )
}
