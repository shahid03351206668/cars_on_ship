# Desktop / laptop consistency: change log (2026-11-25, corrected the same day)

Every change below can be reverted by putting the "Before" value back. No backend files, components or layouts were
changed; only the items listed here.

## What the client asked for
1. A laptop shows exactly the same layout as a desktop.
2. Sizes of images, icons, fonts and headings stay fixed between desktop and laptop (no scaling by screen width).
3. The Auction User and Auctioneer dashboards look slightly more compact (smaller text, headings, icons, images).

## The reference design
The designs were drawn for a 1280px laptop. On the real laptop that is the layout Tailwind's `xl:` classes give (from
1280px). The `2xl:` classes (from 1536px, 56 of them) were the only thing that made a bigger screen look different, so they
are switched off: every screen from 1280px up now keeps the 1280px layout and sizes.

(A first attempt did the opposite, lowering `2xl` to 1280px so the laptop got the large-screen layout. It broke the cards on
the Auction User dashboard and was undone. Nothing from that attempt remains except where listed below.)

---

## Change 1: the `2xl` breakpoint override was UNDONE (2026-11-26)
`tailwind.config.js` had `'2xl': '10000px'` for a while. It switched every `2xl:` class off for the whole app, which changed delivered
layouts (for example the Buyer dashboard's "My Offers" card dropped out of the row with the counter cards on screens 1536px and wider, and
the public site's 2xl sizes). It is back to the original `screens: { xs: '480px' }`. Nothing of it remains.
The only 2xl classes left in the two dashboards I own were removed in those files instead:

| File | Before | After |
|---|---|---|
| `src/pages/auctioneer/AuctioneerDashboard.tsx` | `... xl:gap-x-[32px] 2xl:grid-cols-[300px_300px_minmax(0,1fr)]` | `... xl:gap-x-[32px]` (laptop and desktop share one layout) |
| `src/pages/auction/AuctionDashboard.tsx` | wallet balance `... text-black 2xl:text-[30px]` | `... text-black` |

## Change 2: Search Vehicle panel is one row on laptops (Auction User, Live Auction page)
File: `src/pages/auction/AuctionLive.tsx`, `SearchPanel`.
In the Figma design (frame "02, Search Cars", 1631px wide) Cars by Make, Model, Specifications and Requirements are ONE row (content
1497px wide). The code chose the layout from the panel's own width: 4 columns only from 1500px (3px more than the design's own
1497px), otherwise Requirements dropped to a second section.

| | Before | After |
|---|---|---|
| layout rule | `width >= 1500 ? "wide" : width >= 800 ? "mid" : "narrow"` | `width >= WIDE_FROM ? "wide" : width >= 800 ? "mid" : "narrow"` with `const WIDE_FROM = 800` (so "mid" is never used) |

To revert: replace `WIDE_FROM` by `1500` (and delete the constant).

## Change 2b: Auction User dashboard is one row of six cards whatever the menu state
File: `src/pages/auction/AuctionDashboard.tsx`. The five counter cards and Active Bids were one row only with the menu closed; with the
menu open they became two rows (and, at 1536px and wider, one row again). The design is one row.

| | Before | After |
|---|---|---|
| grid | `menuOpen ? "xl:grid-cols-5 2xl:grid-cols-[repeat(5,...)_minmax(0,2.2fr)]" : "xl:grid-cols-[repeat(5,...)_minmax(0,2.2fr)]"` | `"xl:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,2.2fr)]"` |
| Active Bids card | `menuOpen ? "xl:col-span-5 2xl:col-span-1" : "xl:col-span-1"` | `xl:col-span-1` (the `menuOpen` prop and the `useOutletContext` import were removed) |

## Change 2c: Auction deposit page is two columns on laptops
File: `src/pages/auction/AuctionDeposit.tsx` (two places): `min-[1300px]:` to `min-[1280px]:` (a 1280px laptop got the stacked layout).

## Change 2d: Auction User dashboard cards fit a laptop (src/pages/auction/AuctionDashboard.tsx)
The "you won" Active Bids slide wrapped into a tall card (about 420px) which stretched all five counter cards with it; the design is one
row of 232px cards. The wide mode-card car images were cropped on a narrower card.

