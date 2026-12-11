"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

const STEPS = [
  { title: "Your Store",   desc: "Tell us about your brand"              },
  { title: "KYC",          desc: "GSTIN & PAN for compliance"            },
  { title: "Payments",     desc: "Accept orders with Razorpay"           },
  { title: "Shipping",     desc: "Book couriers via SwiftShip"           },
  { title: "Meta Ads",     desc: "Connect pixel for conversion tracking" },
  { title: "All set!",     desc: "Your store is ready to sell"           },
];

const CATEGORIES = [
  "Fashion & Apparel", "Beauty & Skincare", "Electronics & Gadgets",
  "Home Decor & Furniture", "Sports & Fitness", "Food & Beverages",
  "Jewellery & Accessories", "Health & Wellness", "Other",
];

type Toast = { id: number; msg: string; ok: boolean };

function inp(extra = "") {
  return `w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white ${extra}`;
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="block text-xs font-semibold text-gray-600 mb-1.5">{children}</label>;
}

function FieldHint({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-xs text-gray-400 leading-relaxed">{children}</p>;
}

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep]       = useState(0);
  const [saving, setSaving]   = useState(false);
  const [toasts, setToasts]   = useState<Toast[]>([]);
  const [skipped, setSkipped] = useState<Set<number>>(new Set());

  // Per-step form state
  const [store, setStore] = useState({
    name: "", category: "Fashion & Apparel", tagline: "", whatsappPhone: "",
  });
  const [kyc, setKyc] = useState({ gstin: "", pan: "" });
  const [pay, setPay] = useState({ razorpayKeyId: "", razorpayKeySecret: "" });
  const [ship, setShip] = useState({ apiKey: "", storeCode: "" });
  const [meta, setMeta] = useState({ pixelId: "", capiToken: "" });

  const toast = useCallback((msg: string, ok = true) => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, ok }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 4000);
  }, []);

  // Pre-fill from existing store data
  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) { router.push("/login"); return; }
    Promise.all([
      fetch(`${API}/stores/me`,  { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${API}/sellers/me`, { headers: { Authorization: `Bearer ${token}` } }),
    ])
      .then(async ([sr, sellerRes]) => {
        if (sr.status === 401) {
          localStorage.removeItem("bs_token");
          localStorage.removeItem("bs_refresh");
          localStorage.removeItem("bs_seller");
          document.cookie = "bs_token=; path=/; max-age=0";
          router.replace("/login");
          return;
        }
        const [sd, sellerD] = await Promise.all([sr.json(), sellerRes.json()]);
        const s = sd.data;
        if (s) {
          setStore((p) => ({
            ...p,
            name:          s.name          ?? "",
            tagline:       s.tagline        ?? "",
            whatsappPhone: s.whatsappPhone  ?? "",
            category:      s.category       ?? "Fashion & Apparel",
          }));
          setPay((p)  => ({ ...p, razorpayKeyId: s.razorpayKeyId ?? "" }));
          setShip((p) => ({
            ...p,
            storeCode: s.swiftshipStoreCode ?? "",
            apiKey:    s.swiftshipApiKey    ?? "",
          }));
          setMeta((p) => ({ ...p, pixelId: s.metaPixelId ?? "" }));
        }
        const sel = sellerD.data;
        if (sel) {
          setKyc((p) => ({ ...p, gstin: sel.gstin ?? "", pan: sel.pan ?? "" }));
        }

        // Resume from saved onboarding step
        const saved = localStorage.getItem("bs_onboarding_step");
        if (saved) {
          const n = parseInt(saved, 10);
          if (!isNaN(n) && n >= 0 && n <= 5) setStep(n);
        }
      })
      .catch(() => {});
  }, [router]);

  async function saveAndAdvance() {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setSaving(true);
    try {
      if (step === 0) {
        if (!store.name.trim()) { toast("Store name is required", false); return; }
        const res = await fetch(`${API}/stores/me`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            name:          store.name.trim(),
            category:      store.category,
            tagline:       store.tagline.trim() || undefined,
            whatsappPhone: store.whatsappPhone.trim() || undefined,
          }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
        toast("Store info saved");
      } else if (step === 1) {
        // KYC — GSTIN regex: 15-char GST number; PAN regex: 10-char
        const gst = kyc.gstin.trim().toUpperCase();
        const pan = kyc.pan.trim().toUpperCase();
        if (!gst && !pan) { toast("Enter GSTIN or PAN to continue", false); return; }
        if (gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}Z[A-Z\d]{1}$/.test(gst)) {
          toast("Invalid GSTIN format", false); return;
        }
        if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
          toast("Invalid PAN format", false); return;
        }
        const res = await fetch(`${API}/sellers/me`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ...(gst && { gstin: gst }), ...(pan && { pan }) }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
        toast("KYC info saved");
      } else if (step === 2) {
        if (!pay.razorpayKeyId.trim() || !pay.razorpayKeySecret.trim()) {
          toast("Both Razorpay fields are required", false); return;
        }
        const res = await fetch(`${API}/stores/me`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ razorpayKeyId: pay.razorpayKeyId.trim(), razorpayKeySecret: pay.razorpayKeySecret.trim() }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
        toast("Razorpay connected");
      } else if (step === 3) {
        if (!ship.apiKey.trim() || !ship.storeCode.trim()) {
          toast("Both SwiftShip fields are required", false); return;
        }
        const res = await fetch(`${API}/stores/me/swiftship`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ apiKey: ship.apiKey.trim(), storeCode: ship.storeCode.trim() }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
        toast("SwiftShip connected");
      } else if (step === 4) {
        if (!meta.pixelId.trim() || !meta.capiToken.trim()) {
          toast("Both Meta fields are required", false); return;
        }
        const res = await fetch(`${API}/stores/meta-capi`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ pixelId: meta.pixelId.trim(), accessToken: meta.capiToken.trim() }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed to save");
        toast("Meta pixel connected");
      }
      const next = step + 1;
      setStep(next);
      localStorage.setItem("bs_onboarding_step", String(next));
      if (next >= 5) localStorage.setItem("bs_onboarding_done", "1");
    } catch (e) {
      toast((e as Error).message, false);
    } finally {
      setSaving(false);
    }
  }

  function skipStep() {
    setSkipped((p) => new Set(p).add(step));
    const next = step + 1;
    setStep(next);
    localStorage.setItem("bs_onboarding_step", String(next));
  }

  const isOptional = step === 1 || step === 2 || step === 3 || step === 4;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Toasts */}
      <div className="fixed top-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto px-4 py-2.5 rounded-full text-sm font-medium shadow-lg ${t.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="max-w-xl mx-auto px-6 py-10">

        {/* Page header */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-500 mb-4">
            <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="h-6 w-6">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Set up your store</h1>
          <p className="text-sm text-gray-500 mt-1">Complete these steps to start selling on BrandStack</p>
        </div>

        {/* Stepper */}
        {step < STEPS.length && (
          <div className="flex items-center mb-8">
            {STEPS.map((s, i) => (
              <div key={i} className="flex items-center flex-1 last:flex-none">
                <div className="flex flex-col items-center">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${
                    i < step
                      ? "bg-brand-500 border-brand-500 text-white"
                      : i === step
                      ? "bg-white border-brand-500 text-brand-600"
                      : "bg-white border-gray-200 text-gray-400"
                  }`}>
                    {i < step ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="h-3.5 w-3.5">
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                    ) : (
                      i + 1
                    )}
                  </div>
                  <span className={`mt-1 text-[10px] font-medium hidden sm:block whitespace-nowrap ${i === step ? "text-brand-600" : i < step ? "text-gray-500" : "text-gray-300"}`}>
                    {s.title}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-2 mb-4 rounded-full ${i < step ? "bg-brand-500" : "bg-gray-200"}`} />
                )}
              </div>
            ))}
          </div>
        )}

        {/* Step card */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">

          {/* Step 0 — Store info */}
          {step === 0 && (
            <StepShell
              title="Tell us about your store"
              desc="This is how customers and BrandStack will identify your brand."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5 text-brand-500">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                  <polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              }
            >
              <div className="space-y-4">
                <div>
                  <Label>Store name *</Label>
                  <input
                    className={inp()}
                    placeholder="e.g. Priya's Closet"
                    value={store.name}
                    onChange={(e) => setStore((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Category</Label>
                  <select
                    className={inp()}
                    value={store.category}
                    onChange={(e) => setStore((p) => ({ ...p, category: e.target.value }))}
                  >
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <Label>Tagline <span className="font-normal text-gray-400">(optional)</span></Label>
                  <input
                    className={inp()}
                    placeholder="One line that captures your brand"
                    value={store.tagline}
                    onChange={(e) => setStore((p) => ({ ...p, tagline: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>WhatsApp number <span className="font-normal text-gray-400">(optional)</span></Label>
                  <input
                    className={inp()}
                    placeholder="10-digit mobile number"
                    maxLength={10}
                    value={store.whatsappPhone}
                    onChange={(e) => setStore((p) => ({ ...p, whatsappPhone: e.target.value.replace(/\D/g, "") }))}
                  />
                  <FieldHint>Used to send order notifications to you via WhatsApp.</FieldHint>
                </div>
              </div>
            </StepShell>
          )}

          {/* Step 1 — KYC */}
          {step === 1 && (
            <StepShell
              title="KYC — Tax details"
              desc="Required for GST compliance and platform fee invoicing. Only GSTIN and PAN are needed."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5 text-brand-500">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                  <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
                  <polyline points="10 9 9 9 8 9"/>
                </svg>
              }
            >
              <div className="space-y-4">
                <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800">
                  Your GSTIN and PAN are stored securely. They appear on platform fee invoices and are required only once you go live.
                </div>
                <div>
                  <Label>GSTIN <span className="font-normal text-gray-400">(optional)</span></Label>
                  <input
                    className={inp("font-mono uppercase")}
                    placeholder="22AAAAA0000A1Z5"
                    maxLength={15}
                    value={kyc.gstin}
                    onChange={(e) => setKyc((p) => ({ ...p, gstin: e.target.value.toUpperCase().replace(/\s/g, "") }))}
                  />
                  <FieldHint>15-character GST Identification Number from your GSTIN certificate.</FieldHint>
                </div>
                <div>
                  <Label>PAN <span className="font-normal text-gray-400">(optional)</span></Label>
                  <input
                    className={inp("font-mono uppercase")}
                    placeholder="AAAAA0000A"
                    maxLength={10}
                    value={kyc.pan}
                    onChange={(e) => setKyc((p) => ({ ...p, pan: e.target.value.toUpperCase().replace(/\s/g, "") }))}
                  />
                  <FieldHint>10-character Permanent Account Number (individual or business PAN).</FieldHint>
                </div>
              </div>
            </StepShell>
          )}

          {/* Step 2 — Razorpay (old step 1) */}
          {step === 2 && (
            <StepShell
              title="Connect Razorpay"
              desc="Required to accept prepaid payments and verify COD orders."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5 text-brand-500">
                  <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
                </svg>
              }
              badge={
                <a href="https://dashboard.razorpay.com/app/keys" target="_blank" rel="noreferrer"
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
                  Get API keys ↗
                </a>
              }
            >
              <div className="space-y-4">
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
                  <strong>Note:</strong> Use <span className="font-mono">rzp_live_</span> keys for production or <span className="font-mono">rzp_test_</span> for testing. Keys are stored encrypted.
                </div>
                <div>
                  <Label>Key ID *</Label>
                  <input
                    className={inp("font-mono")}
                    placeholder="rzp_live_xxxxxxxxxxxx"
                    value={pay.razorpayKeyId}
                    onChange={(e) => setPay((p) => ({ ...p, razorpayKeyId: e.target.value.trim() }))}
                  />
                </div>
                <div>
                  <Label>Key Secret *</Label>
                  <input
                    type="password"
                    className={inp("font-mono")}
                    placeholder="••••••••••••••••••••"
                    value={pay.razorpayKeySecret}
                    onChange={(e) => setPay((p) => ({ ...p, razorpayKeySecret: e.target.value.trim() }))}
                  />
                </div>
              </div>
            </StepShell>
          )}

          {/* Step 3 — SwiftShip */}
          {step === 3 && (
            <StepShell
              title="Connect SwiftShip"
              desc="Automatically book couriers (Delhivery, Xpressbees, Shadowfax) and generate AWBs."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5 text-brand-500">
                  <rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
                  <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                </svg>
              }
              badge={
                <a href="https://app.swiftship.in" target="_blank" rel="noreferrer"
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
                  SwiftShip dashboard ↗
                </a>
              }
            >
              <div className="space-y-4">
                <div>
                  <Label>API Key *</Label>
                  <input
                    className={inp("font-mono")}
                    placeholder="ss_xxxxxxxxxxxxxxxx"
                    value={ship.apiKey}
                    onChange={(e) => setShip((p) => ({ ...p, apiKey: e.target.value.trim() }))}
                  />
                </div>
                <div>
                  <Label>Store Code *</Label>
                  <input
                    className={inp("font-mono")}
                    placeholder="YOUR_STORE"
                    value={ship.storeCode}
                    onChange={(e) => setShip((p) => ({ ...p, storeCode: e.target.value.trim() }))}
                  />
                  <FieldHint>Your store identifier on SwiftShip, used when creating shipments.</FieldHint>
                </div>
              </div>
            </StepShell>
          )}

          {/* Step 4 — Meta */}
          {step === 4 && (
            <StepShell
              title="Connect Meta pixel"
              desc="Track conversions and power your ad campaigns with accurate purchase data."
              icon={
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5 text-brand-500">
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
                </svg>
              }
              badge={
                <a href="https://business.facebook.com/events_manager" target="_blank" rel="noreferrer"
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
                  Events Manager ↗
                </a>
              }
            >
              <div className="space-y-4">
                <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800">
                  Find your Pixel ID in <strong>Meta Events Manager → Data Sources</strong>. Generate a CAPI token under <strong>Settings → Conversions API</strong>.
                </div>
                <div>
                  <Label>Meta Pixel ID *</Label>
                  <input
                    className={inp("font-mono")}
                    placeholder="123456789012345"
                    value={meta.pixelId}
                    onChange={(e) => setMeta((p) => ({ ...p, pixelId: e.target.value.trim() }))}
                  />
                </div>
                <div>
                  <Label>CAPI Access Token *</Label>
                  <textarea
                    rows={3}
                    className={inp("resize-none font-mono text-xs")}
                    placeholder="EAAxxxxxxxx…"
                    value={meta.capiToken}
                    onChange={(e) => setMeta((p) => ({ ...p, capiToken: e.target.value.trim() }))}
                  />
                  <FieldHint>System User access token with <code className="bg-gray-100 px-1 rounded">ads_management</code> + <code className="bg-gray-100 px-1 rounded">pixel</code> permissions.</FieldHint>
                </div>
              </div>
            </StepShell>
          )}

          {/* Step 5 — Done */}
          {step === 5 && (
            <div className="p-8 text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 mb-5">
                <svg viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" className="h-8 w-8">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-1">Your store is live!</h2>
              <p className="text-sm text-gray-500 mb-6">Here's what you've set up. You can always update these in Settings or Connections.</p>

              {/* Setup checklist */}
              <div className="text-left space-y-2 mb-8">
                {STEPS.slice(0, 5).map((s, i) => {
                  const done = !skipped.has(i);
                  return (
                    <div key={i} className={`flex items-center gap-3 rounded-xl px-4 py-3 ${done ? "bg-green-50 border border-green-200" : "bg-gray-50 border border-gray-200"}`}>
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${done ? "bg-green-500" : "bg-gray-300"}`}>
                        {done ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="h-3 w-3">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                        ) : (
                          <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" className="h-3 w-3">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        )}
                      </div>
                      <span className={`text-sm font-medium ${done ? "text-green-800" : "text-gray-500"}`}>
                        {s.title}
                        {!done && <span className="ml-1 text-xs font-normal text-gray-400">(skipped)</span>}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Next steps */}
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">What's next</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
                {[
                  { href: "/dashboard/products/new", label: "Add products", icon: "📦" },
                  { href: "/dashboard/orders",       label: "Create order",  icon: "🛍️" },
                  { href: "/dashboard/ads",           label: "Launch ad",    icon: "🚀" },
                ].map(({ href, label, icon }) => (
                  <Link
                    key={href}
                    href={href}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-brand-50 hover:border-brand-200 p-4 transition-colors"
                  >
                    <span className="text-2xl">{icon}</span>
                    <span className="text-xs font-semibold text-gray-700">{label}</span>
                  </Link>
                ))}
              </div>

              <Link
                href="/dashboard"
                onClick={() => localStorage.setItem("bs_onboarding_done", "1")}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white font-semibold text-sm transition-colors"
              >
                Go to dashboard
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4 w-4">
                  <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
                </svg>
              </Link>
            </div>
          )}

          {/* Nav buttons */}
          {step < 5 && (
            <div className="flex items-center justify-between gap-3 px-8 pb-8 pt-2">
              <button
                onClick={() => setStep((p) => Math.max(0, p - 1))}
                disabled={step === 0}
                className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-900 disabled:opacity-30 transition-colors"
              >
                ← Back
              </button>
              <div className="flex items-center gap-3">
                {isOptional && (
                  <button
                    onClick={skipStep}
                    className="px-4 py-2 text-sm font-medium text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    Skip for now
                  </button>
                )}
                <button
                  onClick={saveAndAdvance}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-60 transition-colors"
                >
                  {saving && (
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                    </svg>
                  )}
                  {step === 4 ? "Connect & Finish" : "Save & Continue"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Progress label */}
        {step < 5 && (
          <p className="mt-4 text-center text-xs text-gray-400">
            Step {step + 1} of {STEPS.length - 1} · {STEPS[step]?.desc}
          </p>
        )}
      </div>
    </div>
  );
}

function StepShell({
  title, desc, icon, badge, children,
}: {
  title: string; desc: string;
  icon: React.ReactNode; badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="p-8">
      <div className="flex items-start justify-between gap-3 mb-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center shrink-0">
            {icon}
          </div>
          <div>
            <h2 className="text-base font-bold text-gray-900 leading-tight">{title}</h2>
            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{desc}</p>
          </div>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {children}
    </div>
  );
}
