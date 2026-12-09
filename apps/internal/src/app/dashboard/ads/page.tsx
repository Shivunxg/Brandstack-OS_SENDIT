"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Campaign = {
  id: string; name: string; platform: string; template: string;
  status: string; dailyBudget: number; spend: number;
  impressions: number; clicks: number; purchases: number;
  deliveredRevenue: number; deliveredRoas: number | null; cpa: number | null;
  startDate: string;
};

export default function AdsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", template: "advantage_plus", dailyBudget: 500 });

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    fetch(`${API}/ads/campaigns`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setCampaigns(d.data ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function createCampaign() {
    const token = localStorage.getItem("bs_token");
    setCreating(true);
    try {
      const res = await fetch(`${API}/ads/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, platform: "META" }),
      });
      const { data } = await res.json();
      setCampaigns((prev) => [data, ...prev]);
      setForm({ name: "", template: "advantage_plus", dailyBudget: 500 });
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">Ads — Meta Campaigns</h1>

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
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${c.status === "ACTIVE" ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                      {c.status}
                    </span>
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
    </div>
  );
}
