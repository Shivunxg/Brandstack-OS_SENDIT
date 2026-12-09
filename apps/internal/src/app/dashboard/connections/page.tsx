"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type StoreStatus = {
  metaPixelId: string | null;
  capiAccessToken: string | null;
  capiConnected: boolean;
  whatsappConnected: boolean;
  swiftshipConnected: boolean;
  swiftshipStoreCode: string | null;
  whatsappConfig?: {
    phoneNumberId: string | null;
    isActive: boolean;
    templates: Record<string, string>;
  } | null;
};

export default function ConnectionsPage() {
  const [store, setStore] = useState<StoreStatus | null>(null);
  const [loading, setLoading] = useState(true);

  // CAPI form state
  const [pixelId, setPixelId] = useState("");
  const [capiToken, setCapiToken] = useState("");
  const [capiSaving, setCapiSaving] = useState(false);
  const [capiTesting, setCapiTesting] = useState(false);
  const [capiMsg, setCapiMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // WhatsApp form state
  const [waPhone, setWaPhone] = useState("");
  const [waToken, setWaToken] = useState("");
  const [waWabaId, setWaWabaId] = useState("");
  const [waSaving, setWaSaving] = useState(false);
  const [waMsg, setWaMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // SwiftShip form state
  const [ssApiKey, setSsApiKey] = useState("");
  const [ssStoreCode, setSsStoreCode] = useState("");
  const [ssWebhookSecret, setSsWebhookSecret] = useState("");
  const [ssSaving, setSsSaving] = useState(false);
  const [ssMsg, setSsMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/stores/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => {
        setStore(data);
        if (data?.metaPixelId) setPixelId(data.metaPixelId);
        if (data?.whatsappConfig?.phoneNumberId) setWaPhone(data.whatsappConfig.phoneNumberId);
        if (data?.swiftshipStoreCode) setSsStoreCode(data.swiftshipStoreCode);
      })
      .finally(() => setLoading(false));
  }, []);

  async function saveCapi(e: React.FormEvent) {
    e.preventDefault();
    setCapiSaving(true);
    setCapiMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/capi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ pixelId, capiAccessToken: capiToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      setCapiMsg({ ok: true, text: "CAPI connected. Pixel ID saved." });
      setStore((s) => s ? { ...s, capiConnected: true, metaPixelId: pixelId } : s);
      setCapiToken("");
    } catch (err) {
      setCapiMsg({ ok: false, text: (err as Error).message });
    } finally {
      setCapiSaving(false);
    }
  }

  async function testCapi() {
    setCapiTesting(true);
    setCapiMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/capi/test`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.data?.error ?? data.message ?? "Test failed");
      setCapiMsg({ ok: true, text: `Test event fired — ${data.data?.firedEvents ?? 1} event(s) received by Meta.` });
    } catch (err) {
      setCapiMsg({ ok: false, text: (err as Error).message });
    } finally {
      setCapiTesting(false);
    }
  }

  async function saveWhatsApp(e: React.FormEvent) {
    e.preventDefault();
    setWaSaving(true);
    setWaMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phoneNumberId: waPhone, accessToken: waToken, wabaId: waWabaId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      setWaMsg({ ok: true, text: "WhatsApp connected. Triggers are now active." });
      setStore((s) => s ? { ...s, whatsappConnected: true } : s);
      setWaToken("");
    } catch (err) {
      setWaMsg({ ok: false, text: (err as Error).message });
    } finally {
      setWaSaving(false);
    }
  }

  async function saveSwiftShip(e: React.FormEvent) {
    e.preventDefault();
    setSsSaving(true);
    setSsMsg(null);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/stores/me/swiftship`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ apiKey: ssApiKey, storeCode: ssStoreCode, webhookSecret: ssWebhookSecret || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Failed to save");
      setSsMsg({ ok: true, text: "SwiftShip connected. Delivery webhooks are now active." });
      setStore((s) => s ? { ...s, swiftshipConnected: true, swiftshipStoreCode: ssStoreCode } : s);
      setSsApiKey("");
      setSsWebhookSecret("");
    } catch (err) {
      setSsMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSsSaving(false);
    }
  }

  if (loading) return <div className="p-8 text-sm text-gray-400">Loading…</div>;

  return (
    <div className="p-8 max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Connections</h1>
        <p className="text-sm text-gray-400 mt-0.5">Link Meta CAPI and WhatsApp to close the loop from ad click to order</p>
      </div>

      {/* Meta CAPI Card */}
      <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Meta Conversions API (CAPI)</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Server-side Purchase events sent on every order — feeds real delivered-order data back to your Meta campaigns.
            </p>
          </div>
          <StatusBadge connected={store?.capiConnected ?? false} />
        </div>

        <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
          <strong>How to get your CAPI token:</strong> Meta Events Manager → your Pixel → Settings → Conversions API → Generate access token. Keep it private.
        </div>

        <form onSubmit={saveCapi} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Meta Pixel ID</label>
              <input
                required
                value={pixelId}
                onChange={(e) => setPixelId(e.target.value)}
                placeholder="1234567890123456"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">CAPI Access Token</label>
              <input
                required
                type="password"
                value={capiToken}
                onChange={(e) => setCapiToken(e.target.value)}
                placeholder={store?.capiConnected ? "••••••••  (leave blank to keep existing)" : "EAAxxxxx…"}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>

          {capiMsg && (
            <p className={`text-xs font-medium ${capiMsg.ok ? "text-green-600" : "text-red-500"}`}>
              {capiMsg.text}
            </p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={capiSaving}
              className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60 transition-colors"
            >
              {capiSaving ? "Saving…" : "Save CAPI"}
            </button>
            {store?.capiConnected && (
              <button
                type="button"
                onClick={testCapi}
                disabled={capiTesting}
                className="rounded-lg border border-gray-200 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60 transition-colors"
              >
                {capiTesting ? "Sending…" : "Send test event"}
              </button>
            )}
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-gray-50">
          <p className="text-xs font-medium text-gray-500 mb-2">What gets fired automatically</p>
          <ul className="space-y-1 text-xs text-gray-500">
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
              <strong>Purchase</strong> — on every order placed (all payment modes)
            </li>
            <li className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
              <strong>Purchase</strong> (confirmed) — again when shipment is marked Delivered
            </li>
          </ul>
        </div>
      </section>

      {/* WhatsApp Card */}
      <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">WhatsApp Automation (Gupshup)</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Auto-send order confirm, shipping updates, and NDR rescue messages to customers.
            </p>
          </div>
          <StatusBadge connected={store?.whatsappConnected ?? false} />
        </div>

        <div className="mb-4 rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-800">
          <strong>Setup:</strong> Create a Gupshup app → register the 4 templates below → copy your Phone Number ID and API key here.
        </div>

        <form onSubmit={saveWhatsApp} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Gupshup Phone Number ID</label>
              <input
                required
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="+919876543210"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Gupshup API Key</label>
              <input
                required
                type="password"
                value={waToken}
                onChange={(e) => setWaToken(e.target.value)}
                placeholder={store?.whatsappConnected ? "•••••• (leave blank to keep)" : "gupshup_api_key"}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">WABA ID (optional)</label>
            <input
              value={waWabaId}
              onChange={(e) => setWaWabaId(e.target.value)}
              placeholder="your_waba_id"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
          </div>

          {waMsg && (
            <p className={`text-xs font-medium ${waMsg.ok ? "text-green-600" : "text-red-500"}`}>
              {waMsg.text}
            </p>
          )}

          <button
            type="submit"
            disabled={waSaving}
            className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60 transition-colors"
          >
            {waSaving ? "Saving…" : "Save WhatsApp"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-gray-50">
          <p className="text-xs font-medium text-gray-500 mb-2">Required Gupshup templates</p>
          <div className="space-y-2">
            {TEMPLATES.map((t) => (
              <div key={t.id} className="flex items-start gap-3 rounded-lg bg-gray-50 px-3 py-2.5">
                <div className="w-2 h-2 rounded-full bg-amber-400 mt-1 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-gray-700">{t.name}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">{t.trigger}</p>
                  <p className="text-[11px] font-mono text-gray-500 mt-0.5">template id: <span className="text-gray-700">{t.id}</span></p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      {/* SwiftShip Card */}
      <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">SwiftShip</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Connect your SwiftShip account so BrandStack receives delivery events — fires CAPI Purchase, WhatsApp updates, and calculates platform fees automatically.
            </p>
          </div>
          <StatusBadge connected={store?.swiftshipConnected ?? false} />
        </div>

        <div className="mb-4 rounded-lg bg-violet-50 border border-violet-200 px-4 py-3 text-xs text-violet-800">
          <strong>Setup:</strong> In SwiftShip → Integrations → Webhooks, add <span className="font-mono bg-violet-100 px-1 rounded">{`${API}/webhooks/swiftship`}</span> and copy your Store Code and API key here.
        </div>

        <form onSubmit={saveSwiftShip} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">SwiftShip Store Code</label>
              <input
                required
                value={ssStoreCode}
                onChange={(e) => setSsStoreCode(e.target.value)}
                placeholder="SS-BRAND-001"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">SwiftShip API Key</label>
              <input
                required
                type="password"
                value={ssApiKey}
                onChange={(e) => setSsApiKey(e.target.value)}
                placeholder={store?.swiftshipConnected ? "•••••• (leave blank to keep)" : "ss_live_xxxx…"}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Webhook Secret <span className="text-gray-400 font-normal">(optional — for signature verification)</span></label>
            <input
              type="password"
              value={ssWebhookSecret}
              onChange={(e) => setSsWebhookSecret(e.target.value)}
              placeholder={store?.swiftshipConnected ? "•••••• (leave blank to keep)" : "your_webhook_secret"}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
          </div>

          {ssMsg && (
            <p className={`text-xs font-medium ${ssMsg.ok ? "text-green-600" : "text-red-500"}`}>
              {ssMsg.text}
            </p>
          )}

          <button
            type="submit"
            disabled={ssSaving}
            className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60 transition-colors"
          >
            {ssSaving ? "Saving…" : "Save SwiftShip"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-gray-50">
          <p className="text-xs font-medium text-gray-500 mb-2">What gets triggered automatically</p>
          <ul className="space-y-1 text-xs text-gray-500">
            {[
              ["order.created", "New order in SwiftShip → mirrored to BrandStack (source: swiftship)"],
              ["shipment.created", "AWB booked → WhatsApp shipping update sent to customer"],
              ["shipment.delivered", "Delivered → CAPI Purchase event fired, platform fee created"],
              ["shipment.ndr", "Delivery failed → WhatsApp NDR rescue sent"],
              ["shipment.rto", "Return initiated → order marked RTO_INITIATED"],
            ].map(([event, desc]) => (
              <li key={event} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0 mt-1" />
                <span><span className="font-mono text-violet-700">{event}</span> — {desc}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

function StatusBadge({ connected }: { connected: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
        connected
          ? "bg-green-50 text-green-700"
          : "bg-gray-100 text-gray-500"
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-green-500" : "bg-gray-400"}`} />
      {connected ? "Connected" : "Not configured"}
    </span>
  );
}

const TEMPLATES = [
  {
    name: "Order Confirmation",
    id: "order_confirm",
    trigger: "Fires immediately when a COD order is placed or a prepaid order is paid",
  },
  {
    name: "Shipping Update",
    id: "shipping_update",
    trigger: "Fires when a shipment is created with AWB and tracking link",
  },
  {
    name: "NDR Rescue",
    id: "ndr_rescue",
    trigger: "Fires when courier marks delivery as failed — with reschedule link",
  },
  {
    name: "Cart Recovery",
    id: "cart_recovery",
    trigger: "Fires 1h after abandoned cart (requires storefront cart tracking)",
  },
];
