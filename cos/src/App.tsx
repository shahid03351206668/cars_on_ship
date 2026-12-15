import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import GuestAdGalleryPage from "@/pages/app/GuestAdGalleryPage"
import AdDetailPage from "@/pages/app/AdDetailPage";
import AboutUs from "@/pages/app/AboutUs";
import Updates from "@/pages/app/Updates";
import ContactUs from "@/pages/app/ContactUs";
import TermsAndConditions from "@/pages/app/TermsAndConditions";
import HowToBuy from "@/pages/app/HowToBuy";
import AuctionSheet from "@/pages/app/AuctionSheet";
import AuctionSheetVerification from "@/pages/app/AuctionSheetVerification";
import { useSocketConnection } from "@/hooks/useSocketConnection";
import PageNotFound from "@/pages/app/PageNotFound";
import AppLayout from "./components/layout/app-view/AppLayout";
import AppHome from "./pages/app/AppHome";
import GuestCarListing from "./pages/app/GuestCarListing";
import BuyerHome from "./pages/buyer/BuyerHome";
import BuyerLayout from "./components/layout/buyer-view/BuyerLayout";
import SalerLayout from "./components/layout/saler-view/SalerLayout";
import SalerHome from "./pages/saler/SalerHome";
import ProtectedRoute from "./components/layout/ProtectedRoute";
import AuctionLayout from "./components/layout/auction-view/AuctionLayout";
import AuctioneerLayout from "./components/layout/auctioneer-view/AuctioneerLayout";
import AuctioneerDashboard from "./pages/auctioneer/AuctioneerDashboard";
import AuctioneerWinningCars from "./pages/auctioneer/AuctioneerWinningCars";
import AuctioneerShippedCars from "./pages/auctioneer/AuctioneerShippedCars";
import AuctioneerHistory from "./pages/auctioneer/AuctioneerHistory";
import AuctioneerCalendarPage from "./pages/auctioneer/AuctioneerCalendarPage";
import AuctioneerAllAuctions from "./pages/auctioneer/AuctioneerAllAuctions";
import AuctioneerProfile from "./pages/auctioneer/AuctioneerProfile";
import AuctionDashboard from "./pages/auction/AuctionDashboard";
import AuctionLive from "./pages/auction/AuctionLive";
import AuctionBids from "./pages/auction/AuctionBids";
import AuctionTracking from "./pages/auction/AuctionTracking";
import AuctionRecentlyWatched from "./pages/auction/AuctionRecentlyWatched";
import AuctionProfileSettings from "./pages/auction/AuctionProfileSettings";
import AuctionLotDetail from "./pages/auction/AuctionLotDetail";
import AuctionFavorites from "./pages/auction/AuctionFavorites";
import AuctionWallet from "./pages/auction/AuctionWallet";
import AuctionPayments from "./pages/auction/AuctionPayments";
import AuctionDeposit from "./pages/auction/AuctionDeposit";
import AuctionWinningBid from "./pages/auction/AuctionWinningBid";
import AuctionAccountReport from "./pages/auction/AuctionAccountReport";
import SellerCarDetails from "./pages/saler/SellerCarDetails";
import { useAuthStore } from "./store/auth";
import HelpSupport from "./pages/saler/help-support";
import Notifications from "./pages/saler/notifications";
import CallBackRequests from "./pages/saler/CallBackRequests";
import Enquiries from "./pages/saler/Enquiries";
import CarsUnderOffers from "./pages/app/CarsUnderOffers";
import RequestedCars from "./pages/saler/RequestedCars";
import ProfileSettings from "./pages/saler/profile-settings";
import WalletPayments from "./pages/saler/wallet";
import BuyerWallet from "./pages/buyer/Wallet";
import ScrollToTop from "./lib/ScrollToTop";
import RegistrationSuccessDialog from "@/components/ui/RegistrationSuccessDialog";
import LogoutConfirmDialog from "@/components/ui/LogoutConfirmDialog";
import Addcar from "./pages/saler/Addcar";
import MyCars from "./pages/saler/MyCars";
// import Deals from "./pages/saler/Deals";
import Offers from "./pages/saler/Offers";
import SalerTracking from "./pages/saler/Tracking";
import BrowseCarsPage from "./pages/buyer/BrowseCar";
import BuyerCarDetail from "./pages/buyer/BuyerCarDetails";
import BuyerMyOffer from "./pages/buyer/BuyerMyOffer";
import BuyerRequestCar from "./pages/buyer/BuyerRequestCar";
import BuyerMessages from "./pages/buyer/BuyerMessages";
import SellerMessages from "./pages/saler/SellerMessages";
import BuyerHelpSupport from "./pages/buyer/help-support";
import AuctionHelpSupport from "./pages/auction/AuctionHelpSupport";
import AuctionSalesStatistics from "./pages/auction/AuctionSalesStatistics";
import BuyerProfileSettings from "./pages/buyer/profile-setting";
import BuyerNotifications from "./pages/buyer/notifications";
import AuctionNotifications from "./pages/auction/AuctionNotifications";
import AuctioneerNotifications from "./pages/auctioneer/AuctioneerNotifications";
import AuctioneerLotDetail from "./pages/auctioneer/AuctioneerLotDetail";
import Tracking from "./pages/buyer/Tracking";
import ImporterDetail from "./pages/buyer/ImporterDetail";
import RecentlyViewedCars from "./pages/buyer/RecentlyViewedCars";
import SavedCars from "./pages/buyer/SavedCars";
import AdGalleryPage from "./pages/buyer/AdGalleryPage";
import SellerAdGallery from "./pages/saler/SellerAdGallery";
// import { useSocketTestUtils } from './hooks/testSocket'