| Part | Before | After |
|---|---|---|
| won slide: banner | `mt-[9px] h-[96px] pt-[15px]` | `mt-[8px] h-[84px] pt-[12px]` |
| won slide: car card | `-mt-[45px] px-[18px] pb-[14px] pt-[17px] sm:mx-[34px]`, `mx-3` | `-mt-[38px] px-[14px] pb-[8px] pt-[12px] sm:mx-[14px]`, `mx-2` |
| won slide: car photo | `h-[56px] w-[88px] sm:w-[108px]` | `h-[48px] w-[76px]` |
| won slide: sold price / label gap | `mt-[4px]` (price could wrap) | `mt-[2px]`, price `whitespace-nowrap` |
| won slide: route line | `mb-[24px] mt-[34px]` | `mb-[20px] mt-[26px]` |
| six-card row | `minmax(0,2.2fr)` for Active Bids | `minmax(0,2fr)` |
| counter + wallet cards | `p-5` | `p-4` |
| mode cards | `min-h-[422px]`, image box `h-[400px]` | `min-h-[360px]`, `h-[340px]` |
| mode card car images | `left-[6%] top-[-4%] w-[118%]` / `left-[24%] top-[-6%] w-[120%]` / `inset-0 h-full w-full object-cover object-bottom opacity-20` (cropped) | `left-1/2 top-[22%] w-[96%] -translate-x-1/2` (whole car shown, centred; the two "coming soon" ones keep `opacity-20`) |

## Change 3: compact Auction User and Auctioneer dashboards (header, sidebar, pages, pop-ups)
File: `src/hooks/useDesktopZoom.ts`. The two dashboards already scale their whole shell through this hook
(`AuctionLayout`, `AuctioneerLayout`, and their pop-ups: bid, deposit, record-result, status-timeline dialogs). The hook is
used by nothing else.

| | Before | After |
|---|---|---|
| scale | `ENABLED = false`: always 1 (an older rule scaled UP on screens wider than 1800px, switched off earlier) | `width >= 1024 ? 0.87 : 1` (one fixed value, not tied to the screen width; it was 0.9 for a few hours, 0.87 is the final) |
| constants | `ENABLED`, `DESIGN_WIDTH = 1650`, `START = 1800`, `MAX_ZOOM = 1.6` | `COMPACT_ZOOM = 0.87`, `FROM = 1024` |

Why 0.87: the Figma designs were drawn at desktop size (a 1631px canvas) but are meant for laptops, so every size is a little too big for a
laptop. The client asked for fonts 2-4px smaller. One scale does that for all sizes together and keeps padding, icons and images in proportion:

| Figma size | 10 | 12 | 14 | 16 | 18 | 20 | 24 | 28 | 34 |
|---|---|---|---|---|---|---|---|---|---|
| on the laptop (x 0.87) | 8.7 | 10.4 | 12.2 | 13.9 | 15.7 | 17.4 | 20.9 | 24.4 | 29.6 |
| drop (px) | 1.3 | 1.6 | 1.8 | 2.1 | 2.3 | 2.6 | 3.1 | 3.6 | 4.4 |

Effect: header, sidebar, page content and pop-ups of both dashboards are 10% smaller together, the same on desktop and laptop.
Phones and tablets under 1024px are unchanged. The Seller and Buyer dashboards do not use the hook, so they are unchanged.
To revert: `zoomFor = () => 1` (or restore the old file).

## Change 4: no width cap on the Auction User and Auctioneer pages
On a big screen the pages were centred in a box (`mx-auto w-full max-w-[1640px]`), which left wide empty bands left and right
(on a laptop the box is wider than the screen, so it was never visible). The cap is removed, so the content fills the space
next to the sidebar with the same small padding as on the laptop.

| | Before | After |
|---|---|---|
| root `<div>` of every Auction User page (`src/pages/auction/*.tsx`: Dashboard, Deposit, Favorites, Live, LotDetail, Payments, ProfileSettings, RecentlyWatched, Wallet, WinningBid) | `max-w-[1640px]` | `max-w-none` |
| `src/pages/auctioneer/AuctioneerLotDetail.tsx`, `src/components/layout/auctioneer-view/AuctioneerLayout.tsx` | `max-w-[1640px]` | `max-w-none` |
| `src/pages/auctioneer/AuctioneerProfile.tsx` | `max-w-[1590px]` | `max-w-none` |

To revert: put the previous `max-w-[...]` value back in those files.

## Change 5: narrower sidebar, smaller text and icons, the same in all four dashboards
Target on screen: sidebar 240px wide (was 293px), menu text 13px, menu icons a little smaller. The Auction User and Auctioneer sidebars
sit inside the 0.87 shell (Change 3), so their numbers below are CSS values (276px x 0.87 = 240px; 15px x 0.87 = 13px).

