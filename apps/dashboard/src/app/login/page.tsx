"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendOtp() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/auth/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      if (!res.ok) throw new Error("Failed to send OTP");
      setStep("otp");
    } catch {
      setError("Could not send OTP. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/auth/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, otp }),
      });
      if (!res.ok) throw new Error("Invalid OTP");
      const { data } = await res.json();
      localStorage.setItem("bs_token", data.token);
      router.push(data.seller.hasStore ? "/dashboard" : "/onboarding");
    } catch {
      setError("Invalid OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-50">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-lg">
        {/* Logo */}
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-brand-700">BrandStack</h1>
          <p className="mt-1 text-sm text-gray-500">Seller dashboard</p>
        </div>

        {step === "phone" ? (
          <>
            <label className="block text-sm font-medium text-gray-700">Mobile number</label>
            <div className="mt-1 flex overflow-hidden rounded-lg border border-gray-200 focus-within:ring-2 focus-within:ring-brand-400">
              <span className="flex items-center bg-gray-50 px-3 text-sm text-gray-500">+91</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/, "").slice(0, 10))}
                placeholder="10-digit number"
                className="flex-1 px-3 py-2.5 text-sm focus:outline-none"
              />
            </div>
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
            <button
              onClick={sendOtp}
              disabled={phone.length !== 10 || loading}
              className="mt-5 w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {loading ? "Sending…" : "Get OTP"}
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-gray-600">Enter the OTP sent to <strong>+91 {phone}</strong></p>
            <input
              type="text"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/, "").slice(0, 6))}
              placeholder="6-digit OTP"
              className="mt-3 w-full rounded-lg border border-gray-200 px-4 py-2.5 text-center text-xl tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
            <button
              onClick={verifyOtp}
              disabled={otp.length !== 6 || loading}
              className="mt-5 w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {loading ? "Verifying…" : "Verify & Login"}
            </button>
            <button
              onClick={() => { setStep("phone"); setOtp(""); setError(null); }}
              className="mt-3 w-full text-xs text-gray-400 hover:text-gray-600"
            >
              Change number
            </button>
          </>
        )}
      </div>
    </div>
  );
}
