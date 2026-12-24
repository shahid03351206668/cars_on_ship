import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { requestPasswordReset } from "../../api/auth";
import checkEmailCircle from "@/assets/auth/check-email-circle.svg";
import checkEmailPlane from "@/assets/auth/check-email-icon.svg";

/** The right-hand side of the "Forgot password" popup: asks for the e-mail and sends Frappe's standard reset link. */
export function ForgotPasswordForm({ onSent }: { onSent: () => void }) {
  const [email, setEmail] = useState("");
  const reset = useMutation({
    mutationFn: () => requestPasswordReset(email),
    onSuccess: onSent,
  });

  return (
    <div className="w-full">
      <h2 className="text-[32px] font-bold leading-tight text-[#212123]">Forgot password</h2>
      <p className="mt-3 max-w-[330px] text-base leading-[23px] text-[#6b6b73]">
        Enter your registered email ID and we will send you a link to reset your password.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          reset.mutate();
        }}
        className="mt-12"
      >
        <label htmlFor="forgot-email" className="text-base text-[#212123]">
          Registered Email ID
        </label>
        <div className="mt-2 flex items-stretch overflow-hidden rounded-[10px] border border-[#dcdce0] bg-white">
          <input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="Your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-[52px] min-w-0 flex-1 bg-transparent px-4 text-base text-[#212123] outline-none placeholder:text-gray-400"
          />
          <button
            type="submit"
            disabled={reset.isPending}
            aria-label="Send reset link"
            className="flex w-[62px] shrink-0 items-center justify-center rounded-[8px] bg-[#f0652e] text-white transition-colors hover:bg-[#d9561f] disabled:opacity-60"
          >
            {reset.isPending ? (
              <span className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <Send className="size-6" strokeWidth={1.6} />
            )}
          </button>
        </div>

        {reset.error && (
          <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-center text-sm text-red-500">{(reset.error as Error).message}</p>
        )}
      </form>
    </div>
  );
}

/** The "Check your Email" popup shown after the reset link has been sent. */
export function ForgotPasswordSent({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="flex w-full flex-col items-center px-6 pb-16 pt-14 text-center">
      <div className="relative size-[83px]">
        <img src={checkEmailCircle} alt="" className="absolute inset-0 size-full" />
        <img src={checkEmailPlane} alt="" className="absolute left-[39px] top-[43px] h-[21.3px] w-[21.37px]" />
      </div>
      <h2 className="mt-[24px] text-[24px] font-bold leading-[30px] text-[#212123]">Check your Email</h2>
      <p className="mt-5 max-w-[308px] text-base leading-[23px] text-[#212123]">We have sent a password reset link to your registered email.</p>
      <button
        type="button"
        onClick={onLogin}
        className="mt-6 h-[44px] w-[180px] rounded-[7px] bg-[#f0652e] text-[17px] text-white transition-colors hover:bg-[#d9561f]"
      >
        Login again
      </button>
    </div>
  );
}