| File | Before | After |
|---|---|---|
| `components/layout/common/Sidebar.tsx` (Seller + Buyer) | aside `w-[260px] sm:w-[293px]`; nav `py-6`; logout `gap-4 py-[9px] text-md w-[249px] pl-6`, icon 18px; footer `py-3 text-[11px]` | aside `w-[240px]`; `py-5`; logout `gap-3 py-[7px] text-[13px] w-[212px] pl-4`, icon 16px; footer `py-2.5 text-[10px]` |
| `components/layout/common/sidebar-item.tsx` (Seller + Buyer) | items `w-[249px] pl-6 py-[9px] gap-4 text-md` (16px), section `text-[15px]`, chevron `h-4 w-4`, "(Coming Soon)" `text-[9px]`, icon boxes 18px / 16px | `w-[212px] pl-4 py-[7px] gap-3 text-[13px]`, section `text-[13px]`, chevron `h-3.5 w-3.5`, `text-[8px]`, icon boxes get `zoom: 0.9` |
| `components/layout/saler-view/SalerLayout.tsx` (Requested Cars card) | `w-[249px] rounded-[16px] py-2.5 gap-3`, icon `h-9 w-9`, title 16px, text 13px, arrow `h-5 w-5` | `w-[212px] rounded-[14px] py-2 gap-2.5`, `h-8 w-8`, 14px, 11px, `h-4 w-4` |
| `components/layout/auction-view/AuctionLayout.tsx` | open sidebar `lg:w-[293px]`, toggle `lg:left-[284px]` | `lg:w-[276px]`, `lg:left-[267px]` (the closed rail stays 83px) |
| `components/layout/auction-view/AuctionSidebar.tsx` | menu rows `h-[43px]`, icon box `w-[31px]`, section chevron `size-5`; Requested Cars: title 15px, note 11px, car icon `size-6` in `size-[28px]` | `h-[40px]`, `w-[27px]` with `zoom: 0.875`, `size-4`; 14px, 10px, `size-5` in `size-[24px]` |
| `components/layout/auctioneer-view/AuctioneerLayout.tsx` | aside `sm:w-[293px]` | `sm:w-[293px] lg:w-[276px]` |
| `components/layout/auctioneer-view/AuctioneerSidebar.tsx` | rows `h-[50px] gap-[21px] text-[17.855px]`, `pl-[26px]` / `pl-[30px]`, icon box `w-[25px]`; "Other" `h-[40px] text-[17.855px]` | `h-[44px] gap-[16px] text-[15px]`, `pl-[20px]` / `pl-[26px]`, `w-[22px]` with `zoom: 0.875`; `h-[36px] text-[15px]` |

Phones and tablets (overlay menus) keep their own widths. Not touched: the Auction User closed icon rail.

## Change 6: the results tables fit a laptop without horizontal scrolling (Auction User)
The tables were designed for a 1240px-wide area and 14px text; on a 1280px laptop the page area is about 1155px (inside the 0.87 shell),
so every table scrolled sideways and the last tab ("Won") was cut off.

| Where | Before | After |
|---|---|---|
| table minimum width: `AuctionLive.tsx` (Live Auction), `AuctionRecentlyWatched.tsx`, `PreviousListings.tsx` (lot page), `AuctionFavorites.tsx` | `min-w-[1240px]` | `min-w-[1100px]` |
| shared column shares `GRID` in `AuctionLive.tsx` (Live, Recently Watched, Previous Listings) | `215fr 75fr 134fr 149fr ...` | `190fr 85fr 160fr 149fr ...` (photo column smaller; lot number and status columns wider so their text no longer collides) |
| header text (`ResultsHeader`) | `text-[14px] leading-[22px] py-[16px]` | `text-[13px] leading-[20px] py-[14px]` |
| row text (`ResultsRow`) | `text-[14px] leading-[24px]` | `text-[13px] leading-[22px]` |
| row photos (`ResultsRow`) | `h-[72px] max-w-[92px]` | `h-[60px] max-w-[76px]` |
| Favourites rows: text, photo, header | `text-[14px] leading-[24px]`, `h-[72px] w-[92px]`, header `text-[14px] pb-[18px] pt-[22px]` | `text-[13px] leading-[22px]`, `h-[60px] w-[76px]`, `text-[13px] pb-[14px] pt-[16px]` |
| tab strip (All, Newly Listed, My Favorites, My Bids, Cancelled, Finished, Won) | `gap-[25px]`, tabs `px-5 py-[10px] text-[16px] gap-[10px]` | `gap-[6px]`, tabs `px-3 py-[8px] text-[14px] gap-[8px]` |

## Change 7: the Purchase tables (Auction User, Payments page > General Purchase) fit a laptop
File: `src/pages/auction/AuctionGeneralPurchase.tsx`. The Winning Bids and Payments & Invoice pages themselves are cards and never scrolled
sideways; the three wide tables (Pending Invoice, Purchase History, Arriving Vehicles) did (1380px / 1500px / 1500px minimum).