const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 5 * 60 * 1000 },
    mutations: { retry: 0 },
  },
});


const basename = window.location.pathname.startsWith('/cos_app') ? '/cos_app' : '/';

/** If already logged in, skip the landing page and go straight home */
// function RootRedirect() {
//   const { isAuthenticated, user } = useAuthStore();
//   if (isAuthenticated && user) {
//     return (
//       <Navigate
//         to={user.role === "Sales User" ? "/seller" : "/buyer"}
//         replace
//       />
//     );
//   }
//   return <AppHome />;
// }

function RootRedirect() {
  return <AppHome />;
}

/**
 * Renders Profile & Settings on the /buyer dashboard.
 *
 * Dual-role accounts (Sales User + Buyer, granted automatically at
 * signup) never get their own Buyer Profile doc — they only ever have a
 * Saler Profile. So for those accounts we render the SAME Saler
 * ProfileSettings component here that /seller/profile-settings uses,
 * instead of BuyerProfileSettings. A Buyer-only account (no Sales User
 * role) still gets its own BuyerProfileSettings as before.
 */
function BuyerProfileSettingsRoute() {
  const user = useAuthStore((s) => s.user);
  // Same fallback ProtectedRoute uses for a stale cached session that
  // predates the roles array (only has the old single `role` field).
  const roles = user?.roles ?? (user?.role ? [user.role] : []);
  const hasBothRoles = roles.includes("Sales User") && roles.includes("Buyer");

  return hasBothRoles ? <ProfileSettings /> : <BuyerProfileSettings />;
}

