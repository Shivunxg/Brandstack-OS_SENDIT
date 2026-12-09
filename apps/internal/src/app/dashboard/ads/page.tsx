"use client";
import { useEffect, useRef, useState } from "react";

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
  razorpayOrderId: string;
  razorpayKeyId: string;
  amount: number; // paise
  feeBreakdown: FeeBreakdown;
};

declare global {
  interface Window {
    Razorpay: new (opts: Record<string, unknown>) => { open(): void };
  }
}

function loadRazorpayScript(): Promise<void> {
  return new Promise((resolve) => {
    if (document.getElementById("razorpay-sdk")) { resolve(); return; }
    const s = document.createElement("script");
    s.id  = "razorpay-sdk";
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    document.head.appendChild(s);
  });
}

export default function AdsPage() {
  const [campaigns, setCampaigns]   = useState<Campaign[]>([]);
  const [loading, setLoading]       = useState(true);
  const [creating, setCreating]     = useState(false);
  const [form, setForm]             = useState({ name: "", template: "advantage_plus", dailyBudget: 500 });
  const [payModal, setPayModal]     = useState<{ campaign: Campaign; payment: PaymentInfo } | null>(null);
  const pendingCampaignRef          = useRef<Campaign | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/ads/campaigns`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setCampaigns(d.data ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function toggleCampaign(campaign: Campaign) {
    const action = campaign.status === "ACTIVE" ? "pause" : "resume";
    const token = localStorage.getItem("bs_token");
    const res = await fetch(`${API}/ads/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (res.ok) setCampaigns((prev) => prev.map((c) => c.id === campaign.id ? { ...c, status: json.data.status } : c));
  }

  async function createCampaign() {
    const token = localStorage.getItem("bs_token");
    setCreating(true);
    try {
      const res = await fetch(`${API}/ads/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, platform: "META" }),
      });
      const json = await res.json();
      const { campaign, payment } = json.data ?? {};

      if (campaign) {
        setCampaigns((prev) => [campaign, ...prev]);
        setForm({ name: "", template: "advantage_plus", dailyBudget: 500 });
      }

      if (payment) {
        setPayModal({ campaign, payment });
      }
    } finally {
      setCreating(false);
    }
  }

  async function openRazorpay(campaign: Campaign, payment: PaymentInfo) {
    await loadRazorpayScript();
    const token = localStorage.getItem("bs_token");

    const rzp = new window.Razorpay({
      key:         payment.razorpayKeyId,
      amount:      payment.amount,
      currency:    "INR",
      order_id:    payment.razorpayOrderId,
      name:        "BrandStack",
      description: `Ad campaign fee — ${campaign.name}`,
      handler(response: { razorpay_payment_id: string }) {
        // Payment captured webhook will activate the campaign;
        // optimistically update status in the UI
        if (response.razorpay_payment_id) {
          setCampaigns((prev) =>
            prev.map((c) => c.id === campaign.id ? { ...c, status: "ACTIVE" } : c)
          );
          setPayModal(null);
        }
      },
      prefill: { email: "", contact: "" },
      theme: { color: "#6366f1" },
    });
    rzp.open();
    setPayModal(null);
  }

  const totalSpend        = campaigns.reduce((s, c) => s + Number(c.spend), 0);
  const totalDeliveredRev = campaigns.reduce((s, c) => s + Number(c.deliveredRevenue), 0);
  const blendedRoas       = totalSpend > 0 ? totalDeliveredRev / totalSpend : null;
  const totalPurchases    = campaigns.reduce((s, c) => s + Number(c.purchases), 0);
  const blendedCpa        = totalPurchases > 0 ? totalSpend / totalPurchases : null;

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">Ads — Meta Campaigns</h1>

      {/* ROAS aggregate tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <RoasTile label="Total Ad Spend"    value={`₹${totalSpend.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}        sub="across all campaigns" />
        <RoasTile label="Delivered Revenue" value={`₹${totalDeliveredRev.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`} sub="after RTO deductions" accent />
        <RoasTile label="Blended D-ROAS"    value={blendedRoas != null ? blendedRoas.toFixed(2) + "x" : "—"}                      sub="delivered rev / spend" accent={blendedRoas != null && blendedRoas >= 2} />
        <RoasTile label="Blended CPA"       value={blendedCpa != null ? `₹${blendedCpa.toFixed(0)}` : "—"}                       sub="cost per purchase" />
      </div>

      {/* Quick create */}
      <div className="mb-6 rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-gray-700">Create Campaign</h2>
        <div className="flex flex-wrap gap-3">
          <input
            placeholder="Campaign name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
          <select
            value={form.template}
            onChange={(e) => setForm((p) => ({ ...p, template: e.target.value }))}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none"
          >
            <option value="advantage_plus">Advantage+ (recommended)</option>
            <option value="catalog_retarget">Catalog Retargeting</option>
            <option value="lookalike">Lookalike</option>
          </select>
          <div className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <span className="text-gray-400">₹</span>
            <input
              type="number" value={form.dailyBudget}
              onChange={(e) => setForm((p) => ({ ...p, dailyBudget: Number(e.target.value) }))}
              className="w-20 focus:outline-none"
            />
            <span className="text-gray-400">/day</span>
          </div>
          <button
            onClick={createCampaign}
            disabled={!form.name || creating}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </div>
      </div>

      {/* Campaigns table */}
      {loading ? (
        <p className="text-sm text-gray-400">Loading campaigns…</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3 text-left">Campaign</th>
                <th className="px-6 py-3 text-right">Spend</th>
                <th className="px-6 py-3 text-right">Delivered Rev</th>
                <th className="px-6 py-3 text-right">D-ROAS</th>
                <th className="px-6 py-3 text-right">CPA</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-6 py-3">
                    <p className="font-medium text-gray-900">{c.name}</p>
                    <p className="text-xs text-gray-400">{c.template} · ₹{c.dailyBudget}/day</p>
                  </td>
                  <td className="px-6 py-3 text-right tabular-nums">₹{Number(c.spend).toLocaleString("en-IN")}</td>
                  <td className="px-6 py-3 text-right tabular-nums text-green-600">₹{Number(c.deliveredRevenue).toLocaleString("en-IN")}</td>
                  <td className="px-6 py-3 text-right tabular-nums font-semibold">
                    {c.deliveredRoas != null ? c.deliveredRoas.toFixed(2) + "x" : "—"}
                  </td>
                  <td className="px-6 py-3 text-right tabular-nums">
                    {c.cpa != null ? `₹${c.cpa.toFixed(0)}` : "—"}
                  </td>
                  <td className="px-6 py-3">
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="px-6 py-3">
                    {(c.status === "ACTIVE" || c.status === "PAUSED") && (
                      <button
                        onClick={() => toggleCampaign(c)}
                        className={`text-xs font-medium px-2 py-1 rounded-lg border ${c.status === "ACTIVE" ? "border-amber-200 text-amber-600 hover:bg-amber-50" : "border-green-200 text-green-600 hover:bg-green-50"}`}
                      >
                        {c.status === "ACTIVE" ? "Pause" : "Resume"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {campaigns.length === 0 && (
                <tr><td colSpan={6} className="px-6 py-8 text-center text-sm text-gray-400">No campaigns yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Fee confirmation modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
            <h3 className="mb-1 text-lg font-bold text-gray-900">Confirm & Pay to Launch</h3>
            <p className="mb-5 text-sm text-gray-500">
              Your campaign <span className="font-medium text-gray-700">{payModal.campaign.name}</span> is ready. Pay the platform fee to activate it on Meta.
            </p>
            <div className="rounded-xl bg-gray-50 p-4 text-sm space-y-2 mb-6">
              <Row label="Monthly budget" value={`₹${payModal.payment.feeBreakdown.monthlyBudget.toLocaleString("en-IN")}`} />
              <Row label="Platform fee (12%)" value={`₹${payModal.payment.feeBreakdown.feeAmount.toFixed(2)}`} />
              <Row label="GST (18%)" value={`₹${payModal.payment.feeBreakdown.gstAmount.toFixed(2)}`} />
              <div className="border-t pt-2 flex justify-between font-semibold text-gray-900">
                <span>Total payable</span>
                <span>₹{payModal.payment.feeBreakdown.totalCharged.toFixed(2)}</span>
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
                className="flex-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
              >
                Pay ₹{payModal.payment.feeBreakdown.totalCharged.toFixed(2)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ACTIVE:          "bg-green-50 text-green-700",
    PENDING_PAYMENT: "bg-amber-50 text-amber-700",
    PAUSED:          "bg-yellow-50 text-yellow-700",
    COMPLETED:       "bg-blue-50 text-blue-700",
    DRAFT:           "bg-gray-100 text-gray-500",
  };
  const labels: Record<string, string> = {
    PENDING_PAYMENT: "Awaiting Payment",
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? "bg-gray-100 text-gray-500"}`}>
      {labels[status] ?? status}
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-gray-600">
      <span>{label}</span><span className="tabular-nums">{value}</span>
    </div>
  );
}

function RoasTile({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl border p-5 ${accent ? "bg-emerald-50 border-emerald-200" : "bg-white border-gray-100 shadow-sm"}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400 mb-1">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${accent ? "text-emerald-700" : "text-gray-900"}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </div>
  );
}
