"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Campaign = {
  id: string; name: string; platform: string; template: string;
  status: string; dailyBudget: number; spend: number;
  impressions: number; clicks: number; purchases: number;
  deliveredRevenue: number; deliveredRoas: number | null; cpa: number | null;
  startDate: string;
};
type FeeBreakdown = {
  monthlyBudget: number; feeRate: number; feeAmount: number;
  gstAmount: number; totalCharged: number;
};
type PaymentInfo = {
  invoiceId: string | null;
  razorpayOrderId: string; razorpayKeyId: string;
  amount: number; feeBreakdown: FeeBreakdown;
};
type StoreStatus = {
  metaAdAccountId: string | null;
  metaConnected: boolean;
  metaPixelId: string | null;
  capiConnected: boolean;
};
type MetaInsight = {
  spend?: string; impressions?: string; clicks?: string;
  actions?: { action_type: string; value: string }[];
  action_values?: { action_type: string; value: string }[];
};
type MetaCampaign = {
  id: string; name: string; status: string;
  insights?: { data?: { spend?: string; impressions?: string; clicks?: string }[] };
};

declare global {
  interface Window {
    Razorpay: new (opts: Record<string, unknown>) => { open(): void };
  }
}

function loadRazorpay(): Promise<void> {
  return new Promise((resolve) => {
    if (document.getElementById("rzp-script")) { resolve(); return; }
    const s = document.createElement("script");
    s.id = "rzp-script";
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    document.head.appendChild(s);
  });
}

const inr = (n: number, dec = 0) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec });

const TEMPLATES = [
  { value: "advantage_plus",  label: "Advantage+",        desc: "Meta auto-optimization — recommended" },
  { value: "catalog_retarget",label: "Catalog Retarget",  desc: "Re-engage product viewers" },
  { value: "lookalike",       label: "Lookalike",         desc: "Reach similar audiences" },
];

const STATUS_STYLES: Record<string, string> = {
  ACTIVE:          "bg-green-50  text-green-700  border-green-200",
  PENDING_PAYMENT: "bg-amber-50  text-amber-700  border-amber-200",
  PAUSED:          "bg-gray-50   text-gray-600   border-gray-200",
  COMPLETED:       "bg-blue-50   text-blue-700   border-blue-200",
  DRAFT:           "bg-gray-50   text-gray-500   border-gray-200",
};
const STATUS_LABELS: Record<string, string> = { PENDING_PAYMENT: "Pending Payment" };

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[status] ?? "bg-gray-100 text-gray-500 border-gray-200"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${status === "ACTIVE" ? "bg-green-500" : status === "PENDING_PAYMENT" ? "bg-amber-400" : "bg-gray-300"}`} />
      {STATUS_LABELS[status] ?? status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

function Tile({ label, value, sub, variant = "default" }: { label: string; value: string; sub: string; variant?: "default" | "success" | "warn" }) {
  const bg = variant === "success" ? "bg-green-50 border-green-200" : variant === "warn" ? "bg-amber-50 border-amber-200" : "bg-white border-gray-200";
  const val = variant === "success" ? "text-green-700" : variant === "warn" ? "text-amber-700" : "text-gray-900";
  return (
    <div className={`rounded-xl border p-5 ${bg}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${val}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </div>
  );
}

