import { ArrowRight } from 'lucide-react'
import { Outlet, useNavigate, Link } from 'react-router-dom'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AppLayout, type SidebarItemType } from '../common/Sidebar'
import { useAuthStore } from '../../../store/auth'
import { useUnreadCount } from '../../../hooks/useUnreadCount'
import SwitchAccountMenu from '../common/SwitchAccountMenu'
import { getRequestedCarsCount } from '../../../api/callBackRequests'

import DashboardIcon from "../../../assets/icons/Dashboard.svg"
import MyCarsIcon from "../../../assets/icons/MyCars.svg"
import AllOffersIcon from "../../../assets/icons/AllOffers.svg"
import MessagesIcon from "../../../assets/icons/Messages.svg"
import TrackingIcon from "../../../assets/icons/CarTracking.svg"
import CarRequestIcon from "../../../assets/icons/CarRequest.svg"
import RequestedCarsIcon from "../../../assets/icons/MyRequestedCars.svg"
import WalletIcon from "../../../assets/icons/Wallet.svg"
import HelpIcon from "../../../assets/icons/Help.svg"
import NotificationsIcon from "../../../assets/icons/Notification.svg"
import ProfileIcon from "../../../assets/icons/Profile.svg"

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

// Top of the sidebar: how many active car requests from buyers are aimed at
// this seller (requests that name them, or went out to every importer).
function RequestedCarsCard() {
  const { data: count, isLoading } = useQuery({
    queryKey: ['requested-cars-count'],
    queryFn: getRequestedCarsCount,
    staleTime: 1000 * 60,
    refetchInterval: 1000 * 60 * 2,
  })

  return (
    <Link
      to="/seller/requested-cars"
      className="flex w-[249px] items-center gap-3 rounded-[16px] border border-white bg-gradient-to-b from-white to-[#E8E8E8] px-3 py-2.5 text-[#212123] shadow-sm transition-shadow hover:shadow-md"
    >
      <img src={RequestedCarsIcon} alt="" className="h-9 w-9 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-semibold leading-tight">Requested Cars</p>
        <p className="mt-1 text-[13px] leading-snug text-[#656565]">
          <span className="font-bold text-[#F0652E]">
            {isLoading ? '…' : `${(count ?? 0).toLocaleString()} ${count === 1 ? 'car' : 'cars'}`}
          </span>{' '}
          requested by buyers
        </p>
      </div>
      <ArrowRight className="h-5 w-5 shrink-0 text-[#656565]" />
    </Link>
  )
}

export default function SalerLayout() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const currentUser = user?.name ?? ''
  const unreadCount = useUnreadCount(currentUser)
  // Pages that don't exist yet (Deals, Advance Received) are
  // listed but disabled — they show "(Coming Soon)" and can't be opened.
  const menuItems: SidebarItemType[] = useMemo(
    () => [
      {
        label: 'Dashboard',
        icon: <SvgIcon src={DashboardIcon} alt="dashboard" />,
        url: '/seller',
      },
      {
        label: 'My Cars',
        icon: <SvgIcon src={MyCarsIcon} alt="my cars" />,
        url: '/seller/mycars',
      },
      {
        label: 'All Offers',
        icon: <SvgIcon src={AllOffersIcon} alt="all offers" />,
        url: '/seller/offers',
      },
      {
        label: 'Messages',
        icon: <SvgIcon src={MessagesIcon} alt="messages" />,
        url: '/seller/messages',
        badge: unreadCount > 0 ? unreadCount : undefined,
      },
      {
        label: 'Tracking',
        icon: <SvgIcon src={TrackingIcon} alt="tracking" />,
        url: '/seller/tracking',
      },
      {
        label: 'Add Car',
        icon: <SvgIcon src={CarRequestIcon} alt="add car" />,
        url: '/seller/addcar',
      },
      {
        label: 'Requests',
        url: '#',
        section: true,
        children: [
          {
            label: 'Call Back Requests',
            url: '/seller/call-back-requests',
            icon: <SvgIcon src={CarRequestIcon} alt="call back requests" />,
          },
          {
            label: 'Enquiries',
            url: '/seller/enquiries',
            icon: <SvgIcon src={CarRequestIcon} alt="enquiries" />,
          },
        ],
      },
      {
        label: 'Others',
        url: '#',
        section: true,
        children: [
          {
            label: 'Wallet / Payments',
            url: '/seller/wallet',
            icon: <SvgIcon src={WalletIcon} alt="wallet" />,
          },
          {
            label: 'Advance Received',
            url: '/seller/advance-received',
            icon: <SvgIcon src={WalletIcon} alt="advance received" />,
            disabled: true,
          },
          {
            label: 'Help & Support',
            url: '/seller/help-support',
            icon: <SvgIcon src={HelpIcon} alt="help" />,
          },
          {
            label: 'Notifications',
            url: '/seller/notifications',
            icon: <SvgIcon src={NotificationsIcon} alt="notifications" />,
          },
          {
            label: 'Profile & Settings',
            url: '/seller/profile-settings',
            icon: <SvgIcon src={ProfileIcon} alt="profile" />,
          },
        ],
      },
    ],
    [unreadCount]
  )

  return (
    <AppLayout
      menuItems={menuItems}
      modernSidebar
      sidebarTop={<RequestedCarsCard />}
      headerProps={{
        searchPlaceholder: 'VIN, Model, Auction ID',
        profileSettingsUrl: '/seller/profile-settings',
        actions: (
          <>
            <SwitchAccountMenu current="seller" />

            <button
              onClick={() => navigate('/seller/addcar')}
              className="h-9 md:h-[37px] px-5 text-[14px] font-semibold rounded-xl bg-[#FC7844] text-white hover:bg-[#e04e1e] transition-colors"
            >
              Add Car
            </button>
          </>
        ),
      }}
    >
      <Outlet />
    </AppLayout>
  )
}
