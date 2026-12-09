import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { useWelcomeStore } from "../../store/welcome";
import { dashboardPath } from "../../lib/dashboard";
import congratsImg from "@/assets/auth/congrats.png";

// Shown once, right after a successful registration (the person is already
// logged in by then). "Dashboard" goes to the dashboard of their role.
export default function RegistrationSuccessDialog() {
  const open = useWelcomeStore((s) => s.open);
  const hide = useWelcomeStore((s) => s.hide);
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, hide]);

  if (!open) return null;

  const goToDashboard = () => {
    const roles = user?.roles ?? (user ? [user.role] : []);
    hide();
    navigate(dashboardPath(roles), { replace: true });
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
      onClick={hide}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Account created"
        className="relative w-full max-w-[520px] rounded-[28px] bg-white px-6 pb-12 pt-16 text-center shadow-2xl sm:px-14"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={hide}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#161a3a] transition-opacity hover:opacity-70"
        >
          <X className="h-6 w-6" strokeWidth={2.5} />
        </button>

        <img src={congratsImg} alt="Congrats" className="mx-auto block w-[260px] max-w-full" />

        <p className="mx-auto mt-8 max-w-[300px] text-[22px] font-normal leading-[1.3] text-[#212123]">
          You have successfully created your account
        </p>
        <p className="mx-auto mt-5 max-w-[400px] text-[15px] leading-[1.5] text-[#9898a2]">
          Your account is valid for 15 days. After that, you’ll need to request a registration renewal to login again.
        </p>

        <button
          type="button"
          onClick={goToDashboard}
          className="mt-9 h-[44px] w-[186px] rounded-[8px] bg-[#f0652e] text-[16px] font-normal text-white transition-colors hover:bg-[#d9561f]"
        >
          Dashboard
        </button>
      </div>
    </div>
  );
}