export default function AdsPage() {
  const [store, setStore]         = useState<StoreStatus | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [insights, setInsights]   = useState<{ insight: MetaInsight | null; metaCampaigns: MetaCampaign[] } | null>(null);
  const [loading, setLoading]     = useState(true);
  const [creating, setCreating]   = useState(false);
  const [toast, setToast]         = useState<{ ok: boolean; text: string } | null>(null);
  const [payModal, setPayModal]   = useState<{ campaign: Campaign; payment: PaymentInfo } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm]           = useState({ name: "", template: "advantage_plus", dailyBudget: 500 });
  const feePreview = { monthly: form.dailyBudget * 30, fee: form.dailyBudget * 30 * 0.12 };
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  const showToast = useCallback((ok: boolean, text: string) => {
    clearTimeout(toastTimer.current);
    setToast({ ok, text });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    const auth: RequestInit = { headers: { Authorization: `Bearer ${token}` } };

    Promise.all([
      fetch(`${API}/stores/me`, auth).then((r) => r.json()),
      fetch(`${API}/ads/campaigns`, auth).then((r) => r.json()),
    ]).then(([storeRes, campRes]) => {
      const st: StoreStatus = storeRes.data;
      setStore(st);
      setCampaigns(campRes.data ?? []);

      if (st?.metaConnected) {
        fetch(`${API}/ads/meta/insights`, auth)
          .then((r) => r.json())
          .then((d) => { if (d.ok) setInsights({ insight: d.data.insights, metaCampaigns: d.data.campaigns ?? [] }); })
          .catch(() => null);
      }
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name) return;
    setCreating(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/ads/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, platform: "META" }),
      });
      const json = await res.json() as { ok?: boolean; data?: { campaign: Campaign; payment: PaymentInfo }; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create campaign");
      const { campaign, payment } = json.data!;
      setCampaigns((p) => [campaign, ...p]);
      setForm({ name: "", template: "advantage_plus", dailyBudget: 500 });
      setShowCreate(false);
      if (payment) setPayModal({ campaign, payment });
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function toggleCampaign(campaign: Campaign) {
    const action = campaign.status === "ACTIVE" ? "pause" : "resume";
    const token = localStorage.getItem("bs_token");
    const res = await fetch(`${API}/ads/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action }),
    });
    const json = await res.json() as { ok?: boolean; data?: { status: string }; error?: string };
    if (res.ok) {
      setCampaigns((p) => p.map((c) => c.id === campaign.id ? { ...c, status: json.data!.status } : c));
      showToast(true, `Campaign ${action === "pause" ? "paused" : "resumed"}.`);
    } else {
      showToast(false, json.error ?? "Failed");
    }
  }

  async function openRazorpay(campaign: Campaign, payment: PaymentInfo) {
    await loadRazorpay();
    const token = localStorage.getItem("bs_token");
    const rzp = new window.Razorpay({
      key:         payment.razorpayKeyId,
      amount:      payment.amount,
      currency:    "INR",
      order_id:    payment.razorpayOrderId,
      name:        "BrandStack",
      description: `Ad campaign fee — ${campaign.name}`,
      handler: async (response: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
        setPayModal(null);
        // Verify payment server-side
        if (payment.invoiceId) {
          try {
            await fetch(`${API}/billing/invoices/${payment.invoiceId}/verify`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                razorpay_order_id:   response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature:  response.razorpay_signature,
              }),
            });
          } catch { /* webhook handles activation as fallback */ }
        }
        setCampaigns((p) => p.map((c) => c.id === campaign.id ? { ...c, status: "ACTIVE" } : c));
        showToast(true, "Payment confirmed — campaign is now ACTIVE.");
      },
      prefill:  { email: "", contact: "" },
      theme:    { color: "#f59e0b" },
    });
    rzp.open();
    setPayModal(null);
  }

  // Aggregate stats
  const totalSpend    = campaigns.reduce((s, c) => s + Number(c.spend), 0);
  const totalRevenue  = campaigns.reduce((s, c) => s + Number(c.deliveredRevenue), 0);
  const totalPurchases= campaigns.reduce((s, c) => s + Number(c.purchases), 0);
  const dRoas         = totalSpend > 0 ? totalRevenue / totalSpend : null;
  const cpa           = totalPurchases > 0 ? totalSpend / totalPurchases : null;

  // Meta live insights
  const metaSpend     = insights?.insight ? parseFloat(insights.insight.spend ?? "0") : null;
  const metaPurchases = insights?.insight?.actions?.find((a) => a.action_type === "purchase");
  const metaRevenue   = insights?.insight?.action_values?.find((a) => a.action_type === "purchase");
  const metaRoas      = metaSpend && metaSpend > 0 && metaRevenue
    ? parseFloat(metaRevenue.value) / metaSpend : null;

  if (loading) return <div className="flex items-center justify-center min-h-64 text-sm text-gray-400">Loading…</div>;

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

      <div className="p-8 max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Meta Ads</h1>
            <p className="text-sm text-gray-500 mt-0.5">Campaign performance powered by D-ROAS — delivered revenue after RTO deductions</p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/ads/creative"
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
              </svg>
              AI Creative Studio
            </Link>
            {store?.metaConnected && (
              <button
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                New Campaign
              </button>
            )}
          </div>
        </div>

        {/* Meta not connected banner */}
        {!store?.metaConnected && (
          <div className="bg-white rounded-xl border border-amber-200 p-6">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="1.75" className="h-5 w-5">
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-sm font-semibold text-gray-900">Meta Ad Account not connected</h2>
                <p className="text-sm text-gray-500 mt-0.5">Connect your Meta ad account to create campaigns and view live performance data.</p>
              </div>
              <Link
                href="/dashboard/connections"
                className="shrink-0 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
              >
                Connect Meta
              </Link>
            </div>
          </div>
        )}

        {/* CAPI not configured notice */}
        {store?.metaConnected && !store?.capiConnected && (
          <div className="bg-blue-50 rounded-xl border border-blue-200 px-5 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-sm text-blue-800">
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span>Meta CAPI not configured — D-ROAS tracking requires the Conversions API to be set up.</span>
            </div>
            <Link href="/dashboard/connections" className="text-sm font-semibold text-blue-700 hover:underline shrink-0 ml-4">Set up CAPI →</Link>
          </div>
        )}

        {/* Performance tiles */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Tile label="Total Ad Spend"    value={inr(totalSpend)}    sub="across all campaigns" />
          <Tile label="Delivered Revenue" value={inr(totalRevenue)}  sub="after RTO deductions" variant={totalRevenue > 0 ? "success" : "default"} />
          <Tile label="D-ROAS"            value={dRoas != null ? dRoas.toFixed(2) + "x" : "—"} sub="delivered rev / spend" variant={dRoas != null && dRoas >= 2 ? "success" : dRoas != null && dRoas < 1.5 ? "warn" : "default"} />
          <Tile label="Cost per Purchase" value={cpa != null ? inr(cpa) : "—"} sub="blended CPA" />
        </div>

        {/* Meta live insights panel */}
        {insights?.insight && (
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-sm font-semibold text-gray-900">Meta live performance</p>
                <p className="text-xs text-gray-400">Last 30 days · from Meta Marketing API</p>
              </div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 rounded-full px-2.5 py-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                Live
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: "Meta Spend",    value: inr(parseFloat(insights.insight.spend ?? "0")) },
                { label: "Impressions",   value: parseInt(insights.insight.impressions ?? "0").toLocaleString("en-IN") },
                { label: "Clicks",        value: parseInt(insights.insight.clicks ?? "0").toLocaleString("en-IN") },
                { label: "Reported ROAS", value: metaRoas != null ? metaRoas.toFixed(2) + "x" : "—" },
              ].map((item) => (
                <div key={item.label} className="rounded-lg bg-gray-50 px-4 py-3">
                  <p className="text-xs text-gray-400 mb-0.5">{item.label}</p>
                  <p className="text-lg font-bold tabular-nums text-gray-900">{item.value}</p>
                </div>
              ))}
            </div>
            {metaPurchases && (
              <p className="text-xs text-gray-400 mt-3">
                Meta reported <span className="font-semibold text-gray-700">{parseInt(metaPurchases.value).toLocaleString("en-IN")} purchases</span>
                {metaRevenue && <> · {inr(parseFloat(metaRevenue.value))} in attributed revenue</>}
                {" "}(view-through + click-through, not deduped vs D-ROAS)
              </p>
            )}
          </div>
        )}

        {/* Campaigns table */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-gray-700">Campaigns ({campaigns.length})</p>
            {store?.metaConnected && campaigns.length > 0 && (
              <button
                onClick={() => setShowCreate(true)}
                className="text-sm text-brand-600 hover:underline font-medium"
              >
                + New campaign
              </button>
            )}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            {campaigns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center mb-3">
                  <svg className="h-5 w-5 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
                  </svg>
                </div>
                <p className="text-sm font-medium text-gray-600">No campaigns yet</p>
                <p className="text-xs text-gray-400 mt-1">
                  {store?.metaConnected
                    ? "Create your first campaign to start running Meta ads."
                    : "Connect your Meta account first to create campaigns."
                  }
                </p>
                {store?.metaConnected && (
                  <button
                    onClick={() => setShowCreate(true)}
                    className="mt-4 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
                  >
                    Create campaign
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-gray-100 bg-gray-50">
                    <tr>
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Campaign</th>
                      <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Spend</th>
                      <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Delivered Rev</th>
                      <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">D-ROAS</th>
                      <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">CPA</th>
                      <th className="px-5 py-3 text-left  text-xs font-semibold uppercase tracking-wide text-gray-500">Status</th>
                      <th className="px-5 py-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {campaigns.map((c) => (
                      <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-gray-900">{c.name}</p>
                          <p className="text-xs text-gray-400 mt-0.5">
                            {TEMPLATES.find((t) => t.value === c.template)?.label ?? c.template}
                            {" · "}
                            {inr(c.dailyBudget)}/day
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-gray-700">{inr(Number(c.spend))}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums font-medium text-green-700">{inr(Number(c.deliveredRevenue))}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums font-bold text-gray-900">
                          {c.deliveredRoas != null ? c.deliveredRoas.toFixed(2) + "x" : "—"}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-gray-500">
                          {c.cpa != null ? inr(c.cpa) : "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 justify-end">
                            {c.status === "PENDING_PAYMENT" && (
                              <button
                                onClick={() => {
                                  // Re-open payment modal — fetch invoice
                                  const token = localStorage.getItem("bs_token");
                                  fetch(`${API}/billing/invoices?campaign=${c.id}`, { headers: { Authorization: `Bearer ${token}` } })
                                    .then((r) => r.json())
                                    .then((d) => {
                                      const inv = d.data?.invoices?.find((i: { campaignId: string }) => i.campaignId === c.id);
                                      if (!inv) { showToast(false, "Invoice not found — contact support"); return; }
                                      fetch(`${API}/billing/invoices/${inv.id}/pay`, { method: "POST", headers: { Authorization: `Bearer ${token}` } })
                                        .then((r) => r.json())
                                        .then((pd) => {
                                          if (pd.ok) setPayModal({ campaign: c, payment: { ...pd.data, invoiceId: inv.id } });
                                        });
                                    });
                                }}
                                className="rounded-lg bg-brand-500 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-600 transition-colors"
                              >
                                Pay Now
                              </button>
                            )}
                            {(c.status === "ACTIVE" || c.status === "PAUSED") && (
                              <button
                                onClick={() => toggleCampaign(c)}
                                className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                                  c.status === "ACTIVE"
                                    ? "border-gray-200 text-gray-600 hover:bg-gray-50"
                                    : "border-green-200 text-green-700 hover:bg-green-50"
                                }`}
                              >
                                {c.status === "ACTIVE" ? "Pause" : "Resume"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* How D-ROAS works */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-semibold text-gray-700 mb-3">How D-ROAS is calculated</p>
          <div className="grid grid-cols-3 gap-4">
            {[
              { step: "1", title: "Order placed",        desc: "Purchase event fired via CAPI immediately on order" },
              { step: "2", title: "Delivery confirmed",  desc: "Shipment marked Delivered by SwiftShip webhook" },
              { step: "3", title: "D-ROAS credited",     desc: "Delivered revenue / ad spend — RTOs excluded automatically" },
            ].map((s) => (
              <div key={s.step} className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center shrink-0">{s.step}</span>
                <div>
                  <p className="text-sm font-semibold text-gray-800">{s.title}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Create Campaign slide-over */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/30" onClick={() => setShowCreate(false)} />
          <div className="relative bg-white w-full max-w-md h-full shadow-xl flex flex-col overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-900">New Campaign</h2>
              <button onClick={() => setShowCreate(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <form onSubmit={createCampaign} className="flex-1 p-6 space-y-5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Campaign name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Summer Sale — Kurtas"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">Campaign type</label>
                <div className="space-y-2">
                  {TEMPLATES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, template: t.value }))}
                      className={`w-full flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                        form.template === t.value ? "border-brand-500 bg-brand-50" : "border-gray-200 hover:border-gray-300"
                      }`}
                    >
                      <span className={`w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 flex items-center justify-center ${
                        form.template === t.value ? "border-brand-500" : "border-gray-300"
                      }`}>
                        {form.template === t.value && <span className="w-2 h-2 rounded-full bg-brand-500" />}
                      </span>
                      <div>
                        <p className={`text-sm font-semibold ${form.template === t.value ? "text-brand-700" : "text-gray-800"}`}>{t.label}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{t.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Daily budget</label>
                <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-brand-400">
                  <span className="px-3 py-2 text-sm text-gray-400 bg-gray-50 border-r border-gray-200">₹</span>
                  <input
                    type="number"
                    min={100}
                    value={form.dailyBudget}
                    onChange={(e) => setForm((p) => ({ ...p, dailyBudget: Number(e.target.value) }))}
                    className="flex-1 px-3 py-2 text-sm focus:outline-none"
                  />
                  <span className="px-3 py-2 text-xs text-gray-400 bg-gray-50 border-l border-gray-200">/ day</span>
                </div>
                <p className="text-xs text-gray-400 mt-1">Monthly budget: {inr(feePreview.monthly)}</p>
              </div>

              {/* Fee preview */}
              <div className="rounded-xl bg-brand-50 border border-brand-200 p-4 space-y-2">
                <p className="text-xs font-semibold text-brand-800 mb-3">Fee charged on launch</p>
                <div className="flex justify-between text-sm text-brand-700">
                  <span>Platform fee (12%)</span>
                  <span className="tabular-nums font-medium">{inr(feePreview.fee, 2)}</span>
                </div>
                <div className="flex justify-between text-sm text-brand-700">
                  <span>GST (18%)</span>
                  <span className="tabular-nums font-medium">{inr(feePreview.fee * 0.18, 2)}</span>
                </div>
                <div className="border-t border-brand-200 pt-2 flex justify-between font-bold text-brand-900">
                  <span>Total payable today</span>
                  <span className="tabular-nums">{inr(feePreview.fee * 1.18, 2)}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={creating || !form.name}
                className="w-full rounded-lg bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
              >
                {creating ? "Creating…" : "Create & Pay to Launch"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fee confirmation modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900 mb-1">Pay to Launch Campaign</h3>
            <p className="text-sm text-gray-500 mb-5">
              <span className="font-medium text-gray-700">{payModal.campaign.name}</span> — pay the upfront platform fee to activate it on Meta.
            </p>

            <div className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-2 mb-5">
              {[
                ["Monthly budget",    inr(payModal.payment.feeBreakdown.monthlyBudget)],
                ["Platform fee (12%)", inr(payModal.payment.feeBreakdown.feeAmount, 2)],
                ["GST (18%)",         inr(payModal.payment.feeBreakdown.gstAmount, 2)],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between text-sm text-gray-600">
                  <span>{label}</span><span className="tabular-nums">{value}</span>
                </div>
              ))}
              <div className="border-t border-gray-200 pt-2 flex justify-between font-bold text-gray-900">
                <span>Total payable</span>
                <span className="tabular-nums">{inr(payModal.payment.feeBreakdown.totalCharged, 2)}</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setPayModal(null)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={() => openRazorpay(payModal.campaign, payModal.payment)}
                className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
              >
                Pay {inr(payModal.payment.feeBreakdown.totalCharged, 2)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
