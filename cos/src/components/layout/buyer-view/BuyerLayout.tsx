import SwitchAccountMenu from "../common/SwitchAccountMenu";
import {
  Layers,
} from "lucide-react";
import { Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useMemo } from "react";
import { AppLayout, type SidebarItemType } from "../common/Sidebar";
import { useAuthStore } from "../../../store/auth";
import { useUnreadCount } from "../../../hooks/useUnreadCount";
import type { StatusParam } from "../../../lib/vehicleStatus";
import DashboardIcon from "../../../assets/icons/Dashboard.svg"
import MyCarsIcon from "../../../assets/icons/MyCars.svg"
import AllOffersIcon from "../../../assets/icons/AllOffers.svg"
import MessagesIcon from "../../../assets/icons/Messages.svg"
import HelpIcon from "../../../assets/icons/Help.svg"
import NotificationsIcon from "../../../assets/icons/Notification.svg"
import CarRequest from "../../../assets/icons/CarRequest.svg"
import CarTracking from "../../../assets/icons/CarTracking.svg"
import RecentViewCars from "../../../assets/icons/RecentViewCars.svg"
import SavedCars from "../../../assets/icons/SavedCars.svg"
import ProfileIcon from "../../../assets/icons/Profile.svg"
import WalletIcon from "../../../assets/icons/Wallet.svg"


function SvgIcon({
  src,
  alt,
  size = 18,
}: {
  src: string
  alt: string
  size?: number
}) {
  return (
    <img
      src={src}
      alt={alt}
      style={{ width: size, height: size }}
      className="shrink-0"
    />
  )
}

export default function BuyerLayout() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const currentUser = user?.name ?? "";
  const unreadCount = useUnreadCount(currentUser);

  // Landed / On Ship quick filters: they open All Cars with that status
  // applied; clicking the active one again clears it.
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const activeStatus = pathname === "/buyer/browse" ? searchParams.get("status") : null;
  const toggleStatus = (status: StatusParam) =>
    navigate(activeStatus === status ? "/buyer/browse" : `/buyer/browse?status=${status}`);
  const statusButtonClass = (active: boolean) =>
    `inline-flex h-9 md:h-[37px] items-center justify-center px-4 lg:px-5 text-sm lg:text-[14px] font-medium border rounded-xl transition-colors whitespace-nowrap shrink-0 ${
      active
        ? "border-gray-900 bg-gray-900 text-white"
        : "border-border text-foreground hover:bg-muted"
    }`;

  const menuItems: SidebarItemType[] = useMemo(
    () => [
      {
        label: "Dashboard",
        icon: <SvgIcon src={DashboardIcon} alt="dashboard" />,
        url: "/buyer",
      },
      {
        label: "All Cars",
        icon: <SvgIcon src={MyCarsIcon} alt="my cars" />,
        url: "/buyer/browse",
      },
      {
        label: "My Offers",
        icon: <SvgIcon src={AllOffersIcon} alt="all offers" />,
        url: "/buyer/myoffer",
      },
      {
        label: "Messages",
        icon: <SvgIcon src={MessagesIcon} alt="messages" />,
        url: "/buyer/messages",
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
      {
        label: "Request a Car",
        icon: <SvgIcon src={CarRequest} alt="car request" />,
        url: "/buyer/request",
      },
      {
        label: "Recently Watched",
        icon: <SvgIcon src={RecentViewCars} alt="recent view car" />,
        url: "/buyer/recently-viewed-cars",
      },
      {
        label: "Tracking",
        icon: <SvgIcon src={CarTracking} alt="car tracking" />,
        url: "/buyer/tracking",
        
      },
      {
        label: "Favourite Cars",
        icon: <SvgIcon src={SavedCars} alt="saved cars" />,
        url: "/buyer/saved-cars",
        
      },
      {
        label: "Others",
        icon: <Layers className="w-[18px] h-[18px]" />,
        url: "#",
        children: [
          {
            label: "Wallet / Payments",
            url: "/buyer/wallet",
            icon: <SvgIcon src={WalletIcon} alt="wallet" size={16} />,
          },
          {
            label: "Help & Support",
            url: "/buyer/help-support",
            icon: <SvgIcon src={HelpIcon} alt="help" size={16} />,
          },
          {
            label: "Notifications",
            url: "/buyer/notifications",
            icon: (
              <SvgIcon src={NotificationsIcon} alt="notifications" size={16} />
            ),
          },
          {
            label: "Profile & Settings",
            url: "/buyer/profile-settings",
            icon: <SvgIcon src={ProfileIcon} alt="profile" size={16} />,
          },
        ],
      },
    ],
    [unreadCount],
  );

  return (
    <AppLayout
      menuItems={menuItems}
      headerProps={{
        title: "Dashboard",
        searchPlaceholder: "Search cars, auctions...",
        profileSettingsUrl: "/buyer/profile-settings",
        actions: (
          <>
            <button
              onClick={() => toggleStatus("landed")}
              aria-pressed={activeStatus === "landed"}
              className={statusButtonClass(activeStatus === "landed")}
            >
              Landed Cars
            </button>
            <button
              onClick={() => toggleStatus("on-ship")}
              aria-pressed={activeStatus === "on-ship"}
              className={statusButtonClass(activeStatus === "on-ship")}
            >
              Cars On Ship
            </button>
            <SwitchAccountMenu current="buyer" />
            <button
              onClick={() => navigate("/buyer/request")}
              className="h-9 md:h-[37px] px-4 lg:px-5 text-sm lg:text-[14px] font-semibold rounded-xl bg-[#FC7844] text-white hover:bg-[#e04e1e] transition-colors whitespace-nowrap shrink-0"
            >
              Request a Car
            </button>
          </>
        ),
      }}
    >
      <Outlet />
    </AppLayout>
  );
}