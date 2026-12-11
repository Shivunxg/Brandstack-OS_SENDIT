"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Campaign = {
  id: string;
  name: string;
  platform: string;
  status: string;
  dailyBudget: number | null;
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  deliveredRevenue: number;
  deliveredRoas: number | null;
  cpa: number | null;
  rtoLoss: number;
  startDate: string | null;
};

function inr(n: number, dec = 0) {
  return "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function roasColor(roas: number | null) {
  if (roas === null) return "text-gray-400";
  if (roas >= 3)  return "text-green-600";
  if (roas >= 1.5) return "text-amber-600";
  return "text-red-600";
}

function roasBg(roas: number | null) {
  if (roas === null) return "bg-gray-100 border-gray-200";
  if (roas >= 3)  return "bg-green-50 border-green-200";
  if (roas >= 1.5) return "bg-amber-50 border-amber-200";
  return "bg-red-50 border-red-200";
}

export default function RoasPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading]     = useState(true);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    fetch(`${API}/ads/campaigns`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setCampaigns(d.data ?? []))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const active = campaigns.filter((c) => c.status === "ACTIVE" || c.spend > 0);
  const totalSpend    = active.reduce((s, c) => s + Number(c.spend), 0);
  const totalRevenue  = active.reduce((s, c) => s + Number(c.deliveredRevenue), 0);
  const totalOrders   = active.reduce((s, c) => s + c.purchases, 0);
  const totalRtoLoss  = active.reduce((s, c) => s + Number(c.rtoLoss), 0);
  const blendedRoas   = totalSpend > 0 ? totalRevenue / totalSpend : null;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link href="/dashboard/ads" className="text-xs text-gray-400 hover:text-brand-600 transition-colors">
                ← Campaigns
              </Link>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">ROAS Dashboard</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Return on ad spend — delivered revenue vs. campaign spend
            </p>
          </div>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            Refresh
          </button>
        </div>

        {/* Summary tiles */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[0,1,2,3].map((i) => <div key={i} className="h-24 bg-gray-200 rounded-xl animate-pulse" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Tile label="Total Ad Spend"      value={inr(totalSpend)}    sub={`${active.length} campaign${active.length !== 1 ? "s" : ""}`} />
            <Tile label="Delivered Revenue"   value={inr(totalRevenue)}  sub="After RTO adjustments" variant={totalRevenue > totalSpend ? "success" : "warn"} />
            <Tile label="Blended ROAS"
              value={blendedRoas !== null ? `${blendedRoas.toFixed(2)}x` : "—"}
              sub="Delivered rev ÷ spend"
              variant={blendedRoas !== null && blendedRoas >= 3 ? "success" : blendedRoas !== null && blendedRoas >= 1.5 ? "warn" : blendedRoas !== null ? "danger" : "default"}
            />
            <Tile label="Attributed Orders"   value={String(totalOrders)} sub={inr(totalRtoLoss) + " RTO loss"} />
          </div>
        )}

        {/* How ROAS is calculated */}
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3.5 text-xs text-blue-800">
          <svg className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <p>
            <strong>Delivered ROAS</strong> = revenue from orders attributed to this campaign that were delivered (RTO orders excluded).
            Attribution uses UTM campaign name match (priority 1) or WhatsApp broadcast recipient match (priority 2).
            Meta spend is synced daily from your ad account.
          </p>
        </div>

        {/* Per-campaign table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <h2 className="text-sm font-semibold text-gray-900">Per-campaign breakdown</h2>
            {!loading && <span className="text-xs text-gray-400">{active.length} campaigns</span>}
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[0,1,2].map((i) => <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />)}
            </div>
          ) : active.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <svg className="h-10 w-10 text-gray-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>
              </svg>
              <p className="text-sm font-medium text-gray-600">No campaign data yet</p>
              <p className="text-xs text-gray-400">ROAS data appears once campaigns have spend and attributed orders</p>
              <Link href="/dashboard/ads" className="mt-1 text-xs text-brand-600 font-semibold hover:underline">
                Go to Campaigns →
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[800px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    {["Campaign", "Status", "Spend", "Delivered Rev", "ROAS", "Orders", "CPA", "RTO Loss"].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {active.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-gray-900 max-w-[180px] truncate">{c.name}</p>
                        <p className="text-xs text-gray-400 mt-0.5 uppercase">{c.platform}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold
                          ${c.status === "ACTIVE" ? "bg-green-50 text-green-700 border-green-200" :
                            c.status === "PAUSED" ? "bg-gray-50 text-gray-500 border-gray-200" :
                            "bg-gray-50 text-gray-400 border-gray-200"}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 tabular-nums font-medium text-gray-700">{inr(c.spend)}</td>
                      <td className="px-5 py-3.5 tabular-nums font-semibold text-gray-900">{inr(c.deliveredRevenue)}</td>
                      <td className="px-5 py-3.5">
                        {c.deliveredRoas !== null ? (
                          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${roasBg(c.deliveredRoas)} ${roasColor(c.deliveredRoas)}`}>
                            {Number(c.deliveredRoas).toFixed(2)}x
                          </span>
                        ) : (
                          <span className="text-gray-400 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums text-gray-700 font-medium">{c.purchases}</td>
                      <td className="px-5 py-3.5 tabular-nums text-gray-500">
                        {c.cpa !== null ? inr(c.cpa) : "—"}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums text-red-600 font-medium">
                        {Number(c.rtoLoss) > 0 ? inr(c.rtoLoss) : <span className="text-gray-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, sub, variant = "default" }: {
  label: string; value: string; sub: string;
  variant?: "default" | "success" | "warn" | "danger";
}) {
  const bg  = variant === "success" ? "bg-green-50 border-green-200" :
              variant === "warn"    ? "bg-amber-50 border-amber-200" :
              variant === "danger"  ? "bg-red-50 border-red-200" :
              "bg-white border-gray-200";
  const val = variant === "success" ? "text-green-700" :
              variant === "warn"    ? "text-amber-700" :
              variant === "danger"  ? "text-red-700" :
              "text-gray-900";
  return (
    <div className={`rounded-xl border p-5 ${bg}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1.5">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${val}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-1">{sub}</p>
    </div>
  );
}
