// Shown for menu pages whose design has not been delivered yet.
export default function AuctioneerComingSoon({ title }: { title: string }) {
  return (
    <div>
      <h1 className="text-[24px] font-medium leading-tight text-[#212529] sm:text-[24px]">{title}</h1>
      <div className="mt-5 flex min-h-[300px] items-center justify-center rounded-[10px] bg-white px-4 text-center text-[16px] text-[#9898a2]">
        The {title} page is coming soon.
      </div>
    </div>
  )
}
