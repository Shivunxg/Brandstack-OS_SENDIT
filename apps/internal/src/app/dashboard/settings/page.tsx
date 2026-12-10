"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Seller = {
  name: string; email: string | null; phone: string;
  gstin: string | null; pan: string | null;
  bankAccountNumber: string | null; bankIfsc: string | null;
  kycStatus: string; plan: string;
};
type Store = {
  id: string; slug: string; name: string; description: string | null;
  logoUrl: string | null; themeId: string;
  metaTitle: string | null; metaDescription: string | null;
  ga4MeasurementId: string | null;
  pickupName: string | null; pickupPhone: string | null;
  pickupLine1: string | null; pickupLine2: string | null;
  pickupCity: string | null; pickupState: string | null; pickupPincode: string | null;
  isLive: boolean; currency: string;
  swiftshipApiKey: string | null;
};

const inp = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-400 disabled:bg-gray-50 disabled:text-gray-400 placeholder-gray-300 bg-white";
const inpReadonly = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-500 bg-gray-50 font-mono select-all";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-600 mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

function SaveBar({ saving, onSave, label = "Save changes" }: { saving: boolean; onSave?: () => void; label?: string }) {
  return (
    <div className="flex items-center gap-3 pt-5 border-t border-gray-100">
      <button
        type={onSave ? "button" : "submit"}
        onClick={onSave}
        disabled={saving}
        className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
      >
        {saving ? "Saving…" : label}
      </button>
    </div>
  );
}

type Section = "store" | "brand" | "shipping" | "payments" | "seo" | "kyc" | "billing";

