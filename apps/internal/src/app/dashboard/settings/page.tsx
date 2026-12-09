"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type SellerProfile = {
  name: string;
  email: string | null;
  phone: string;
  gstin: string | null;
  pan: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  kycStatus: string;
  plan: string;
};

type StoreSettings = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  isLive: boolean;
  themeId: string;
  metaTitle: string | null;
  metaDescription: string | null;
  ga4MeasurementId: string | null;
  pickupName: string | null;
  pickupPhone: string | null;
  pickupLine1: string | null;
  pickupCity: string | null;
  pickupState: string | null;
  pickupPincode: string | null;
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
      {children}
    </div>
  );
}

const inp = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 disabled:bg-gray-50 disabled:text-gray-400";

export default function SettingsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"store" | "profile" | "pickup" | "seo" | "billing">("store");
  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [store, setStore]   = useState<StoreSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg]       = useState<{ ok: boolean; text: string } | null>(null);

  // Store form
  const [storeName, setStoreName]       = useState("");
  const [description, setDescription]   = useState("");
  const [isLive, setIsLive]             = useState(false);
  const [metaTitle, setMetaTitle]       = useState("");
  const [metaDesc, setMetaDesc]         = useState("");
  const [ga4Id, setGa4Id]               = useState("");

  // Pickup form
  const [pkName, setPkName]     = useState("");
  const [pkPhone, setPkPhone]   = useState("");
  const [pkLine1, setPkLine1]   = useState("");
  const [pkCity, setPkCity]     = useState("");
  const [pkState, setPkState]   = useState("");
  const [pkPin, setPkPin]       = useState("");

  // Profile form
  const [sellerName, setSellerName]     = useState("");
  const [sellerEmail, setSellerEmail]   = useState("");
  const [gstin, setGstin]               = useState("");
  const [pan, setPan]                   = useState("");
  const [bankAcct, setBankAcct]         = useState("");
  const [bankIfsc, setBankIfsc]         = useState("");

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) { router.push("/login"); return; }

    Promise.all([
      fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()),
      fetch(`${API}/stores/me`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()),
    ]).then(([sData, stData]) => {
      const s = sData.data;
      const st = stData.data;
      setSeller(s);
      setStore(st);

      // Prefill store
      setStoreName(st?.name ?? "");
      setDescription(st?.description ?? "");
      setIsLive(st?.isLive ?? false);
      setMetaTitle(st?.metaTitle ?? "");
      setMetaDesc(st?.metaDescription ?? "");
      setGa4Id(st?.ga4MeasurementId ?? "");
      setPkName(st?.pickupName ?? "");
      setPkPhone(st?.pickupPhone ?? "");
      setPkLine1(st?.pickupLine1 ?? "");
      setPkCity(st?.pickupCity ?? "");
      setPkState(st?.pickupState ?? "");
      setPkPin(st?.pickupPincode ?? "");

      // Prefill seller
      setSellerName(s?.name ?? "");
      setSellerEmail(s?.email ?? "");
      setGstin(s?.gstin ?? "");
      setPan(s?.pan ?? "");
      setBankAcct(s?.bankAccountNumber ?? "");
      setBankIfsc(s?.bankIfsc ?? "");
    });
  }, [router]);

  async function saveStore(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name:             storeName || undefined,
          description:      description || undefined,
          isLive,
          metaTitle:        metaTitle || undefined,
          metaDescription:  metaDesc || undefined,
          ga4MeasurementId: ga4Id || undefined,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setMsg({ ok: true, text: "Store settings saved." });
    } catch {
      setMsg({ ok: false, text: "Failed to save." });
    } finally {
      setSaving(false);
    }
  }

  async function savePickup(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          pickupName: pkName || undefined, pickupPhone: pkPhone || undefined,
          pickupLine1: pkLine1 || undefined, pickupCity: pkCity || undefined,
          pickupState: pkState || undefined, pickupPincode: pkPin || undefined,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setMsg({ ok: true, text: "Pickup address saved." });
    } catch {
      setMsg({ ok: false, text: "Failed to save." });
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/sellers/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: sellerName || undefined,
          email: sellerEmail || undefined,
          gstin: gstin || undefined,
          pan: pan || undefined,
          bankAccountNumber: bankAcct || undefined,
          bankIfsc: bankIfsc || undefined,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setMsg({ ok: true, text: "Profile saved." });
    } catch {
      setMsg({ ok: false, text: "Failed to save." });
    } finally {
      setSaving(false);
    }
  }

  const TABS = [
    { id: "store",   label: "Store" },
    { id: "pickup",  label: "Pickup Address" },
    { id: "seo",     label: "SEO & Tracking" },
    { id: "profile", label: "Profile & KYC" },
    { id: "billing", label: "Plan & Billing" },
  ] as const;

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-xl font-bold text-gray-900 mb-6">Settings</h1>

      {/* Tab bar */}
      <div className="flex gap-1 border-b border-gray-100 mb-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); setMsg(null); }}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              tab === t.id
                ? "bg-brand-50 text-brand-700 border-b-2 border-brand-600"
                : "text-gray-500 hover:text-gray-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className={`mb-5 rounded-lg px-4 py-3 text-sm ${msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
          {msg.text}
        </div>
      )}

      {/* ── Store tab ── */}
      {tab === "store" && (
        <form onSubmit={saveStore} className="space-y-5">
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-gray-700">Store Details</h2>

            <Field label="Store name">
              <input className={inp} value={storeName} onChange={(e) => setStoreName(e.target.value)} />
            </Field>

            <Field label="Description">
              <textarea
                rows={3}
                className={inp + " resize-none"}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>

            <Field label="Store URL">
              <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden text-sm">
                <span className="bg-gray-50 px-3 py-2 text-gray-400 border-r border-gray-200">brandstack.in/s/</span>
                <span className="px-3 py-2 text-gray-900 font-mono">{store?.slug ?? "—"}</span>
              </div>
              <p className="text-xs text-gray-400 mt-1">Slug cannot be changed after creation.</p>
            </Field>

            <div className="flex items-center justify-between pt-2">
              <div>
                <p className="text-sm font-medium text-gray-900">Store live</p>
                <p className="text-xs text-gray-400">When off, your storefront returns 404 to buyers.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsLive((v) => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isLive ? "bg-brand-600" : "bg-gray-200"}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isLive ? "translate-x-6" : "translate-x-1"}`} />
              </button>
            </div>
          </div>

          <button
            type="submit" disabled={saving}
            className="rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </form>
      )}

      {/* ── Pickup Address tab ── */}
      {tab === "pickup" && (
        <form onSubmit={savePickup} className="space-y-5">
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-gray-700">Pickup Address</h2>
            <p className="text-xs text-gray-400">Used by SwiftShip when creating shipments from confirmed orders.</p>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Contact name">
                <input className={inp} value={pkName} onChange={(e) => setPkName(e.target.value)} placeholder="Warehouse contact" />
              </Field>
              <Field label="Contact phone">
                <input className={inp} value={pkPhone} onChange={(e) => setPkPhone(e.target.value)} placeholder="10-digit mobile" maxLength={10} />
              </Field>
            </div>

            <Field label="Address line 1">
              <input className={inp} value={pkLine1} onChange={(e) => setPkLine1(e.target.value)} placeholder="Building, street" />
            </Field>

            <div className="grid grid-cols-3 gap-4">
              <Field label="City">
                <input className={inp} value={pkCity} onChange={(e) => setPkCity(e.target.value)} />
              </Field>
              <Field label="State">
                <input className={inp} value={pkState} onChange={(e) => setPkState(e.target.value)} />
              </Field>
              <Field label="Pincode">
                <input className={inp} value={pkPin} onChange={(e) => setPkPin(e.target.value)} maxLength={6} />
              </Field>
            </div>
          </div>

          <button
            type="submit" disabled={saving}
            className="rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save pickup address"}
          </button>
        </form>
      )}

      {/* ── SEO & Tracking tab ── */}
      {tab === "seo" && (
        <form onSubmit={saveStore} className="space-y-5">
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-gray-700">SEO</h2>

            <Field label="Meta title">
              <input className={inp} value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} placeholder="Your store name — Brand tagline" />
            </Field>
            <Field label="Meta description">
              <textarea rows={3} className={inp + " resize-none"} value={metaDesc} onChange={(e) => setMetaDesc(e.target.value)} placeholder="Short description shown in Google results (max 160 chars)" maxLength={160} />
              <p className="text-xs text-gray-400 mt-1">{metaDesc.length}/160</p>
            </Field>
          </div>

          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-gray-700">Tracking</h2>
            <Field label="Google Analytics 4 Measurement ID">
              <input className={inp} value={ga4Id} onChange={(e) => setGa4Id(e.target.value)} placeholder="G-XXXXXXXXXX" />
            </Field>
            <p className="text-xs text-gray-400">Meta Pixel and CAPI access token are configured in <a href="/dashboard/connections" className="text-brand-600 hover:underline">Connections</a>.</p>
          </div>

          <button
            type="submit" disabled={saving}
            className="rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save SEO settings"}
          </button>
        </form>
      )}

      {/* ── Profile & KYC tab ── */}
      {tab === "profile" && (
        <form onSubmit={saveProfile} className="space-y-5">
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700">Profile</h2>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                seller?.kycStatus === "APPROVED" ? "bg-green-50 text-green-700" :
                seller?.kycStatus === "SUBMITTED" ? "bg-blue-50 text-blue-700" :
                "bg-yellow-50 text-yellow-700"
              }`}>KYC {seller?.kycStatus ?? "PENDING"}</span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Full name">
                <input className={inp} value={sellerName} onChange={(e) => setSellerName(e.target.value)} />
              </Field>
              <Field label="Email">
                <input className={inp} type="email" value={sellerEmail} onChange={(e) => setSellerEmail(e.target.value)} />
              </Field>
            </div>

            <Field label="Phone">
              <input className={inp} value={seller?.phone ?? ""} disabled />
            </Field>
          </div>

          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-gray-700">KYC Details</h2>
            <p className="text-xs text-gray-400">Required for COD remittance and GST invoicing.</p>

            <div className="grid grid-cols-2 gap-4">
              <Field label="GSTIN">
                <input className={inp} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="22AAAAA0000A1Z5" maxLength={15} />
              </Field>
              <Field label="PAN">
                <input className={inp} value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" maxLength={10} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Bank account number">
                <input className={inp} value={bankAcct} onChange={(e) => setBankAcct(e.target.value)} />
              </Field>
              <Field label="IFSC code">
                <input className={inp} value={bankIfsc} onChange={(e) => setBankIfsc(e.target.value.toUpperCase())} placeholder="SBIN0001234" maxLength={11} />
              </Field>
            </div>
          </div>

          <button
            type="submit" disabled={saving}
            className="rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
        </form>
      )}

      {/* ── Plan & Billing tab ── */}
      {tab === "billing" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-700 mb-4">Current Plan</h2>
            <div className="flex items-center gap-4">
              <div className={`rounded-full px-3 py-1 text-sm font-semibold ${
                seller?.plan === "GROWTH"    ? "bg-brand-100 text-brand-700" :
                seller?.plan === "SCALE"     ? "bg-violet-100 text-violet-700" :
                "bg-gray-100 text-gray-700"
              }`}>
                {seller?.plan ?? "GROWTH"}
              </div>
              <div>
                {seller?.plan === "GROWTH" && <p className="text-sm text-gray-700">3.5% + 18% GST on delivered GMV, deducted from COD remittance</p>}
                {seller?.plan === "SCALE"  && <p className="text-sm text-gray-700">₹24,999/month + 1% of delivered GMV — best above ₹50L GMV</p>}
                {seller?.plan === "SELF_SERVE" && <p className="text-sm text-gray-700">₹1,999/month flat — up to ₹10L GMV</p>}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-gray-700 mb-2">Pricing Notes</h2>
            <ul className="space-y-2 text-sm text-gray-600">
              <li className="flex gap-2"><span className="text-brand-600">✓</span> Fees are charged only on <strong>delivered</strong> orders — RTOs cost nothing extra</li>
              <li className="flex gap-2"><span className="text-brand-600">✓</span> Fee is deducted from your weekly COD remittance — no manual payment needed</li>
              <li className="flex gap-2"><span className="text-brand-600">✓</span> GST invoice raised on the platform fee each month to your GSTIN</li>
              <li className="flex gap-2"><span className="text-brand-600">✓</span> To upgrade or change your plan, email <a href="mailto:tech@sendit.co.in" className="text-brand-600 hover:underline">tech@sendit.co.in</a></li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