| Part | Before | After |
|---|---|---|
| table minimum widths | `min-w-[1380px]` (Pending), `min-w-[1500px]` (History, Arriving) | `min-w-[1100px]` for all three |
| table text | `text-[14px]` | `text-[13px]` |
| header cells | `h-[48px] px-[10px] text-[14px] leading-[18px]` | `h-[42px] px-[7px] text-[13px] leading-[17px]` |
| body cells | `px-[10px] py-[14px]` | `px-[7px] py-[10px]` |
| photo | `h-[34px] w-[42px]` | `h-[30px] w-[38px]` |
| Car Name, Auction House | `whitespace-nowrap` | may wrap onto two lines |
| Chassis No | `whitespace-nowrap` | `break-all` |
| ship / vessel name box | `min-w-[150px] leading-[22px]` | `min-w-[100px] leading-[20px]` |
| price / paid / balance | `leading-[22px]` | `leading-[20px]` |
| section title | `text-[18px] py-[22px]` | `text-[16px] py-[18px]` |
| footer: note / period / label / total | `16-18px` / `15-17px` / `16-19px` / `22-26px`, `py-6` | `14-15px` / `13-14px` / `14-16px` / `18-22px`, `py-5` |

## Change 8: "You've won" banner, Tracking page, Auctioneer headings
| File | Before | After |
|---|---|---|
| `src/pages/auction/WonSummary.tsx` (Winning Bid and My Bids banner) | banner `h-[130px] sm:h-[171px] pt-[56px] sm:pt-[30px]`, heading `sm:text-[40px] lg:text-[52px]`; card `lg:h-[286px]`, `-mt-[32px]`; photo `lg:top-[33px] lg:w-[24%]`; text `lg:left-[58%] lg:top-[40px]`, title 18px, "Sold Price" 14px, price 20px; route `lg:top-[210px]`, city 18/20px, port 13/15px; alert chip `h-[35px] px-[19px] text-[14px]` | banner `h-[110px] sm:h-[104px] pt-[46px] sm:pt-[20px]`, heading `sm:text-[30px] lg:text-[34px]`; card `lg:h-[232px]`, `-mt-[26px]`; photo `lg:top-[24px] lg:w-[20%]`; text `lg:left-[56%] lg:top-[28px]`, 16 / 13 / 18px; route `lg:top-[170px]`, 15/16px, 12/13px; chip `h-[28px] px-[14px] text-[12px]` |
| `src/pages/auction/AuctionTracking.tsx` | car photo `lg:h-[270px] lg:w-[277px]`; documents `lg:h-[270px] lg:w-[342px]`; title 20px, importer / deal 16px, price 30px, chips `h-[35px] px-[17px] text-[16px]`; arrival boxes `text-[38px]/[24px]`, `sm:h-[76px]`; section titles 22px; step labels 20px; shipment `text-[17px]`, label column `253px`; other-list cards `min-h-[139px]`, photo `sm:size-[114px]`, title 20px, price 28px | `lg:h-[220px] lg:w-[225px]`; `lg:h-[220px] lg:w-[290px]`; 18px, 14px, 24px, `h-[30px] px-[12px] text-[13px]`; `text-[30px]/[20px]`, `sm:h-[64px]`; 18px; 16px; `text-[14px]`, `200px`; `min-h-[110px]`, `sm:size-[90px]`, 16px, 22px (the title column used to wrap onto three lines and the chips onto two) |
| `src/pages/auctioneer/AuctioneerParts.tsx`, `AuctioneerWinningCars.tsx`, `AuctioneerComingSoon.tsx`, `AuctioneerProfile.tsx` | headings / numbers `text-[36px]`, `text-[32px]`, `text-[30px]`, `text-[28px]`, `text-[26px]` | `text-[30px]`, `text-[28px]`, `text-[24px]`, `text-[24px]`, `text-[22px]` |

## Change 9: Seller and Buyer dashboards: the desktop design on a laptop (final version, 2026-11-26)
These dashboards are drawn for a desktop (their wide layout starts at 1536px: for example "My Offers" in the same row as the counter cards, and
the filter panel beside the car grid). The layout is NOT changed. The same layout is shown on a 1280px laptop by scaling the whole shell to 0.8:
text, icons, images, padding and the sidebar all shrink together (1280px / 0.8 = 1600px of room).

| File | Before | After |
|---|---|---|
| `src/hooks/useDesktopZoom.ts` | `useDesktopZoom()` with one scale (0.87) | `useDesktopZoom(scale = 0.87)` and a new `WIDE_DESIGN_ZOOM = 0.8` (from 1024px up; phones and tablets unscaled) |
| `src/components/layout/common/Sidebar.tsx` (shell of every Seller and Buyer page) | root `<div className="flex h-screen flex-col ...">` | root gets `style={zoomedRootStyle(zoom)}` (height `100/zoom` vh instead of `h-screen`), `zoom = useDesktopZoom(WIDE_DESIGN_ZOOM)`. Header, sidebar, pages: one scale. Sidebar sizes are the delivered ones (293px, 16px text, 18px icons): after the scale about 234px / 13px / 14px. |
| `src/components/layout/common/Header.tsx` | (a separate scale on the header, added earlier) | removed; the header is inside the scaled shell |
| `tailwind.config.js` | `screens: { xs: '480px' }` | `screens: { xs: '480px', dwide: '1280px' }`. Media queries look at the real window, not the scaled shell, so a 1280px laptop never reached the `2xl` (1536px) layout. `dwide` is a new breakpoint from 1280px. The real `2xl` is unchanged and still used by the public site. |
| `dwide:` instead of `2xl:` (same classes, same values) | `2xl:` | `dwide:` in `src/pages/buyer/BrowseCar.tsx` (20), `BuyerHome.tsx` (24), `BuyerMessages.tsx` (2), `BuyerRequestCar.tsx` (1), `src/pages/saler/SellerMessages.tsx` (2), `src/components/AdvancedSearchPanel.tsx` (1; only Browse and Buyer Home use it) |