const SECTIONS: { id: Section; label: string; icon: React.ReactNode }[] = [
  {
    id: "store", label: "Store Info",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  },
  {
    id: "brand", label: "Brand & Appearance",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><circle cx="12" cy="12" r="10"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/><line x1="2" y1="12" x2="22" y2="12"/></svg>,
  },
  {
    id: "shipping", label: "Shipping",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>,
  },
  {
    id: "payments", label: "Payments",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>,
  },
  {
    id: "seo", label: "SEO & Tracking",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  },
  {
    id: "kyc", label: "Profile & KYC",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  },
  {
    id: "billing", label: "Billing",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>,
  },
];

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sectionParam = searchParams.get("s") as Section | null;
  const [section, setSection] = useState<Section>(sectionParam ?? "store");

  const [seller, setSeller] = useState<Seller | null>(null);
  const [store, setStore]   = useState<Store | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast]   = useState<{ ok: boolean; text: string } | null>(null);

  // Store Info fields
  const [storeName, setStoreName]     = useState("");
  const [description, setDescription] = useState("");
  const [isLive, setIsLive]           = useState(false);
  // Brand fields
  const [themeId, setThemeId]         = useState("minimal");
  // Shipping fields
  const [pkName, setPkName]     = useState("");
  const [pkPhone, setPkPhone]   = useState("");
  const [pkLine1, setPkLine1]   = useState("");
  const [pkLine2, setPkLine2]   = useState("");
  const [pkCity, setPkCity]     = useState("");
  const [pkState, setPkState]   = useState("");
  const [pkPin, setPkPin]       = useState("");
  // SEO fields
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDesc, setMetaDesc]   = useState("");
  const [ga4Id, setGa4Id]         = useState("");
  // KYC fields
  const [sellerName, setSellerName]   = useState("");
  const [sellerEmail, setSellerEmail] = useState("");
  const [gstin, setGstin]             = useState("");
  const [pan, setPan]                 = useState("");
  const [bankAcct, setBankAcct]       = useState("");
  const [bankIfsc, setBankIfsc]       = useState("");
  // Copy slug state
  const [copied, setCopied]           = useState(false);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) { router.push("/login"); return; }
    const auth: RequestInit = { headers: { Authorization: `Bearer ${token}` } };
    Promise.all([
      fetch(`${API}/auth/me`, auth).then((r) => r.json()),
      fetch(`${API}/stores/me`, auth).then((r) => r.json()),
    ]).then(([sData, stData]) => {
      const s: Seller = sData.data;
      const st: Store = stData.data;
      setSeller(s); setStore(st);
      setStoreName(st?.name ?? "");
      setDescription(st?.description ?? "");
      setIsLive(st?.isLive ?? false);
      setThemeId(st?.themeId ?? "minimal");
      setPkName(st?.pickupName ?? ""); setPkPhone(st?.pickupPhone ?? "");
      setPkLine1(st?.pickupLine1 ?? ""); setPkLine2(st?.pickupLine2 ?? "");
      setPkCity(st?.pickupCity ?? ""); setPkState(st?.pickupState ?? ""); setPkPin(st?.pickupPincode ?? "");
      setMetaTitle(st?.metaTitle ?? ""); setMetaDesc(st?.metaDescription ?? ""); setGa4Id(st?.ga4MeasurementId ?? "");
      setSellerName(s?.name ?? ""); setSellerEmail(s?.email ?? "");
      setGstin(s?.gstin ?? ""); setPan(s?.pan ?? "");
      setBankAcct(s?.bankAccountNumber ?? ""); setBankIfsc(s?.bankIfsc ?? "");
    });
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function patchStore(body: Record<string, unknown>) {
    const token = localStorage.getItem("bs_token");
    const res = await fetch(`${API}/stores/me`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(j.error ?? "Save failed");
    }
    return res.json();
  }

  async function patchSeller(body: Record<string, unknown>) {
    const token = localStorage.getItem("bs_token");
    const res = await fetch(`${API}/sellers/me`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(j.error ?? "Save failed");
    }
    return res.json();
  }

  async function wrap(fn: () => Promise<void>) {
    setSaving(true);
    try { await fn(); showToast(true, "Saved successfully"); load(); }
    catch (e) { showToast(false, (e as Error).message); }
    finally { setSaving(false); }
  }

  function copySlug() {
    const url = `brandstack.in/s/${store?.slug ?? ""}`;
    navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  }

  const kycColor = seller?.kycStatus === "VERIFIED"
    ? "bg-green-50 text-green-700 border-green-200"
    : seller?.kycStatus === "SUBMITTED"
    ? "bg-blue-50 text-blue-700 border-blue-200"
    : "bg-amber-50 text-amber-700 border-amber-200";

  const planLabel: Record<string, { name: string; fee: string; desc: string }> = {
    GROWTH:    { name: "Growth",    fee: "12% on ad spend",   desc: "Platform + managed Meta ads. Fee deducted upfront from ad budget." },
    SCALE:     { name: "Scale",     fee: "₹24,999/mo + 12%",  desc: "Dedicated Growth Manager. Best above ₹50L/yr GMV." },
    SELF_SERVE:{ name: "Self-Serve",fee: "₹1,999/mo",         desc: "Platform only — you run your own ads." },
  };
  const planInfo = planLabel[seller?.plan ?? "GROWTH"] ?? { name: "Growth", fee: "12% on ad spend", desc: "Platform + managed Meta ads. Fee deducted upfront from ad budget." };

  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
          toast.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"
        }`}>
          {toast.ok
            ? <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6 9 17l-5-5"/></svg>
            : <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          }
          {toast.text}
        </div>
      )}

      <div className="flex-1 p-8 max-w-5xl mx-auto w-full">
        {/* Page header */}
        <div className="mb-7">
          <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage your store configuration</p>
        </div>

        <div className="flex gap-6">
          {/* Left nav */}
          <aside className="w-52 shrink-0">
            <nav className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              {SECTIONS.map((s) => {
                const active = section === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSection(s.id)}
                    className={`w-full flex items-center gap-2.5 px-4 py-3 text-sm font-medium text-left border-l-2 transition-colors ${
                      active
                        ? "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                    }`}
                  >
                    <span className={active ? "text-brand-500" : "text-gray-400"}>{s.icon}</span>
                    {s.label}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Content */}
          <div className="flex-1 min-w-0">

            {/* ── Store Info ── */}
            {section === "store" && (
              <form
                onSubmit={(e) => { e.preventDefault(); wrap(() => patchStore({ name: storeName, description, isLive })); }}
                className="bg-white rounded-xl border border-gray-200 p-6 space-y-5"
              >
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Store Information</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Basic details visible to your buyers</p>
                </div>
                <hr className="border-gray-100" />

                <Field label="Store Name">
                  <input className={inp} value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Zaaran Ethnicwear" />
                </Field>

                <Field label="Store URL slug" hint="Cannot be changed after creation">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex items-center rounded-lg border border-gray-200 bg-gray-50 overflow-hidden">
                      <span className="px-3 py-2 text-xs text-gray-400 border-r border-gray-200 bg-white whitespace-nowrap">brandstack.in/s/</span>
                      <span className={`${inpReadonly} border-0 rounded-none flex-1`}>{store?.slug ?? "—"}</span>
                    </div>
                    <button
                      type="button"
                      onClick={copySlug}
                      className="shrink-0 flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
                    >
                      {copied ? (
                        <svg className="h-3.5 w-3.5 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6 9 17l-5-5"/></svg>
                      ) : (
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                      )}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </Field>

                <Field label="Store Description">
                  <textarea
                    rows={3}
                    className={`${inp} resize-none`}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Premium handcrafted ethnic wear for modern Indian women."
                  />
                </Field>

                <Field label="Contact">
                  <div className="grid grid-cols-2 gap-3">
                    <input className={inpReadonly} value={seller?.email ?? "—"} disabled title="Update in Profile & KYC" />
                    <input className={inpReadonly} value={seller?.phone ?? "—"} disabled title="Phone cannot be changed" />
                  </div>
                  <p className="text-xs text-gray-400 mt-1">Email can be updated in Profile & KYC.</p>
                </Field>

                <div className="flex items-center justify-between p-4 rounded-lg bg-gray-50 border border-gray-100">
                  <div>
                    <p className="text-sm font-medium text-gray-900">Store live</p>
                    <p className="text-xs text-gray-400 mt-0.5">When off, buyers see a "coming soon" page.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLive((v) => !v)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isLive ? "bg-brand-500" : "bg-gray-200"}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isLive ? "translate-x-6" : "translate-x-1"}`} />
                  </button>
                </div>

                <SaveBar saving={saving} />
              </form>
            )}

            {/* ── Brand & Appearance ── */}
            {section === "brand" && (
              <form
                onSubmit={(e) => { e.preventDefault(); wrap(() => patchStore({ themeId })); }}
                className="bg-white rounded-xl border border-gray-200 p-6 space-y-5"
              >
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Brand & Appearance</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Control how your storefront looks</p>
                </div>
                <hr className="border-gray-100" />

                <Field label="Storefront Theme">
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { id: "minimal",  label: "Minimal",  desc: "Clean, text-first" },
                      { id: "bold",     label: "Bold",     desc: "Full-bleed images" },
                      { id: "classic",  label: "Classic",  desc: "Traditional layout" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setThemeId(t.id)}
                        className={`flex flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                          themeId === t.id
                            ? "border-brand-500 bg-brand-50"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div className={`w-full h-14 rounded mb-2 ${
                          t.id === "minimal" ? "bg-gray-100" :
                          t.id === "bold"    ? "bg-gray-800" : "bg-amber-50"
                        }`} />
                        <p className={`text-xs font-semibold ${themeId === t.id ? "text-brand-700" : "text-gray-700"}`}>{t.label}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{t.desc}</p>
                      </button>
                    ))}
                  </div>
                </Field>

                <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
                  <p className="text-xs font-medium text-amber-800">Logo & cover image</p>
                  <p className="text-xs text-amber-700 mt-0.5">Upload logos and cover photos from the <Link href="/dashboard/connections" className="underline">Connections</Link> page or contact your Growth Manager.</p>
                </div>

                <SaveBar saving={saving} label="Save theme" />
              </form>
            )}

            {/* ── Shipping ── */}
            {section === "shipping" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  wrap(() => patchStore({
                    pickupName: pkName || undefined, pickupPhone: pkPhone || undefined,
                    pickupLine1: pkLine1 || undefined, pickupLine2: pkLine2 || undefined,
                    pickupCity: pkCity || undefined, pickupState: pkState || undefined,
                    pickupPincode: pkPin || undefined,
                  }));
                }}
                className="bg-white rounded-xl border border-gray-200 p-6 space-y-5"
              >
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Shipping</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Pickup address used for SwiftShip AWB creation</p>
                </div>
                <hr className="border-gray-100" />

                <div className="grid grid-cols-2 gap-4">
                  <Field label="Contact name">
                    <input className={inp} value={pkName} onChange={(e) => setPkName(e.target.value)} placeholder="Warehouse contact" />
                  </Field>
                  <Field label="Contact phone">
                    <input className={inp} value={pkPhone} onChange={(e) => setPkPhone(e.target.value)} placeholder="10-digit mobile" maxLength={10} />
                  </Field>
                </div>

                <Field label="Address line 1">
                  <input className={inp} value={pkLine1} onChange={(e) => setPkLine1(e.target.value)} placeholder="Building, street name" />
                </Field>
                <Field label="Address line 2 (optional)">
                  <input className={inp} value={pkLine2} onChange={(e) => setPkLine2(e.target.value)} placeholder="Area / landmark" />
                </Field>

                <div className="grid grid-cols-3 gap-4">
                  <Field label="City">
                    <input className={inp} value={pkCity} onChange={(e) => setPkCity(e.target.value)} />
                  </Field>
                  <Field label="State">
                    <input className={inp} value={pkState} onChange={(e) => setPkState(e.target.value)} />
                  </Field>
                  <Field label="Pincode">
                    <input className={inp} value={pkPin} onChange={(e) => setPkPin(e.target.value)} maxLength={6} pattern="\d{6}" />
                  </Field>
                </div>

                {/* SwiftShip status */}
                <div className="flex items-center justify-between rounded-lg bg-gray-50 border border-gray-100 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${store?.swiftshipApiKey ? "bg-green-500" : "bg-gray-300"}`} />
                    <span className="text-sm text-gray-700">SwiftShip API</span>
                  </div>
                  <span className="text-xs text-gray-400">
                    {store?.swiftshipApiKey ? "Connected" : "Not configured — set in Connections"}
                  </span>
                </div>

                <SaveBar saving={saving} label="Save pickup address" />
              </form>
            )}

            {/* ── Payments ── */}
            {section === "payments" && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">Payments</h2>
                    <p className="text-sm text-gray-500 mt-0.5">Payment gateway and bank account for settlements</p>
                  </div>
                  <hr className="border-gray-100" />

                  <div className="flex items-center justify-between p-4 rounded-lg border border-gray-100">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4 text-blue-600">
                          <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
                        </svg>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-900">Razorpay</p>
                        <p className="text-xs text-gray-400">COD + prepaid checkout for your storefront</p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                      Managed by BrandStack
                    </span>
                  </div>

                  <div className="rounded-lg bg-gray-50 border border-gray-100 px-4 py-3 text-sm text-gray-600">
                    Razorpay is configured at the platform level. Settlements are processed to your registered bank account after the weekly COD remittance cycle.
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
                  <h2 className="text-sm font-semibold text-gray-700">Bank Account for Settlement</h2>
                  <p className="text-xs text-gray-400">Update in Profile & KYC — changes require re-verification.</p>

                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Account number">
                      <input className={inpReadonly} value={seller?.bankAccountNumber ? "••••" + (seller.bankAccountNumber ?? "").slice(-4) : "Not set"} disabled />
                    </Field>
                    <Field label="IFSC code">
                      <input className={inpReadonly} value={seller?.bankIfsc ?? "Not set"} disabled />
                    </Field>
                  </div>

                  <button
                    onClick={() => setSection("kyc")}
                    className="text-sm text-brand-600 hover:underline font-medium"
                    type="button"
                  >
                    Update bank details →
                  </button>
                </div>
              </div>
            )}

            {/* ── SEO & Tracking ── */}
            {section === "seo" && (
              <form
                onSubmit={(e) => { e.preventDefault(); wrap(() => patchStore({ metaTitle: metaTitle || undefined, metaDescription: metaDesc || undefined, ga4MeasurementId: ga4Id || undefined })); }}
                className="bg-white rounded-xl border border-gray-200 p-6 space-y-5"
              >
                <div>
                  <h2 className="text-base font-semibold text-gray-900">SEO & Tracking</h2>
                  <p className="text-sm text-gray-500 mt-0.5">Control how your store appears in search results</p>
                </div>
                <hr className="border-gray-100" />

                <Field label="Meta title" hint="Shown as the browser tab + Google headline (~60 chars)">
                  <input className={inp} value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} placeholder={`${storeName || "Your Store"} — Premium Indian Fashion`} maxLength={60} />
                  <p className="text-xs text-gray-400 mt-1 text-right">{metaTitle.length}/60</p>
                </Field>

                <Field label="Meta description" hint="Shown in Google search results (~160 chars)">
                  <textarea
                    rows={3}
                    className={`${inp} resize-none`}
                    value={metaDesc}
                    onChange={(e) => setMetaDesc(e.target.value)}
                    placeholder="Premium handcrafted ethnic wear. Shop kurtas, sarees and more with free shipping."
                    maxLength={160}
                  />
                  <p className="text-xs text-gray-400 mt-1 text-right">{metaDesc.length}/160</p>
                </Field>

                <hr className="border-gray-100" />
                <h3 className="text-sm font-semibold text-gray-700">Tracking</h3>

                <Field label="Google Analytics 4 Measurement ID">
                  <input className={inp} value={ga4Id} onChange={(e) => setGa4Id(e.target.value)} placeholder="G-XXXXXXXXXX" />
                </Field>

                <div className="rounded-lg bg-gray-50 border border-gray-100 px-4 py-3 text-xs text-gray-500">
                  Meta Pixel ID and CAPI access token are configured in{" "}
                  <Link href="/dashboard/connections" className="text-brand-600 hover:underline font-medium">Connections</Link>.
                </div>

                <SaveBar saving={saving} label="Save SEO settings" />
              </form>
            )}

            {/* ── Profile & KYC ── */}
            {section === "kyc" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  wrap(() => patchSeller({
                    name: sellerName || undefined,
                    email: sellerEmail || undefined,
                    gstin: gstin || undefined,
                    pan: pan || undefined,
                    bankAccountNumber: bankAcct || undefined,
                    bankIfsc: bankIfsc || undefined,
                  }));
                }}
                className="space-y-4"
              >
                <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">Profile</h2>
                      <p className="text-sm text-gray-500 mt-0.5">Your personal and business information</p>
                    </div>
                    <span className={`text-xs font-semibold rounded-full border px-2.5 py-0.5 ${kycColor}`}>
                      KYC {seller?.kycStatus ?? "PENDING"}
                    </span>
                  </div>
                  <hr className="border-gray-100" />

                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Full name">
                      <input className={inp} value={sellerName} onChange={(e) => setSellerName(e.target.value)} />
                    </Field>
                    <Field label="Email">
                      <input className={inp} type="email" value={sellerEmail} onChange={(e) => setSellerEmail(e.target.value)} placeholder="hello@yourbrand.in" />
                    </Field>
                  </div>

                  <Field label="Phone" hint="Phone cannot be changed — contact support">
                    <input className={inpReadonly} value={seller?.phone ?? ""} disabled />
                  </Field>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">KYC Details</h2>
                    <p className="text-sm text-gray-500 mt-0.5">Required for COD remittance, GST invoices, and account verification</p>
                  </div>
                  <hr className="border-gray-100" />

                  <div className="grid grid-cols-2 gap-4">
                    <Field label="GSTIN" hint="15-character GST identification number">
                      <input className={inp} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="22AAAAA0000A1Z5" maxLength={15} />
                    </Field>
                    <Field label="PAN" hint="10-character Permanent Account Number">
                      <input className={inp} value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" maxLength={10} />
                    </Field>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Bank account number">
                      <input className={inp} value={bankAcct} onChange={(e) => setBankAcct(e.target.value)} type="password" autoComplete="off" />
                    </Field>
                    <Field label="IFSC code">
                      <input className={inp} value={bankIfsc} onChange={(e) => setBankIfsc(e.target.value.toUpperCase())} placeholder="SBIN0001234" maxLength={11} />
                    </Field>
                  </div>

                  {seller?.kycStatus === "PENDING" && (gstin || pan) && (
                    <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-700">
                      Saving GSTIN + PAN will submit your KYC for review. Our team verifies within 1 business day.
                    </div>
                  )}
                </div>

                <SaveBar saving={saving} label="Save profile" />
              </form>
            )}

            {/* ── Billing ── */}
            {section === "billing" && (
              <div className="space-y-4">
                <div className="bg-white rounded-xl border border-gray-200 p-6">
                  <div className="flex items-start justify-between mb-5">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">Current Plan</h2>
                      <p className="text-sm text-gray-500 mt-0.5">Your active pricing plan</p>
                    </div>
                    <span className="rounded-full bg-brand-500 text-white text-xs font-bold px-3 py-1">
                      {planInfo.name}
                    </span>
                  </div>

                  <div className="rounded-lg bg-brand-50 border border-brand-200 p-4 mb-5">
                    <p className="text-xl font-bold text-brand-700">{planInfo.fee}</p>
                    <p className="text-sm text-brand-600 mt-0.5">{planInfo.desc}</p>
                  </div>

                  <ul className="space-y-2.5">
                    {[
                      "Fees collected before campaign activation — no surprise charges",
                      "12% platform fee + 18% GST on ad spend budget",
                      "Platform fee covers media buying, optimisation, and Growth Manager time",
                      "RTOs on COD orders do not incur additional fees",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-sm text-gray-600">
                        <svg className="h-4 w-4 shrink-0 text-brand-500 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="M20 6 9 17l-5-5"/>
                        </svg>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 p-6">
                  <h2 className="text-sm font-semibold text-gray-700 mb-4">Invoices & Payment History</h2>
                  <p className="text-sm text-gray-500 mb-4">View all ad spend invoices and pay pending fees.</p>
                  <Link
                    href="/dashboard/billing"
                    className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
                    </svg>
                    View Billing
                  </Link>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 p-6">
                  <h2 className="text-sm font-semibold text-gray-700 mb-2">Change Plan</h2>
                  <p className="text-sm text-gray-500">
                    To upgrade to Scale (₹24,999/mo + 12%) or switch to Self-Serve (₹1,999/mo), contact your Growth Manager or email{" "}
                    <a href="mailto:tech@sendit.co.in" className="text-brand-600 hover:underline font-medium">tech@sendit.co.in</a>.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsInner />
    </Suspense>
  );
}
