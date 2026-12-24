import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AccountDisabledError, renewAccount } from "../../api/auth";
import { Input } from "../../components/ui/input";
import PasswordInput from "../../components/ui/PasswordInput";
import { useLogin } from "../../hooks/useAuth";

const fieldInputClass =
  "h-12 rounded-xl border-0 bg-white px-4 text-sm shadow-none placeholder:text-gray-400 focus-visible:ring-1 focus-visible:ring-[#FC7844]/40";

export default function LoginFields({ redirectTo, onSuccess, onForgot }: { redirectTo?: string; onSuccess?: () => void; onForgot?: () => void }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const { mutate: login, isPending, error } = useLogin(redirectTo, onSuccess);

  // A disabled Auction User account: "Renew" switches it on again (free for now), then logs the person in
  const renew = useMutation({
    mutationFn: () => renewAccount(form),
    onSuccess: () => login(form),
  });
  const disabled = error instanceof AccountDisabledError;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    login(form);
  };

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
        <button type="button" onClick={onForgot} className="self-end text-sm text-gray-600 hover:text-[#FC7844]">
          Forgot password?
        </button>
      </div>

      {error && (
        <p className="px-3 py-2 text-sm text-center text-red-500 rounded-md bg-red-50">
          {(error as Error).message}
        </p>
      )}
      {disabled && (
        <button
          type="button"
          disabled={renew.isPending || isPending}
          onClick={() => renew.mutate()}
          className="h-[44px] w-full rounded-[8px] border border-[#f0652e] text-[15px] font-medium text-[#f0652e] transition-colors hover:bg-[#f0652e] hover:text-white disabled:opacity-60"
        >
          {renew.isPending ? "Renewing…" : "Renew"}
        </button>
      )}
      {renew.error && (
        <p className="px-3 py-2 text-sm text-center text-red-500 rounded-md bg-red-50">{(renew.error as Error).message}</p>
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
