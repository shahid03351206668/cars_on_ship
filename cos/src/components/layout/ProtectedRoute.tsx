import { Navigate } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import type { UserRole } from "../../api/auth";
import { dashboardPath } from "../../lib/dashboard";

interface Props {
  children: React.ReactNode;
  allowedRole: UserRole;
}

export default function ProtectedRoute({ children, allowedRole }: Props) {
  const { isAuthenticated, user } = useAuthStore();

  // Not logged in → go to auth
  if (!isAuthenticated || !user) {
    return <Navigate to="/" replace />;
  }

  const roles = user.roles ?? [user.role]; // fallback for any stale cached session
  // An Auctioneer is kept on their own dashboard, even if the account somehow
  // also holds another role.
  if (roles.includes("Auctioneer") && allowedRole !== "Auctioneer") {
    return <Navigate to="/auctioneer" replace />;
  }

  if (!roles.includes(allowedRole)) {
    return <Navigate to={dashboardPath(roles)} replace />;
  }

  return <>{children}</>;
}