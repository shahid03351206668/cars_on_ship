import { useState } from "react";
import AuthForm from "@/form/auth/AuthForm";
import type { AuthType } from "@/form/auth/AuthForm";
import { ForgotPasswordForm, ForgotPasswordSent } from "@/form/auth/ForgotPassword";

import loginImg from "@/assets/auth/login.jpg";
import registerImg from "@/assets/auth/register.jpg";
import forgotImg from "@/assets/auth/forgot-password.jpg";

interface AuthDialogProps {
  onClose?: () => void;
  /** Overrides the left-side image on the login view only. */
  loginImage?: string;
  /** Where to go after login/register instead of the role dashboard. */
  redirectTo?: string;
}

export default function AuthDialog({ onClose, loginImage, redirectTo }: AuthDialogProps) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<AuthType>("login");
  // login form, the forgot-password form, or the "Check your Email" notice
  const [view, setView] = useState<"form" | "forgot" | "sent">("form");

  const openAs = (t: AuthType) => {
    setType(t);
    setView("form");
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
    setView("form");
    onClose?.();
  };

  const forgot = type === "login" && view === "forgot";
  const sent = type === "login" && view === "sent";
  const currentImg = forgot ? forgotImg : type === "login" ? loginImage ?? loginImg : registerImg;
  // the register and forgot-password popups share the white, picture-in-a-frame look
  const isRegister = type === "register" || forgot;

  return (
    <>
      {/* Trigger Buttons (only show if this is the header version, not modal version) */}
      {!onClose && (
        <div className="flex gap-2">
          <button
            onClick={() => openAs("login")}
            className="font-semibold text-[#FC7844] hover:text-[#d96a3c] text-sm 2xl:text-[17px] h-8 px-4 transition-colors"
          >
            Login
          </button>
          <button
            onClick={() => openAs("register")}
            className="border-l border-gray-700 text-white hover:text-white/70 text-sm 2xl:text-[17px] h-8 px-4 transition-colors"
          >
            Register
          </button>
        </div>
      )}

      {/*
        Dialog Overlay
        - `z-100` was not a valid Tailwind class (the default scale stops at
          z-50), so this dialog effectively had no z-index at all and could
          render behind other z-50 elements like the site header. Fixed to
          `z-[100]`, an explicit arbitrary value.
        - Added `p-4` so the dialog never touches the screen edges on the
          smallest phones.
      */}
      {(open || onClose) && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-md p-4"
          onClick={handleClose}
        >
          {/*
            Outer card — holds the rounded corners/shadow and the close
            button. The close button lives here (outside the scrollable
            area below) so it stays pinned in the corner instead of
            scrolling away with long form content.
            `max-h-[90vh]` keeps the whole dialog within the viewport on
            short screens (e.g. a phone in landscape, or with the on-screen
            keyboard open) instead of growing taller than the screen with
            no way to reach the submit button.
          */}
          <div
            className={`relative w-full max-h-[90vh] bg-white rounded-2xl shadow-2xl overflow-hidden ${sent ? "max-w-[493px]" : isRegister ? "max-w-[1060px]" : "max-w-[900px]"}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button — outside the scrollable content, always visible */}
            <button
              onClick={handleClose}
              className={`absolute z-10 transition-colors ${isRegister || sent ? "top-6 right-7 text-xl font-bold text-[#161a3a] hover:opacity-70" : "text-lg text-gray-400 top-4 right-4 hover:text-gray-700"}`}
              aria-label="Close dialog"
            >
              ✕
            </button>

            {/* Scrollable content area — if content ever exceeds 90vh,
                this scrolls instead of clipping or overflowing the screen. */}
            {sent ? (
              <ForgotPasswordSent onLogin={() => setView("form")} />
            ) : (
            <div className={`grid max-h-[90vh] overflow-y-auto ${isRegister ? "md:grid-cols-[45fr_55fr]" : "md:grid-cols-2"}`}>
              {/* LEFT IMAGE
                  `key={type}` forces React to remount the img element whenever
                  the type switches, so the browser always loads the correct src
                  and never shows a stale cached frame. */}
              <div className={`relative hidden md:block ${isRegister ? "p-3.5" : ""}`}>
                <img
                  key={type}
                  src={currentImg}
                  alt={forgot ? "Forgot password" : type === "login" ? "Login" : "Register"}
                  className={`object-cover w-full h-full ${isRegister ? "rounded-[18px]" : ""}`}
                />
                {forgot && (
                  <button
                    type="button"
                    onClick={() => { setType("register"); setView("form"); }}
                    className="absolute left-7 top-7 rounded-[8px] bg-white px-7 py-2.5 text-base text-[#212123] transition-colors hover:bg-gray-100"
                  >
                    Register
                  </button>
                )}
                {!isRegister && <div className="absolute inset-0 bg-black/30" />}
                {!isRegister && <div className="absolute text-white bottom-6 left-6 right-6">
                  <h3 className="text-xl font-semibold">
                    {type === "login" ? "Login to continue" : "Join us today"}
                  </h3>
                  <p className="mt-2 text-sm text-white/80">
                    {type === "login"
                      ? "Access your account securely"
                      : "Create your account in seconds"}
                  </p>
                </div>}
              </div>

              {/* RIGHT FORM — padding now scales down slightly on the
                  smallest screens (was a fixed p-8 everywhere) so there's
                  more usable width for the inputs on narrow phones. */}
              <div className={`flex flex-col items-center justify-center p-6 sm:p-8 ${isRegister ? "bg-white md:px-12 md:py-10" : "bg-[#E8E8E8]"}`}>
                {forgot ? (
                  <ForgotPasswordForm onSent={() => setView("sent")} />
                ) : (
                  <AuthForm type={type} redirectTo={redirectTo} onSuccess={handleClose} onForgot={() => setView("forgot")} />
                )}

                {/* Switch type link — lets user toggle without closing */}
                {!forgot && (
                <p className="mt-6 text-sm text-center text-gray-500">
                  {type === "login" ? (
                    <>
                      Don't have an account?{" "}
                      <button
                        onClick={() => setType("register")}
                        className="font-semibold text-[#FC7844] hover:underline"
                      >
                        Register
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{" "}
                      <button
                        onClick={() => setType("login")}
                        className="font-semibold text-[#FC7844] hover:underline"
                      >
                        Login
                      </button>
                    </>
                  )}
                </p>
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}