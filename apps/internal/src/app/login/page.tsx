"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const API  = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const BASE = process.env.NEXT_PUBLIC_APP_URL ?? (typeof window !== "undefined" ? window.location.origin : "");

type Tab        = "phone" | "email";
type PhonePhase = "number" | "otp";

// After any login, check if user is admin — if so, set admin cookie and go to admin.
// Otherwise treat as seller.
async function routeByRole(token: string, refreshToken: string | undefined, seller: Record<string, unknown> | undefined, router: ReturnType<typeof useRouter>) {
  try {
    const r = await fetch(`${API}/admin/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (r.ok) {
      const d = await r.json();
      if (["ADMIN", "SUPER_ADMIN", "OPS"].includes(d.data?.user?.role)) {
        document.cookie = `admin_token=${token}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
        router.replace("/admin/overview");
        return;
      }
    }
  } catch {}

  // Seller path
  localStorage.setItem("bs_token", token);
  if (refreshToken) localStorage.setItem("bs_refresh", refreshToken);
  if (seller) localStorage.setItem("bs_seller", JSON.stringify(seller));
  document.cookie = `bs_token=${token}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`;
  router.replace(seller && (seller.hasStore || (seller as any).store) ? "/dashboard" : "/dashboard/onboarding");
}

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab]               = useState<Tab>("phone");
  const [phonePhase, setPhonePhase] = useState<PhonePhase>("number");

  const [phone, setPhone]       = useState("");
  const [otp, setOtp]           = useState("");
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [isSignup, setIsSignup] = useState(false);
  const [signupName, setSignupName] = useState("");

  const [loading, setLoading]           = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError]               = useState("");

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => { if (r.ok) router.replace("/dashboard"); })
      .catch(() => {});
  }, [router]);

  // ── Google ───────────────────────────────────────────────────
  async function handleGoogle() {
    setGoogleLoading(true); setError("");
    const redirectTo = `${BASE}/auth/callback`;
    console.log("[Google OAuth] redirectTo:", redirectTo);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    console.log("[Google OAuth] data:", data, "error:", error);
    if (error) { setError(error.message); setGoogleLoading(false); return; }
    if (data?.url) {
      console.log("[Google OAuth] redirecting to:", data.url);
      window.location.href = data.url;
    } else {
      setError("OAuth URL not returned. Check browser console.");
      setGoogleLoading(false);
    }
  }

  // ── Phone OTP ────────────────────────────────────────────────
  async function sendOtp() {
    if (phone.length !== 10) { setError("Enter a valid 10-digit mobile number."); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API}/auth/phone/send`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? "Failed to send OTP."); return; }
      setPhonePhase("otp");
    } catch { setError("Network error."); }
    finally { setLoading(false); }
  }

  async function verifyOtp() {
    if (otp.length !== 6) { setError("Enter the 6-digit OTP."); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API}/auth/phone/verify`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, otp }),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? "Invalid OTP."); return; }
      await routeByRole(json.data.token, json.data.refreshToken, json.data.seller, router);
    } catch { setError("Network error."); }
    finally { setLoading(false); }
  }

  // ── Email ────────────────────────────────────────────────────
  async function handleEmail() {
    setLoading(true); setError("");
    const url  = isSignup ? `${API}/auth/email/signup` : `${API}/auth/email/login`;
    const body = isSignup ? { email, password, name: signupName } : { email, password };
    try {
      const res = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error ?? "Authentication failed."); return; }
      const token       = json.data.token;
      const refreshToken = json.data.refreshToken;
      const seller      = json.data.seller ?? json.data.user;
      await routeByRole(token, refreshToken, seller, router);
    } catch { setError("Network error."); }
    finally { setLoading(false); }
  }

  const busy = loading || googleLoading;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50/40 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">

        {/* Logo */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-600 mb-4 shadow-lg shadow-brand-200">
            <svg className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M4 7h16M4 12h10M4 17h7"/>
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">BrandStack</h1>
          <p className="text-sm text-gray-500 mt-1">Sell smarter. Grow faster.</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">

          {/* Google */}
          <div className="p-5 pb-0">
            <button
              onClick={handleGoogle}
              disabled={busy}
              className="w-full flex items-center justify-center gap-2.5 border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              {googleLoading ? "Redirecting…" : "Continue with Google"}
            </button>
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-100"/></div>
              <div className="relative flex justify-center"><span className="bg-white px-3 text-xs text-gray-400">or</span></div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-100 px-5">
            {(["phone", "email"] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setError(""); setPhonePhase("number"); }}
                className={`flex-1 py-3 text-sm font-semibold transition-colors border-b-2 ${
                  tab === t ? "border-brand-600 text-brand-700" : "border-transparent text-gray-400 hover:text-gray-600"
                }`}
              >
                {t === "phone" ? "📱 Phone OTP" : "✉️ Email"}
              </button>
            ))}
          </div>

          <div className="p-5">

            {/* Phone OTP */}
            {tab === "phone" && (
              <div className="space-y-4">
                {phonePhase === "number" ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-2 uppercase tracking-wide">Mobile number</label>
                      <div className="flex overflow-hidden rounded-xl border border-gray-200 focus-within:ring-2 focus-within:ring-brand-300 focus-within:border-brand-400 transition-all">
                        <span className="flex items-center px-3 bg-gray-50 text-sm text-gray-500 font-medium border-r border-gray-200">🇮🇳 +91</span>
                        <input type="tel" inputMode="numeric" value={phone}
                          onChange={(e) => setPhone(e.target.value.replace(/\D/, "").slice(0, 10))}
                          onKeyDown={(e) => e.key === "Enter" && sendOtp()}
                          placeholder="98765 43210" autoFocus
                          className="flex-1 px-3 py-3 text-sm bg-white focus:outline-none" />
                      </div>
                    </div>
                    {error && <p className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
                    <button onClick={sendOtp} disabled={busy || phone.length !== 10}
                      className="w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40 transition-colors">
                      {loading ? "Sending OTP…" : "Get OTP"}
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Enter OTP</label>
                        <button onClick={() => { setPhonePhase("number"); setOtp(""); setError(""); }}
                          className="text-xs text-brand-600 hover:text-brand-800 font-medium">Change number</button>
                      </div>
                      <p className="text-xs text-gray-500 mb-3">OTP sent to <span className="font-semibold text-gray-700">+91 {phone}</span></p>
                      <input type="tel" inputMode="numeric" value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/, "").slice(0, 6))}
                        onKeyDown={(e) => e.key === "Enter" && verifyOtp()}
                        placeholder="• • • • • •" autoFocus
                        className="w-full rounded-xl border border-gray-200 focus:ring-2 focus:ring-brand-300 focus:border-brand-400 px-4 py-3 text-center text-2xl tracking-[0.6em] font-mono focus:outline-none transition-all" />
                    </div>
                    {error && <p className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
                    <button onClick={verifyOtp} disabled={busy || otp.length !== 6}
                      className="w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40 transition-colors">
                      {loading ? "Verifying…" : "Verify & Sign in"}
                    </button>
                    <button onClick={sendOtp} disabled={busy} className="w-full text-xs text-gray-400 hover:text-brand-600 py-1 transition-colors">
                      Resend OTP
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Email */}
            {tab === "email" && (
              <div className="space-y-4">
                {isSignup && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-2 uppercase tracking-wide">Your name</label>
                    <input type="text" value={signupName} onChange={(e) => setSignupName(e.target.value)}
                      placeholder="Priya Sharma"
                      className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 focus:border-brand-400 transition-all" />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-2 uppercase tracking-wide">Email address</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 focus:border-brand-400 transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-2 uppercase tracking-wide">Password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEmail()}
                    placeholder={isSignup ? "Min 8 characters" : "••••••••"}
                    className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 focus:border-brand-400 transition-all" />
                </div>
                {error && <p className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
                <button onClick={handleEmail} disabled={busy}
                  className="w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40 transition-colors">
                  {loading ? (isSignup ? "Creating…" : "Signing in…") : (isSignup ? "Create account" : "Sign in")}
                </button>
                <button onClick={() => { setIsSignup(!isSignup); setError(""); }}
                  className="w-full text-xs text-gray-400 hover:text-brand-600 py-1 transition-colors">
                  {isSignup ? "Already have an account? Sign in" : "New to BrandStack? Create account"}
                </button>
              </div>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-5 leading-relaxed">
          By continuing, you agree to BrandStack&apos;s<br/>Terms of Service &amp; Privacy Policy
        </p>
      </div>
    </div>
  );
}