/** Root component to initialize socket test utilities */
function AppRoot() {
  // Keeps the live socket connected for whoever is logged in.
  useSocketConnection();
  // Initialize socket test utilities for development
  // useSocketTestUtils();

  return (
    <Routes>
      {/* ── Guest routes ── */}
      <Route element={<AppLayout />}>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/cars" element={<GuestCarListing />} />
        <Route path="/cars-under-offers" element={<CarsUnderOffers />} />
        <Route path="/aboutus" element={<AboutUs />} />
        <Route path="/how-to-buy" element={<HowToBuy />} />
        <Route path="/auction-sheet" element={<AuctionSheet />} />
        <Route path="/auction-sheet/verify" element={<AuctionSheetVerification />} />
        <Route path="/update" element={<Updates />} />
        <Route path="/terms" element={<TermsAndConditions />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="cars/:name" element={<AdDetailPage />} />
        <Route path="cars/:name/gallery" element={<GuestAdGalleryPage  />} />

        {/* Catch-all for the guest layout — keeps the normal header/footer
            around any unrecognized top-level path (e.g. a typo like
            /carz, or any path Frappe's wildcard route rule forwards here
            that isn't one of the routes above). Must stay LAST in this
            block: react-router matches top-down, so every real guest
            route above still wins first. */}
        <Route path="*" element={<PageNotFound />} />
      </Route>

      {/* ── Buyer (role-guarded) ── */}
      <Route
        path="/buyer"
        element={
          <ProtectedRoute allowedRole="Buyer">
            <BuyerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<BuyerHome />} />

        <Route path="browse" element={<BrowseCarsPage />} />
        <Route path="tracking" element={<Tracking />} />
        {/* :user is the seller's Frappe user id (email) — set by
            ImporterCard's onClick in BuyerHome, e.g.
            navigate(`/buyer/importerdetail/${seller.user}`). The page
            itself reads it via useParams and fetches that seller's full
            profile + ad listing through the login-gated
            get_seller_profile_detail / get_ads_by_seller endpoints. */}
        <Route path="importerdetail/:user" element={<ImporterDetail />} />
        <Route path="myoffer" element={<BuyerMyOffer />} />
        <Route path="wallet" element={<BuyerWallet />} />
        <Route path="messages" element={<BuyerMessages />} />
        <Route path="profile-settings" element={<BuyerProfileSettingsRoute />} />
        <Route path="notifications" element={<BuyerNotifications />} />
        <Route path="help-support" element={<BuyerHelpSupport />} />
        <Route path="request" element={<BuyerRequestCar />} />
        <Route path="recently-viewed-cars" element={<RecentlyViewedCars />} />
        <Route path="saved-cars" element={<SavedCars />} />
        <Route path="car/:name" element={<BuyerCarDetail />} />
        <Route path="car/:name/gallery" element={<AdGalleryPage />} />

        {/* Catch-all for any unrecognized /buyer/* sub-path — rendered
            inside BuyerLayout so the buyer nav/sidebar stays in place. */}
        <Route path="*" element={<PageNotFound />} />
      </Route>

      {/* ── Seller (role-guarded) ── */}
      <Route
        path="/seller"
        element={
          <ProtectedRoute allowedRole="Sales User">
            <SalerLayout />
          </ProtectedRoute>
        }
      >
        {/* 'index' matches exactly "/seller" */}
        <Route index element={<SalerHome />} />
        <Route path="car/:id" element={<SellerCarDetails />} />
        <Route path="messages" element={<SellerMessages />} />
        <Route path="car/:name/gallery" element={<SellerAdGallery />} />
        
        {/* Relative paths (no leading slash) */}
        <Route path="help-support" element={<HelpSupport />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="call-back-requests" element={<CallBackRequests />} />
        <Route path="requested-cars" element={<RequestedCars />} />
        <Route path="enquiries" element={<Enquiries />} />
        <Route path="profile-settings" element={<ProfileSettings />} />
        <Route path="wallet" element={<WalletPayments />} />
        <Route path="addcar" element={<Addcar />} />
        <Route path="mycars" element={<MyCars />} />
        {/* <Route path="deals" element={<Deals />} /> */}
        <Route path="offers" element={<Offers />} />
        <Route path="tracking" element={<SalerTracking />} />

        {/* Catch-all for any unrecognized /seller/* sub-path — rendered
            inside SalerLayout so the seller nav/sidebar stays in place. */}
        <Route path="*" element={<PageNotFound />} />
      </Route>

      {/* ── Auction User (role-guarded) ── */}
      <Route
        path="/auction"
        element={
          <ProtectedRoute allowedRole="Auction User">
            <AuctionLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AuctionDashboard />} />
        <Route path="lots" element={<AuctionLive />} />
        <Route path="lots/:lotId" element={<AuctionLotDetail />} />
        <Route path="bids" element={<AuctionBids />} />
        <Route path="tracking" element={<AuctionTracking />} />
        <Route path="recently-watched" element={<AuctionRecentlyWatched />} />
        <Route path="profile-settings" element={<AuctionProfileSettings />} />
        <Route path="live" element={<AuctionLive />} />
        <Route path="winning-bids" element={<AuctionWinningBid />} />
        <Route path="winning-bids/:id" element={<AuctionWinningBid />} />
        <Route path="favorites" element={<AuctionFavorites />} />
        <Route path="wallet" element={<AuctionWallet />} />
        <Route path="messages" element={<div className="flex h-full flex-col"><BuyerMessages /></div>} />
        <Route path="payments" element={<AuctionPayments />} />
        <Route path="account-report" element={<AuctionAccountReport />} />
        <Route path="help-support" element={<AuctionHelpSupport />} />
        <Route path="sales-statistics" element={<AuctionSalesStatistics />} />
        <Route path="general-purchase" element={<Navigate to="/auction/profile-settings?view=purchase" replace />} />
        <Route path="wallet/deposit" element={<AuctionDeposit />} />
        <Route path="notifications" element={<AuctionNotifications />} />
        <Route path="*" element={<PageNotFound />} />
      </Route>

      {/* ── Auctioneer (role-guarded) — one dashboard, nothing else ── */}
      <Route
        path="/auctioneer"
        element={
          <ProtectedRoute allowedRole="Auctioneer">
            <AuctioneerLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AuctioneerDashboard />} />
        <Route path="all-auctions" element={<AuctioneerAllAuctions />} />
        <Route path="lots/:lotId" element={<AuctioneerLotDetail />} />
        <Route path="winning-cars" element={<AuctioneerWinningCars />} />
        <Route path="calendar" element={<AuctioneerCalendarPage />} />
        <Route path="shipped-cars" element={<AuctioneerShippedCars />} />
        <Route path="history" element={<AuctioneerHistory />} />
        <Route path="profile" element={<AuctioneerProfile />} />
        <Route path="notifications" element={<AuctioneerNotifications />} />
        <Route path="*" element={<PageNotFound />} />
      </Route>

      {/* ── Fallback ──
          Catches anything outside the three trees above (there shouldn't
          normally be any, since the guest block's own "*" already covers
          every top-level path, but this is a safety net). */}
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={basename}>
        <ScrollToTop />
        <AppRoot />
        <RegistrationSuccessDialog />
        <LogoutConfirmDialog />

        {/* Toast Container */}
        <Toaster
          position="bottom-right"
          reverseOrder={false}
          gutter={8}
          toastOptions={{
            duration: 4000,
            style: {
              background: '#fff',
              color: '#000',
              boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
              borderRadius: '0.5rem',
              padding: '16px',
            },
            success: {
              style: {
                background: '#f0fdf4',
                color: '#166534',
                border: '1px solid #bbf7d0',
              },
              iconTheme: {
                primary: '#22c55e',
                secondary: '#f0fdf4',
              },
            },
            error: {
              style: {
                background: '#fef2f2',
                color: '#991b1b',
                border: '1px solid #fecaca',
              },
              iconTheme: {
                primary: '#ef4444',
                secondary: '#fef2f2',
              },
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
}