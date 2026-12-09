import { useEffect } from "react";
import { LogOut } from "lucide-react";
import { useLogoutConfirm } from "../../store/logoutConfirm";

// Asks "Log out?" before any Logout button signs the person out.
export default function LogoutConfirmDialog() {
  const onConfirm = useLogoutConfirm((s) => s.onConfirm);
  const hide = useLogoutConfirm((s) => s.hide);
  const open = onConfirm !== null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, hide]);

  if (!onConfirm) return null;

  const confirm = () => {
    hide();
    onConfirm();
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-md"
      onClick={hide}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="logout-confirm-title"
        className="w-full max-w-[420px] rounded-[24px] bg-white px-6 pb-8 pt-9 text-center shadow-2xl sm:px-10"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="mx-auto flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#fff1ea]">
          <LogOut className="h-8 w-8 text-[#f0652e]" strokeWidth={2} />
        </span>

        <h2 id="logout-confirm-title" className="mt-5 text-[22px] font-semibold text-[#212123]">
          Log out?
        </h2>
        <p className="mx-auto mt-2 max-w-[300px] text-[15px] leading-[1.5] text-[#767676]">
          Are you sure you want to log out of your account?
        </p>

        <div className="mt-8 flex gap-3">
          <button
            type="button"
            onClick={hide}
            className="h-[44px] flex-1 rounded-[8px] border border-[#dcdcdc] text-[16px] font-medium text-[#212123] transition-colors hover:bg-[#f4f4f4]"
          >
            Cancel
          </button>
          <button
            type="button"
            autoFocus
            onClick={confirm}
            className="h-[44px] flex-1 rounded-[8px] bg-[#f0652e] text-[16px] font-medium text-white transition-colors hover:bg-[#d9561f]"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}
