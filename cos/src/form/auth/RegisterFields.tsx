import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "../../components/ui/input";
import PasswordInput from "../../components/ui/PasswordInput";
import CustomSelect from "../../components/ui/CustomSelect";
import { useRegister } from "../../hooks/useAuth";
import { getSignupCountries, type UserRole } from "../../api/auth";

// The sign-up rules. They are the same as the ones the server checks (cars_on_ship/authentication.py), so the form
// and the server say the same thing.
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;
const MAX_COMPANY_LENGTH = 150;
const MAX_EMAIL_LENGTH = 254;
const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 15;
const MAX_PHONE_LENGTH = 20;
const NAME_RE = /^[\p{L}](?:[\p{L}]|[ '’.-]){1,99}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s\-().]+$/;

// The first thing wrong with the form, as a plain sentence, or "" when everything is fine.
function firstProblem(f: { user_name: string; company_name: string; email: string; phone: string; country: string; password: string; confirm_password: string }): string {
  const name = f.user_name.trim().replace(/\s+/g, " ");
  if (!name) return "Please enter your name.";
  if (!NAME_RE.test(name)) return `Your name must be 2 to ${MAX_NAME_LENGTH} characters and can only contain letters, spaces, hyphens, apostrophes and full stops.`;
  if (f.company_name.trim().length > MAX_COMPANY_LENGTH) return `Your company name can be at most ${MAX_COMPANY_LENGTH} characters long.`;
  const email = f.email.trim();
  if (!email) return "Please enter your email address.";
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) return "Please enter a valid email address, like name@example.com.";
  const phone = f.phone.trim();
  if (!phone) return "Please enter your phone number.";
  const digits = phone.replace(/\D/g, "").length;
  if (!PHONE_RE.test(phone) || digits < MIN_PHONE_DIGITS || digits > MAX_PHONE_DIGITS || phone.length > MAX_PHONE_LENGTH)
    return `Your phone number must have ${MIN_PHONE_DIGITS} to ${MAX_PHONE_DIGITS} digits. Only numbers, spaces and + - ( ) . are allowed.`;
  if (!f.country) return "Please select your country.";
  if (f.password.length < MIN_PASSWORD_LENGTH) return `Your password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  if (f.password.length > MAX_PASSWORD_LENGTH) return `Your password can be at most ${MAX_PASSWORD_LENGTH} characters long.`;
  if (!f.password.trim()) return "Your password cannot be only spaces.";
  if (f.password !== f.confirm_password) return "The two passwords don't match.";
  return "";
}

const fieldInputClass =
  "h-[42px] rounded-[8px] border border-[#d9d9d9] bg-white px-3.5 text-[13px] shadow-none placeholder:text-[12px] placeholder:text-[#a8a8b0] focus-visible:border-[#f0652e]/60 focus-visible:ring-0";

const roleOptions = [
  { value: "Buyer", label: "Buyer" },
  { value: "Sales User", label: "Sales User" },
  { value: "Auction User", label: "Auction User" },
];

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="text-[14px] text-[#212123]">
        {label}
        {required && <span className="text-[#e5252a]">*</span>}
      </label>
      {children}
    </div>
  );
}

export default function RegisterFields({ redirectTo, onSuccess }: { redirectTo?: string; onSuccess?: () => void }) {
  const [form, setForm] = useState({
    user_name: "",
    company_name: "",
    email: "",
    phone: "",
    country: "",
    role: "Buyer" as UserRole,
    password: "",
    confirm_password: "",
  });
  const [formError, setFormError] = useState("");

  const { mutate: register, isPending, error } = useRegister(redirectTo, onSuccess);
  const { data: countries = [], isLoading: countriesLoading } = useQuery({
    queryKey: ["signup-countries"],
    queryFn: getSignupCountries,
    staleTime: Infinity,
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = firstProblem(form);
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError("");
    register({
      user_name: form.user_name.trim().replace(/\s+/g, " "),
      company_name: form.company_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      country: form.country,
      role: form.role,
      password: form.password,
    });
  };

  const message = formError || (error as Error | null)?.message;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex w-full flex-col gap-4">
      <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <Field label="Name" required>
          <Input
            name="user_name"
            autoComplete="name"
            maxLength={MAX_NAME_LENGTH}
            placeholder="Your full name"
            value={form.user_name}
            onChange={handleChange}
            required
            className={fieldInputClass}
          />
        </Field>
        <Field label="Company Name">
          <Input
            name="company_name"
            autoComplete="organization"
            maxLength={MAX_COMPANY_LENGTH}
            placeholder="Write your company or trading name"
            value={form.company_name}
            onChange={handleChange}
            className={fieldInputClass}
          />
        </Field>

        <Field label="Email" required>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            maxLength={MAX_EMAIL_LENGTH}
            placeholder="Your Email"
            value={form.email}
            onChange={handleChange}
            required
            className={fieldInputClass}
          />
        </Field>
        <Field label="Phone Number" required>
          <Input
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={MAX_PHONE_LENGTH}
            placeholder="Your phone number"
            value={form.phone}
            onChange={handleChange}
            required
            className={fieldInputClass}
          />
        </Field>

        <Field label="Country" required>
          <select
            name="country"
            autoComplete="country-name"
            value={form.country}
            onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
            required
            className={`${fieldInputClass} w-full cursor-pointer outline-none ${form.country ? "text-[#212123]" : "text-[#a8a8b0]"}`}
          >
            <option value="">{countriesLoading ? "Loading…" : "Select your country"}</option>
            {countries.map((c) => (
              <option key={c} value={c} className="text-[#212123]">
                {c}
              </option>
            ))}
          </select>
        </Field>

        <div>
          <Field label="User Type" required>
            <CustomSelect
              value={form.role}
              onValueChange={(val) => setForm((p) => ({ ...p, role: val as UserRole }))}
              options={roleOptions}
              placeholder="Select your role"
              className="h-[42px] rounded-[8px] border border-[#d9d9d9] text-[13px] text-[#8a8a94]"
            />
          </Field>
        </div>

        <Field label="Password" required>
          <PasswordInput
            name="password"
            autoComplete="new-password"
            placeholder="••••••••••"
            maxLength={MAX_PASSWORD_LENGTH}
            value={form.password}
            onChange={handleChange}
            required
            className={fieldInputClass}
          />
        </Field>
        <Field label="Confirm Password" required>
          <PasswordInput
            name="confirm_password"
            autoComplete="new-password"
            placeholder="••••••••••"
            maxLength={MAX_PASSWORD_LENGTH}
            value={form.confirm_password}
            onChange={handleChange}
            required
            className={fieldInputClass}
          />
        </Field>
      </div>

      <p className="-mt-1 text-[12px] text-[#9898a2]">your password must be at least {MIN_PASSWORD_LENGTH} characters</p>

      {message && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-center text-sm text-red-500">{message}</p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="mx-auto mt-3 h-[44px] w-full max-w-[210px] rounded-[8px] bg-[#f0652e] text-[15px] font-normal tracking-[0.02em] text-white transition-colors hover:bg-[#d9561f] disabled:opacity-60"
      >
        {isPending ? "Creating account…" : "Register"}
      </button>
    </form>
  );
}