Everything else from earlier attempts is gone: the car card has its original sizes (`dense` prop removed), the page text sizes are the original ones
(`text-[36px]` ... put back in 12 files), `ImporterInformationCard` and `AdQuestionsSection` are original, the sidebar sizes are original.
To revert this change: remove the `style={zoomedRootStyle(zoom)}` line (and restore `h-screen`) in `Sidebar.tsx`, and rename `dwide:` back to `2xl:` in the six files.

## Change 10: no desktop width cap on the Seller and Buyer pages
On a wide screen the pages were centred in a 1590-1640px box, leaving wide empty bands that a laptop never showed. The caps are removed so the
content keeps the same small padding on laptop and desktop.

| File | Before | After |
|---|---|---|
| `src/components/layout/common/Sidebar.tsx` (the area every Seller and Buyer page sits in) | `max-w-[1640px]` | `max-w-none` |
| Seller + Buyer pages: `AdGalleryPage`, `BuyerCarDetails`, `BuyerMyOffer`, `BuyerRequestCar`, `help-support` (both), `profile-setting`, `RecentlyViewedCars`, `SavedCars`, `Tracking` (both), `CallBackRequests`, `Enquiries`, `MyCars`, `Offers`, `profile-settings`, `RequestedCars`, `SalerHome`, `SellerAdGallery`, `SellerCarDetails`, `wallet` | `max-w-[1590px]`, `max-w-[1600px]`, `max-w-[1610px]`, `max-w-[1630px]` | `max-w-none` |

To revert: put the old `max-w-[...]` value back in those files.

## Change 11: Seller and Buyer pop-ups and tables (2026-11-26)
| File | Before | After |
|---|---|---|
| `src/index.css` | (nothing) | new rule `body.cos-zoomed > div.fixed.inset-0 > * { zoom: var(--cos-zoom, 1); }`: pop-ups drawn into `<body>` (a full-screen backdrop with the panel inside) get the same 0.8 scale as the dashboard behind them |
| `src/components/layout/common/Sidebar.tsx` | (nothing) | `useEffect` adds the class `cos-zoomed` and `--cos-zoom` to `<body>` while a Seller / Buyer dashboard is open, and removes them when it closes. Public pages never have the class. |
| `src/pages/saler/Offers.tsx` (All Offers list, two places) | `min-w-[1302px]` (the list scrolled sideways on a laptop) | `min-w-[1200px]` |
| `src/components/notifications/NotificationsView.tsx` (Seller + Buyer + Auction notification pages) | `max-w-[1610px]` | `max-w-none` (same padding on laptop and desktop) |

