import { useState } from "react";
import { useCreateBuyerProfile } from "@/hooks/useAuth";

interface BuyerSetupDialogProps {
  onClose: () => void;
}

export default function BuyerSetupDialog({ onClose }: BuyerSetupDialogProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const { mutate, isPending, error } = useCreateBuyerProfile();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutate({ full_name: fullName, phone, email: email || undefined });
  };

  return (
    <div
      className="fixed inset-0 z-150 flex items-center justify-center bg-black/50 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[480px] bg-white rounded-2xl shadow-2xl p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-xl font-semibold mb-1 text-black">Set up your Buyer profile</h3>
        <p className="text-sm text-gray-500 mb-6">
          A few details, then we'll switch your account into Buyer mode. You can fill in the rest later.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            required
            placeholder="Full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full h-11 px-4 border border-border rounded-lg text-sm outline-none focus:border-[#FC7844] text-black"
          />
          <input
            required
            placeholder="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full h-11 px-4 border border-border rounded-lg text-sm outline-none focus:border-[#FC7844] text-black"
          />
          <input
            type="email"
            placeholder="Email (optional — defaults to your login email)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full h-11 px-4 border border-border rounded-lg text-sm outline-none focus:border-[#FC7844] text-black"
          />

          {error && <p className="text-sm text-red-500">{(error as Error).message}</p>}

          <button
            type="submit"
            disabled={isPending}
            className="w-full h-11 rounded-lg bg-[#FC7844] text-white font-semibold hover:bg-[#e04e1e] transition-colors disabled:opacity-60"
          >
            {isPending ? "Setting up..." : "Continue to Buyer dashboard"}
          </button>
        </form>

        <button
          onClick={onClose}
          className="absolute text-lg text-gray-400 top-4 right-4 hover:text-gray-700 transition-colors"
          aria-label="Close dialog"
        >
          ✕
        </button>
      </div>
    </div>
  );
}