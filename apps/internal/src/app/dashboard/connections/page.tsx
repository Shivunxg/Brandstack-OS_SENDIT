"use client";
import { useEffect, useState, useCallback } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type StoreStatus = {
  metaPixelId: string | null;
  capiAccessToken: string | null;
  capiConnected: boolean;
  whatsappConnected: boolean;
  swiftshipConnected: boolean;
  swiftshipStoreCode: string | null;
  googleAdsConnected: boolean;
  googleAdsCustomerId: string | null;
  whatsappConfig?: {
    phoneNumberId: string | null;
    isActive: boolean;
    templates: Record<string, string>;
  } | null;
};

const inp = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-400 placeholder-gray-300 bg-white";

function StatusBadge({ connected }: { connected: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
      connected ? "bg-green-50 text-green-700 border-green-200" : "bg-gray-50 text-gray-500 border-gray-200"
    }`}>
      <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-green-500" : "bg-gray-300"}`} />
      {connected ? "Connected" : "Not configured"}
    </span>
  );
}

function IntegrationCard({
  icon, title, description, connected, children, detail,
}: {
  icon: React.ReactNode; title: string; description: string;
  connected: boolean; children: React.ReactNode; detail?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="flex items-start justify-between p-6 pb-5">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
            connected ? "bg-green-50" : "bg-gray-100"
          }`}>
            {icon}
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-900">{title}</h2>
            <p className="text-xs text-gray-500 mt-0.5 max-w-lg">{description}</p>
          </div>
        </div>
        <StatusBadge connected={connected} />
      </div>

      <div className="px-6 pb-6 space-y-5">
        {children}
        {detail && <div className="pt-5 border-t border-gray-100">{detail}</div>}
      </div>
    </div>
  );
}

const TEMPLATES = [
  { name: "Order Confirmation", id: "order_confirm",    trigger: "Fires immediately when a COD order is placed or a prepaid order is paid" },
  { name: "Shipping Update",    id: "shipping_update",  trigger: "Fires when a shipment is created with AWB and tracking link" },
  { name: "NDR Rescue",         id: "ndr_rescue",       trigger: "Fires when courier marks delivery as failed — with reschedule link" },
  { name: "Cart Recovery",      id: "cart_recovery",    trigger: "Fires 1h after abandoned cart (requires storefront cart tracking)" },
];

export default function ConnectionsPage() {
  const [store, setStore]   = useState<StoreStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast]   = useState<{ ok: boolean; text: string } | null>(null);

  // CAPI
  const [pixelId, setPixelId]       = useState("");
  const [capiToken, setCapiToken]   = useState("");
  const [capiSaving, setCapiSaving] = useState(false);
  const [capiTesting, setCapiTesting] = useState(false);

  // WhatsApp
  const [waPhone, setWaPhone]     = useState("");
  const [waToken, setWaToken]     = useState("");
  const [waWabaId, setWaWabaId]   = useState("");
  const [waSaving, setWaSaving]   = useState(false);

  // SwiftShip
  const [ssApiKey, setSsApiKey]             = useState("");
  const [ssStoreCode, setSsStoreCode]       = useState("");
  const [ssWebhookSecret, setSsWebhookSecret] = useState("");
  const [ssSaving, setSsSaving]             = useState(false);

  // Google Ads
  const [gadsCustomerId, setGadsCustomerId] = useState("");
  const [gadsSaving, setGadsSaving]         = useState(false);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 4000);
  };

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/stores/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }: { data: StoreStatus }) => {
        setStore(data);
        if (data?.metaPixelId) setPixelId(data.metaPixelId);
        if (data?.whatsappConfig?.phoneNumberId) setWaPhone(data.whatsappConfig.phoneNumberId);
        if (data?.swiftshipStoreCode) setSsStoreCode(data.swiftshipStoreCode);
        if (data?.googleAdsCustomerId) setGadsCustomerId(data.googleAdsCustomerId);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveCapi(e: React.FormEvent) {
    e.preventDefault();
    setCapiSaving(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/capi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ pixelId, capiAccessToken: capiToken }),
      });
      const data = await res.json() as { ok?: boolean; message?: string };
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      showToast(true, "Meta CAPI connected — Purchase events will fire on every order.");
      setStore((s) => s ? { ...s, capiConnected: true, metaPixelId: pixelId } : s);
      setCapiToken("");
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setCapiSaving(false);
    }
  }

  async function testCapi() {
    setCapiTesting(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/capi/test`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json() as { ok?: boolean; data?: { error?: string; firedEvents?: number }; message?: string };
      if (!res.ok || !data.ok) throw new Error(data.data?.error ?? data.message ?? "Test failed");
      showToast(true, `Test event fired — ${data.data?.firedEvents ?? 1} event(s) received by Meta.`);
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setCapiTesting(false);
    }
  }

  async function saveWhatsApp(e: React.FormEvent) {
    e.preventDefault();
    setWaSaving(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phoneNumberId: waPhone, accessToken: waToken, wabaId: waWabaId }),
      });
      const data = await res.json() as { ok?: boolean; message?: string };
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      showToast(true, "WhatsApp connected — order and shipping messages are now active.");
      setStore((s) => s ? { ...s, whatsappConnected: true } : s);
      setWaToken("");
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setWaSaving(false);
    }
  }

  async function saveSwiftShip(e: React.FormEvent) {
    e.preventDefault();
    setSsSaving(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/swiftship`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ apiKey: ssApiKey, storeCode: ssStoreCode, webhookSecret: ssWebhookSecret || undefined }),
      });
      const data = await res.json() as { ok?: boolean; message?: string };
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      showToast(true, "SwiftShip connected — delivery webhooks are now active.");
      setStore((s) => s ? { ...s, swiftshipConnected: true, swiftshipStoreCode: ssStoreCode } : s);
      setSsApiKey("");
      setSsWebhookSecret("");
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setSsSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64 text-sm text-gray-400">
        Loading…
      </div>
    );
  }

  async function saveGoogleAds(e: React.FormEvent) {
    e.preventDefault();
    setGadsSaving(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/google-ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ customerId: gadsCustomerId }),
      });
      const data = await res.json() as { ok?: boolean; message?: string };
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      showToast(true, "Google Ads Customer ID saved — ROAS data will sync on campaign reports.");
      setStore((s) => s ? { ...s, googleAdsConnected: true, googleAdsCustomerId: gadsCustomerId } : s);
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setGadsSaving(false);
    }
  }

  const connected = [store?.capiConnected, store?.whatsappConnected, store?.swiftshipConnected, store?.googleAdsConnected].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-gray-50">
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

      <div className="p-8 max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Connections</h1>
          <p className="text-sm text-gray-500 mt-0.5">Link Meta CAPI, WhatsApp, and SwiftShip to close the loop from ad click to order</p>
        </div>

        {/* Progress strip */}
        <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-gray-700">Integration progress</p>
            <span className="text-sm font-bold text-brand-600">{connected}/4 connected</span>
          </div>
          <div className="flex gap-1.5">
            {[
              { label: "Meta CAPI",    ok: store?.capiConnected ?? false },
              { label: "WhatsApp",     ok: store?.whatsappConnected ?? false },
              { label: "SwiftShip",    ok: store?.swiftshipConnected ?? false },
              { label: "Google Ads",   ok: store?.googleAdsConnected ?? false },
            ].map((step) => (
              <div key={step.label} className="flex-1">
                <div className={`h-1.5 rounded-full mb-1.5 ${step.ok ? "bg-green-500" : "bg-gray-200"}`} />
                <p className={`text-[11px] font-medium ${step.ok ? "text-green-700" : "text-gray-400"}`}>{step.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Meta CAPI ── */}
        <IntegrationCard
          connected={store?.capiConnected ?? false}
          title="Meta Conversions API"
          description="Server-side Purchase events on every order — feeds delivered-order data back to your Meta campaigns for ROAS measurement."
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke={store?.capiConnected ? "#16a34a" : "#9ca3af"} strokeWidth="1.75" className="h-5 w-5">
              <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
            </svg>
          }
          detail={
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-2">Events fired automatically</p>
              <ul className="space-y-1.5">
                {[
                  "Purchase — on every order placed (COD + prepaid)",
                  "Purchase (confirmed) — again when shipment is marked Delivered",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-xs text-gray-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0 mt-1" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          }
        >
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
            <strong>How to get your CAPI token:</strong> Meta Events Manager → your Pixel → Settings → Conversions API → Generate access token. Keep it private.
          </div>

          <form onSubmit={saveCapi} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Meta Pixel ID</label>
                <input
                  required
                  value={pixelId}
                  onChange={(e) => setPixelId(e.target.value)}
                  placeholder="1234567890123456"
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">CAPI Access Token</label>
                <input
                  required={!store?.capiConnected}
                  type="password"
                  value={capiToken}
                  onChange={(e) => setCapiToken(e.target.value)}
                  placeholder={store?.capiConnected ? "••••  leave blank to keep" : "EAAxxxxx…"}
                  className={inp}
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={capiSaving}
                className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
              >
                {capiSaving ? "Saving…" : store?.capiConnected ? "Update CAPI" : "Connect CAPI"}
              </button>
              {store?.capiConnected && (
                <button
                  type="button"
                  onClick={testCapi}
                  disabled={capiTesting}
                  className="rounded-lg border border-gray-200 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-colors"
                >
                  {capiTesting ? "Sending…" : "Send test event"}
                </button>
              )}
            </div>
          </form>
        </IntegrationCard>

        {/* ── WhatsApp ── */}
        <IntegrationCard
          connected={store?.whatsappConnected ?? false}
          title="WhatsApp Automation (Gupshup)"
          description="Auto-send order confirmation, shipping updates, NDR rescue, and cart recovery messages to customers."
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke={store?.whatsappConnected ? "#16a34a" : "#9ca3af"} strokeWidth="1.75" className="h-5 w-5">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
            </svg>
          }
          detail={
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-2">Required Gupshup templates</p>
              <div className="space-y-2">
                {TEMPLATES.map((t) => (
                  <div key={t.id} className="flex items-start gap-3 rounded-lg bg-gray-50 px-3 py-2.5">
                    <span className="w-2 h-2 rounded-full bg-brand-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-gray-700">{t.name}</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">{t.trigger}</p>
                      <p className="text-[11px] font-mono text-gray-500 mt-0.5">
                        template id: <span className="text-gray-700">{t.id}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          }
        >
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800">
            <strong>Setup:</strong> Create a Gupshup app → register the 4 templates below → copy your Phone Number ID and API key here.
          </div>

          <form onSubmit={saveWhatsApp} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Phone Number ID</label>
                <input
                  required
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="+919876543210"
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Gupshup API Key</label>
                <input
                  required={!store?.whatsappConnected}
                  type="password"
                  value={waToken}
                  onChange={(e) => setWaToken(e.target.value)}
                  placeholder={store?.whatsappConnected ? "••••  leave blank to keep" : "gupshup_api_key"}
                  className={inp}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                WABA ID <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <input
                value={waWabaId}
                onChange={(e) => setWaWabaId(e.target.value)}
                placeholder="your_waba_id"
                className={inp}
              />
            </div>

            <button
              type="submit"
              disabled={waSaving}
              className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {waSaving ? "Saving…" : store?.whatsappConnected ? "Update WhatsApp" : "Connect WhatsApp"}
            </button>
          </form>
        </IntegrationCard>

        {/* ── SwiftShip ── */}
        <IntegrationCard
          connected={store?.swiftshipConnected ?? false}
          title="SwiftShip"
          description="Receives delivery webhooks — fires CAPI Purchase events, WhatsApp updates, and creates platform fee invoices on delivery."
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke={store?.swiftshipConnected ? "#16a34a" : "#9ca3af"} strokeWidth="1.75" className="h-5 w-5">
              <rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/>
              <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
            </svg>
          }
          detail={
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-2">Webhook events handled</p>
              <ul className="space-y-1.5">
                {[
                  ["order.created",      "New order → mirrored to BrandStack"],
                  ["shipment.created",   "AWB booked → WhatsApp shipping update sent"],
                  ["shipment.delivered", "Delivered → CAPI Purchase event + fee invoice created"],
                  ["shipment.ndr",       "Delivery failed → WhatsApp NDR rescue sent"],
                  ["shipment.rto",       "Return initiated → order marked RTO_INITIATED"],
                ].map(([event, desc]) => (
                  <li key={event} className="flex items-start gap-2 text-xs text-gray-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0 mt-1" />
                    <span>
                      <span className="font-mono text-violet-700">{event}</span> — {desc}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          }
        >
          <div className="rounded-lg bg-violet-50 border border-violet-200 px-4 py-3 text-xs text-violet-800">
            <strong>Setup:</strong> In SwiftShip → Integrations → Webhooks, add{" "}
            <span className="font-mono bg-violet-100 px-1 rounded">{API}/webhooks/swiftship</span>{" "}
            then copy your Store Code and API key here.
          </div>

          <form onSubmit={saveSwiftShip} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">SwiftShip Store Code</label>
                <input
                  required
                  value={ssStoreCode}
                  onChange={(e) => setSsStoreCode(e.target.value)}
                  placeholder="SS-BRAND-001"
                  className={inp}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">SwiftShip API Key</label>
                <input
                  required={!store?.swiftshipConnected}
                  type="password"
                  value={ssApiKey}
                  onChange={(e) => setSsApiKey(e.target.value)}
                  placeholder={store?.swiftshipConnected ? "••••  leave blank to keep" : "ss_live_xxxx…"}
                  className={inp}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                Webhook Secret <span className="font-normal text-gray-400">(optional — for signature verification)</span>
              </label>
              <input
                type="password"
                value={ssWebhookSecret}
                onChange={(e) => setSsWebhookSecret(e.target.value)}
                placeholder={store?.swiftshipConnected ? "••••  leave blank to keep" : "your_webhook_secret"}
                className={inp}
              />
            </div>

            <button
              type="submit"
              disabled={ssSaving}
              className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {ssSaving ? "Saving…" : store?.swiftshipConnected ? "Update SwiftShip" : "Connect SwiftShip"}
            </button>
          </form>
        </IntegrationCard>

        {/* ── Google Ads ── */}
        <IntegrationCard
          connected={store?.googleAdsConnected ?? false}
          title="Google Ads"
          description="Link your Google Ads Customer ID to surface ROAS and campaign spend on your Growth dashboard."
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke={store?.googleAdsConnected ? "#16a34a" : "#9ca3af"} strokeWidth="1.75" className="h-5 w-5">
              <circle cx="12" cy="12" r="10"/><polyline points="8 12 12 16 16 12"/><line x1="12" y1="8" x2="12" y2="16"/>
            </svg>
          }
        >
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800">
            <strong>Where to find it:</strong> Google Ads → Admin → Account settings → Customer ID (10-digit number, e.g. 123-456-7890). Remove hyphens before pasting.
          </div>

          <form onSubmit={saveGoogleAds} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Google Ads Customer ID</label>
              <input
                required
                value={gadsCustomerId}
                onChange={(e) => setGadsCustomerId(e.target.value)}
                placeholder="1234567890"
                className={inp}
              />
              <p className="text-[11px] text-gray-400 mt-1">Enter digits only — no hyphens</p>
            </div>

            <button
              type="submit"
              disabled={gadsSaving}
              className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
            >
              {gadsSaving ? "Saving…" : store?.googleAdsConnected ? "Update Google Ads" : "Connect Google Ads"}
            </button>
          </form>
        </IntegrationCard>

        {/* Managed by BrandStack note */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-brand-50 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="1.75" className="h-5 w-5">
                <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
              </svg>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Razorpay & Meta Ad Account</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Razorpay checkout and your Meta Ad Account are configured at the platform level by BrandStack. Contact your Growth Manager or email{" "}
                <a href="mailto:tech@sendit.co.in" className="text-brand-600 hover:underline font-medium">tech@sendit.co.in</a>{" "}
                to update these.
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
              Managed
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