Pop-ups drawn inside the page (a `fixed inset-0` box in a page) are inside the scaled shell and scale with it automatically. Not scaled: toasts, the header's
bell / message / profile menus, and select-box drop-downs (small floating menus placed from the element's on-screen position).

## Change 12: public site ("app" pages) on a laptop (2026-11-26)
Same method as the Seller / Buyer dashboards: the desktop design, shown whole at the fixed 0.8 scale from 1024px up. Layouts are not changed.

| File | Before | After |
|---|---|---|
| `src/components/layout/app-view/AppLayout.tsx` (header, every public page, footer) | `<div className="flex flex-col min-h-screen bg-white">` | the same `<div>` with `style={{ zoom, minHeight: 100/zoom vh }}` from `useDesktopZoom(WIDE_DESIGN_ZOOM)`; `usePopupZoom(zoom)` so pop-ups drawn into `<body>` get the same scale |
| `src/hooks/useDesktopZoom.ts` | pop-up scale code written inside `common/Sidebar.tsx` | new hook `usePopupZoom(zoom)` (same code), used by `AppLayout` and by the dashboards' `Sidebar.tsx` |
| `src/pages/app/AppHome.tsx`: featured block | `xl:w-[420px] 2xl:w-[560px]`, `xl:h-[760px] 2xl:h-[898px]` | `xl:w-[420px] dwide:w-[560px]`, `xl:h-[760px] dwide:h-[898px]` (the wide layout from 1280px, as in the dashboards) |
| `src/pages/app/AppHome.tsx`: hero height | `md:min-h-[clamp(640px,100svh,962px)]` (followed the window height, so the hero stretched or shrank differently from the rest of the page when the window or browser zoom changed) | `md:min-h-[clamp(700px,125svh,900px)]` (hero fits the window on a laptop so the whole search panel and the Japan clock are visible; 125svh = window height at the 0.8 page scale; never taller than 900px = 720px on screen, so a desktop is the same fixed height). Earlier tries: fixed `900px`, and `clamp(640px,125svh,1200px)`. |

Not changed: the centred content widths of the public pages (`max-w-[1320px]`, `[1360px]`, `[1400px]`, `[1610px]`) and the footer. They give a marketing page its side margins.
To revert: remove the `style` and the two hook calls in `AppLayout.tsx`, rename `dwide:` back to `2xl:`, restore the hero `clamp`.

## Change 13: no width limits on the public pages (2026-11-26)
Public content no longer stops at a maximum width, so the side padding is the same on a laptop and on a desktop.

| File | Before | After |
|---|---|---|
| `src/pages/app/AboutUs.tsx` (4 places), `HowToBuy.tsx` (3), `Updates.tsx` (3), `AdDetailPage.tsx` (3), `AppHome.tsx` (5 `max-w-7xl` / `max-w-6xl` and 2 `max-w-[1360px]`), `AuctionSheet.tsx`, `ContactUs.tsx`, `TermsAndConditions.tsx` (1 each) | `max-w-7xl` (1280px), `max-w-6xl` (1152px), `max-w-[1360px]` | `max-w-none` |
| `src/pages/app/CarsUnderOffers.tsx`, `GuestCarListing.tsx` (2), `GuestAdGalleryPage.tsx` | `max-w-[1400px]`, `max-w-[1400px]`, `max-w-[1610px]` | `max-w-none` |
| `src/components/layout/common/Footer.tsx` (2 places) | `max-w-[1320px]` | `max-w-none` |

Left as they were: the header pill (`max-w-7xl` in `AppHeader.tsx`), the hero search card (`max-w-[1048px]` in `VehicleFilterPanel.tsx`), and the narrow text limits (`max-w-2xl`, `max-w-md`, ...).
To revert: put the old `max-w-...` value back in those files.

## Things that were tried and are NOT in the code any more
- `.dashboard-compact { zoom: 0.9 }` in `src/index.css` and a wrapper in the two layout files: removed (replaced by Change 3,
  which also covers the header and sidebar).
- `min-[1300px]` to `min-[1280px]` in `SavedCars.tsx`, `RecentlyViewedCars.tsx` (Buyer pages): put back to `1300px`.

## Not changed (and why)
- `src/pages/auction/SalesStatistics.tsx`: its table is one drawing that scales with its own box (`cqw` units) so its columns can
  never overlap.
- `src/pages/app/AppHome.tsx` hero `min-h-[clamp(640px,100svh,962px)]` follows the window height, not its width.
- The `min-[1300px]` layouts of the Buyer saved / recently viewed cars pages: they change only between 1280 and 1299px.

## Change 14 — Recently viewed section broke on desktop
| Where | Before | After |
|---|---|---|
| `AppHome.tsx`: `RecentlyViewedThumb`, `RecentlyViewedEmptySlot`, loading skeleton (lg and up only) | picture box `aspect-square` | `lg:aspect-auto lg:flex-1 lg:min-h-0` (picture fills its grid row; phones and tablets keep the square) |
| `AppHome.tsx`: desktop grid | `grid-rows-2` | `grid-rows-[repeat(2,minmax(0,1fr))]` |
Cause: the public pages have no width limit, so on a 1920px screen each square picture became about 600px tall and overflowed the section's fixed height. Measured at 1024, 1280, 1536, 1920 and 2560px: section height unchanged, all pictures inside it, no horizontal scroll.

## Change 15 — Side padding on Cars Newly Added, Recently viewed, Global Arrival
| Where | Before | After |
|---|---|---|
| `AppHome.tsx`: inner wrapper of Cars Newly Added, Global Arrival, Recently viewed (and its loading state), 1024px and up | `max-w-none` (full width) | `max-w-none lg:w-[76%]` (centred, 12% free on each side, as in the designs; phones and tablets unchanged) |
| `AppHome.tsx`: Recently viewed big card width, 1280px and up | `dwide:w-[560px]` | `dwide:w-[44%]` (stays in proportion with the narrower section) |

## Change 16 — Default side padding on all public (app) pages
When Change 11 removed the width limits (`max-w-7xl` / `max-w-6xl` / `max-w-[1360px]` / `max-w-[1400px]` / `max-w-[1610px]`) the content ran edge to edge. Every one of those wrappers (now `max-w-none`) also gets `lg:w-[76%]` (centred, about 12% free each side, 1024px and up; phones and tablets unchanged).
Files: `src/pages/app/` `AboutUs` (4), `HowToBuy` (3), `Updates` (3), `AdDetailPage` (3), `AuctionSheet`, `ContactUs`, `TermsAndConditions`, `CarsUnderOffers` (also dropped its `lg:px-[92px]`, which would have doubled the padding), `GuestCarListing` (2), `GuestAdGalleryPage`, `AppHome` (the two remaining wrappers).
To revert: remove `lg:w-[76%]` from those lines (and put `lg:px-[92px]` back on `CarsUnderOffers`).

## Change 17 — Contact Us form alignment
| Where | Before | After |
|---|---|---|
| `src/pages/app/ContactUs.tsx`: the form, 1024px and up | `max-w-2xl lg:ml-[220px] xl:ml-[330px]` (pushed right by a fixed amount, so off-centre once the page got wider) | `lg:mx-auto lg:w-[58%] lg:max-w-none` (centred under "Get in touch" area, about 58% of the content width, as in the design) |

## Change 18 — App hero (all pages) and header on a desktop screen
Only screens 1536px wide and up (`2xl:`, real window width) change; laptops are unchanged.
| Where | Before | After |
|---|---|---|
| `AppHome.tsx` hero height | `md:min-h-[clamp(700px,125svh,900px)]` (stopped at 720px on screen, so it looked wide and flat on a desktop) | `md:min-h-[clamp(700px,125svh,1200px)]` (fills a desktop window up to about 960px on screen, like the original; laptops still fit the window). This also stops the search panel's upward shift (`top-[-180px]` on windows 940px tall or more) from covering the sub-heading. |
| Hero of `AboutUs`, `HowToBuy`, `Updates`, `ContactUs`, `TermsAndConditions`, `AuctionSheet`, `CarsUnderOffers` | `xl:h-[460px]` (368px on screen at the 0.8 scale) | added `2xl:h-[575px]` (460px on screen, as before the scale) |
| `AppHeader.tsx` menu links | `text-sm` (14px), gap `0.875rem`, left margin `8rem` | added `2xl:text-[17px] 2xl:gap-[1.125rem] 2xl:ml-[4rem]` |
| `ui/AuthDialog.tsx` Login / Register buttons in the header | `text-sm` | added `2xl:text-[17px]` |

## Change 19 — App header spacing on a desktop screen (1536px and up only, `2xl:`)
`src/components/layout/app-view/AppHeader.tsx`
| Part | Before | After (added) |
|---|---|---|
| space above the header | `pt-4` | `2xl:pt-6` |
| header width limit | `max-w-7xl` | `2xl:max-w-[1600px]` |
| gap between the two pills | `gap-3` | `2xl:gap-5` |
| main pill: height / side padding | `h-12`, `px-4 md:px-5` | `2xl:h-16`, `2xl:px-8` |
| logo height | `md:h-7` | `2xl:h-9` |
| gap logo to menu | `ml-[8rem]` | `2xl:ml-[6rem]` (larger logo and wider pill, so the visible gap is bigger) |
| gap between menu links | `gap-[0.875rem]` | `2xl:gap-6` |
| Login / Register pill | `h-12 px-3` | `2xl:h-16 2xl:px-5` |

## Change 20 — Live Auction page: calendar instead of the Sort dropdown
`src/pages/auction/AuctionLive.tsx`: the "Sort" dropdown (Auction date / Lowest Price / Highest Price / Newest Year / Lowest Mileage) is replaced by an "Auction date" calendar field with a clear (x) button; the list is always in auction-date order. The picked day filters All / Newly Listed / Finished / Cancelled on the server and My Favorites / My Bids on the page.
`src/api/japanAuction.ts`: `LotFilters` has an optional `date` (YYYY-MM-DD).
`cars_on_ship/japan_auction.py` (`_where`): new `date` filter, `auction_date` between `DATE 00:00:00` and `DATE 23:59:59` (Japan time). The tab counts use the same filter.
To revert: put the `Sort` select back, and remove the `date` block in `_where`.

## Change 21 — Live Auction page: cards removed, Search Vehicle starts closed
`src/pages/auction/AuctionLive.tsx`: removed the four cards above the search panel (Japanese Auctions, Sales Statistics, Fixed Price mix, Fixed Price), together with their component, images and the counters request. `SearchPanel` `open` starts as `false` (it opens with the Requirements header button). To revert: restore the cards block and set `useState(true)`.

## Change 22 — Live Auction page: Cars by Make list order
`src/pages/auction/AuctionLive.tsx`: the make list is now Any, then the popular makes (Acura, Alfa Romeo, Aston Martin, Audi, Bentley, BMW, Bugatti, Buick, BYD, Toyota, Honda, Nissan, Mazda, Mitsubishi, Suzuki, Lexus, in that order, only those the auction has), a thin divider line, then all other makes A to Z. Before: Any, then every make A to Z. Same priority list as `VehicleFilterPanel.tsx`.

## Change 23 — Live Auction page: Cars by Make shows only ten makes (replaces Change 22)
`src/pages/auction/AuctionLive.tsx`: the list is only All, Audi, Bentley, BMW, Toyota, Honda, Nissan, Mazda, Mitsubishi, Suzuki, Lexus (in that order; a make the auction does not have is skipped). "All" is the old "Any" (same value, new label). The divider and the A to Z list of other makes from Change 22 are removed.

## Change 24 — One popular-makes list for every make filter
New `src/constants/priorityMakes.ts`: Audi, Bentley, BMW, Toyota, Honda, Nissan, Mazda, Mitsubishi, Suzuki, Lexus. Used by `components/vehicle-filters/VehicleFilterPanel.tsx` (cars page filters and advanced search), `pages/app/AppHome.tsx` (hero search and the second search panel), `pages/app/GuestCarListing.tsx` and `pages/auction/AuctionLive.tsx`. Before, three files each had their own copy of a longer 16-make list (Acura, Alfa Romeo, Aston Martin, Audi, Bentley, BMW, Bugatti, Buick, BYD, Toyota, Honda, Nissan, Mazda, Mitsubishi, Suzuki, Lexus). In the website filters the full make list still follows below the divider; on the Live Auction page only these ten are listed (Change 23).

## Change 25 — Live Auction page: Cars by Make shows the popular makes, a divider, then ALL makes (replaces Change 23)
`src/pages/auction/AuctionLive.tsx`: All, the ten popular makes (`constants/priorityMakes.ts`), a divider line, then the full list of makes A to Z, the same approach as the website's make filters (where the popular makes also appear again in the full list). Change 23 had cut the list to only the ten makes by mistake.

## Change 26 — Live Auction page: type a letter to jump in every Search Vehicle list
`src/pages/auction/AuctionLive.tsx`: new `typeAhead` handler on every list of the Search Vehicle panel (Cars by Make, Model, Chassis ID, Condition, Auction, Colours, Status, Gearbox). With a list item selected or focused, typing characters (several within 0.8 s are joined, e.g. "su") scrolls the list to the first entry starting with them and highlights it. Items also get an orange focus colour (`focus-visible`). To revert: remove `onKeyDown={typeAhead}` from the three `<ul>` and the `typeAhead` helper.

## Change 27 — Type-to-jump: the same letter again walks through every match
`src/pages/auction/AuctionLive.tsx` (`typeAhead`): pressing the same letter again and again (at any speed) moves to the next entry starting with it and wraps round at the end; typing different letters quickly still builds a word ("su" → SUZUKI).

## Change 28 — Auction car detail: Deposit button removed from the Place Bid box
`src/pages/auction/AuctionLotDetail.tsx` (`PlaceBid`, `BidArea`): the orange "Deposit" button next to "Wallet Balance" and the code that only it used (`onDeposit`, `depositOnly`) are removed. The deposit pop-up still opens by itself when a bid is more than the wallet covers. To revert: put the button and the `depositOnly` state back.

## Change 29 — "Live Auction" renamed "Japan Auction"
Sidebar item (`components/layout/auction-view/AuctionSidebar.tsx`: `Live Auction` to `Japan Auction`), the page heading on `/auction/live` (`pages/auction/AuctionLive.tsx`: `Japanese auctions` to `Japan Auction`) and the matching card title on the Auction dashboard (`pages/auction/AuctionDashboard.tsx` line 349: `Japanese Auctions` to `Japan Auction`). The web address `/auction/live` is unchanged. The sample event title "Live Auction Report Workshop" on the Updates page was left alone (it is a different thing).

## Change 30 — Japan Auction list loads more by itself
`src/pages/auction/AuctionLive.tsx`: the "Show more (n)" button under the table is removed. A small marker after the last row loads the next page when it comes within 600px of the visible area (`IntersectionObserver`); "Loading more vehicles…" shows while it loads, and nothing shows once every lot is loaded. To revert: restore the button (`search.fetchNextPage()` on click) and remove the `endRef` effect.

## Change 31 — Japan Auction list: bid columns refresh every 30 seconds
`src/api/auctionBids.ts`: `useBidInfo(lotIds, pollMs?)` has an optional `refetchInterval`. `src/pages/auction/AuctionLive.tsx` calls it with 30 seconds, so the Status and My Bid columns (your bid and the highest bid of others) update by themselves. The page, the scroll position and the loaded rows stay as they are. Polling pauses while the browser tab is hidden. Favorites and Bids pages call the hook without it, so they are unchanged. To revert: remove the second argument on `useBidInfo(rowIds, …)`.
