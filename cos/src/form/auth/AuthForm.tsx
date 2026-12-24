import { useState } from "react";
import LoginFields from "./LoginFields";
import RegisterFields from "./RegisterFields";

export type AuthType = "login" | "register";

interface Props {
  type: AuthType;
  /** Where to go after a successful login/register (default: the role dashboard). */
  redirectTo?: string;
  /** Called after a successful login/register (e.g. to close the dialog). */
  onSuccess?: () => void;
}

export default function AuthForm({ type, redirectTo, onSuccess }: Props) {
  const [forgot, setForgot] = useState(false);
  return (
    <div className="w-full">
      <h2 className={`font-bold text-gray-900 ${type === "register" ? "mb-8 text-[26px] font-semibold leading-tight" : "mb-6 text-2xl"}`}>
        {type === "login" ? (forgot ? "Reset Password" : "Login Now") : "Register Now"}
      </h2>

      {type === "login" ? (
        <LoginFields redirectTo={redirectTo} onSuccess={onSuccess} onForgotChange={setForgot} />
      ) : (
        <RegisterFields redirectTo={redirectTo} onSuccess={onSuccess} />
      )}
    </div>
  );
}