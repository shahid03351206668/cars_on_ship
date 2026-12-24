import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { requestPasswordReset } from "../../api/auth";
import { Input } from "../../components/ui/input";
import PasswordInput from "../../components/ui/PasswordInput";
import { useLogin } from "../../hooks/useAuth";

const fieldInputClass =
  "h-12 rounded-xl border-0 bg-white px-4 text-sm shadow-none placeholder:text-gray-400 focus-visible:ring-1 focus-visible:ring-[#FC7844]/40";

export default function LoginFields({ redirectTo, onSuccess, onForgotChange }: { redirectTo?: string; onSuccess?: () => void; onForgotChange?: (forgot: boolean) => void }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const { mutate: login, isPending, error } = useLogin(redirectTo, onSuccess);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(form);
  };

  // Forgot password: asks for the e-mail and sends Frappe's standard reset link
  const [forgot, setForgotState] = useState(false);
  const setForgot = (v: boolean) => {
    setForgotState(v);
    onForgotChange?.(v);
  };
  const reset = useMutation({
    mutationFn: () => requestPasswordReset(form.email),
    onSuccess: () => toast.success("Password reset instructions have been sent to your email.", { duration: 2500 }),
  });

  if (forgot) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          reset.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <p className="text-sm text-gray-600">Enter your account email and we will send you a link to set a new password.</p>
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Email</label>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={handleChange}
            required
            className={fieldInputClass}
          />
        </div>
        {reset.error && (
          <p className="px-3 py-2 text-sm text-center text-red-500 rounded-md bg-red-50">{(reset.error as Error).message}</p>
        )}
        {reset.isSuccess && (
          <p className="px-3 py-2 text-sm text-center text-green-700 rounded-md bg-green-50">
            Password reset instructions have been sent to your email.
          </p>
        )}
        <button
          type="submit"
          disabled={reset.isPending}
          className="mx-auto mt-3 h-[44px] w-full max-w-[210px] rounded-[8px] bg-[#f0652e] text-[15px] font-normal tracking-[0.02em] text-white transition-colors hover:bg-[#d9561f] disabled:opacity-60"
        >
          {reset.isPending ? "Sending…" : "Send reset link"}
        </button>
        <button type="button" onClick={() => { setForgot(false); reset.reset(); }} className="text-sm text-gray-600 hover:text-[#FC7844]">
          Back to login
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">Email</label>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={handleChange}
          required
          className={fieldInputClass}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">Password</label>
        <PasswordInput
          name="password"
          autoComplete="current-password"
          placeholder="Your password"
          value={form.password}
          onChange={handleChange}
          required
          className={fieldInputClass}
        />
        <button type="button" onClick={() => setForgot(true)} className="self-end text-sm text-gray-600 hover:text-[#FC7844]">
          Forgot password?
        </button>
      </div>

      {error && (
        <p className="px-3 py-2 text-sm text-center text-red-500 rounded-md bg-red-50">
          {(error as Error).message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="mx-auto mt-3 h-[44px] w-full max-w-[210px] rounded-[8px] bg-[#f0652e] text-[15px] font-normal tracking-[0.02em] text-white transition-colors hover:bg-[#d9561f] disabled:opacity-60"
      >
        {isPending ? "Logging in…" : "Login"}
      </button>
    </form>
  );
}
