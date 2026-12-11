"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMode: string;
  rtoRisk: string;
  total: string | number;
  shippingName: string;
  shippingPhone: string;
  createdAt: string;
  shipment?: { awb: string | null; status: string } | null;
  items?: { title: string; quantity: number }[];
};

type Toast = { id: number; msg: string; ok: boolean };

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}
function fmtCompact(n: number) {
  if (n >= 100_000) return "₹" + (n / 100_000).toFixed(1) + "L";
  if (n >= 1_000) return "₹" + (n / 1_000).toFixed(1) + "K";
  return fmt(n);
}

function buildSparkline(orders: Order[], W = 160, H = 40) {
  const days: Record<string, number> = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days[d.toISOString().slice(0, 10)] = 0;
  }
  for (const o of orders) {
    const day = new Date(o.createdAt).toISOString().slice(0, 10);
    if (day in days) days[day] = (days[day] ?? 0) + Number(o.total);
  }
  const vals = Object.values(days);
  const mx = Math.max(...vals, 1);
  const pts = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * W;
    const y = H - 4 - (v / mx) * (H - 10);
    return [x, y] as [number, number];
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  const dayLabels = Object.keys(days).map((k) => {
    const d = new Date(k);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  });
  return { line, area, dayLabels, vals };
}

function greet() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [adStats, setAdStats] = useState<{ totalSpend: number; totalDeliveredRev: number } | null>(null);
  const [storeName, setStoreName] = useState("");
  const [setupIncomplete, setSetupIncomplete] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((msg: string, ok = true) => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, ok }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 4000);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) { router.push("/login"); return; }
    Promise.all([
      fetch(`${API}/orders?limit=200`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => {
          if (r.status === 401) {
            localStorage.removeItem("bs_token");
            localStorage.removeItem("bs_refresh");
            localStorage.removeItem("bs_seller");
            document.cookie = "bs_token=; path=/; max-age=0";
            router.replace("/login");
          }
          return r.json();
        })
        .then((d) => setOrders(d.data?.orders ?? []))
        .catch(() => toast("Failed to load orders", false)),
      fetch(`${API}/ads/campaigns`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json())
        .then((d) => {
          const campaigns: { spend: number; deliveredRevenue: number }[] = d.data ?? [];
          setAdStats({
            totalSpend:        campaigns.reduce((s, c) => s + Number(c.spend), 0),
            totalDeliveredRev: campaigns.reduce((s, c) => s + Number(c.deliveredRevenue), 0),
          });
        })
        .catch(() => {}),
      fetch(`${API}/stores/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json())
        .then((d) => {
          const s = d.data;
          setStoreName(s?.name ?? "");
          const done = !!localStorage.getItem("bs_onboarding_done");
          if (!done && (!s?.razorpayKeyId || !s?.swiftshipConfig?.storeCode)) {
            setSetupIncomplete(true);
          }
        })
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [router, toast]);

  // — Computed —
  const totalGmv     = orders.reduce((s, o) => s + Number(o.total), 0);
  const delivered    = orders.filter((o) => o.status === "DELIVERED");
  const deliveredGmv = delivered.reduce((s, o) => s + Number(o.total), 0);
  const rto          = orders.filter((o) => o.status.startsWith("RTO"));
  const shipped      = orders.filter((o) => o.shipment?.awb);
  const rtoRate      = shipped.length > 0 ? (rto.length / shipped.length) * 100 : 0;
  const aov          = orders.length > 0 ? totalGmv / orders.length : 0;
  const codCount     = orders.filter((o) => o.paymentMode === "COD").length;
  const prepaidCount = orders.filter((o) => o.paymentMode === "PREPAID").length;
  // Platform fee: 3.5% + 18% GST on delivered GMV (Growth plan)
  const feeBase      = deliveredGmv * 0.035;
  const feeTotal     = feeBase * 1.18;
  const roas         = adStats && adStats.totalSpend > 0
    ? adStats.totalDeliveredRev / adStats.totalSpend
    : null;

  const { line, area, dayLabels, vals } = buildSparkline(orders);
  const lastVal = vals.length > 0 ? (vals[vals.length - 1] ?? 0) : 0;
  const sparkMx = Math.max(...vals, 1);
  const dotY = 40 - 4 - (lastVal / sparkMx) * (40 - 10);

  const funnelStages = [
    { label: "Placed",    count: orders.length,    pct: 100,                                                           cls: "bg-amber-400" },
    { label: "Shipped",   count: shipped.length,   pct: orders.length ? (shipped.length / orders.length) * 100 : 0,   cls: "bg-amber-500" },
    { label: "Delivered", count: delivered.length, pct: orders.length ? (delivered.length / orders.length) * 100 : 0, cls: "bg-green-500" },
    { label: "RTO",       count: rto.length,       pct: orders.length ? (rto.length / orders.length) * 100 : 0,       cls: "bg-rose-400" },
  ];

  const recent = orders.slice(0, 8);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="h-8 w-52 bg-gray-200 rounded-lg animate-pulse" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 bg-gray-200 rounded-xl animate-pulse" />)}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => <div key={i} className="h-24 bg-gray-200 rounded-xl animate-pulse" />)}
          </div>
          <div className="grid md:grid-cols-5 gap-4">
            <div className="md:col-span-3 h-52 bg-gray-200 rounded-xl animate-pulse" />
            <div className="md:col-span-2 h-52 bg-gray-200 rounded-xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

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

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">

        {/* Setup incomplete banner */}
        {setupIncomplete && (
          <div className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3.5">
            <svg className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <div className="flex-1">
              <p className="text-sm font-semibold text-amber-900">Finish setting up your store</p>
              <p className="text-xs text-amber-700 mt-0.5">Connect payments and shipping to start fulfilling orders.</p>
            </div>
            <Link
              href="/dashboard/onboarding"
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition-colors"
            >
              Complete setup →
            </Link>
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-500 mb-1">{greet()}</p>
            <h1 className="text-2xl font-bold text-gray-900">{storeName || "Dashboard"}</h1>
            <p className="text-sm text-gray-500 mt-0.5">Based on {orders.length} orders · Last 200 fetched</p>
          </div>
          <div className="flex items-center gap-3 mt-1 shrink-0">
            <Link href="/dashboard/orders" className="text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors">
              All orders →
            </Link>
            <Link
              href="/dashboard/orders"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
            >
              + New order
            </Link>
          </div>
        </div>

        {/* Primary KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <KpiTile
            label="Total GMV"
            value={fmtCompact(totalGmv)}
            sub={`${orders.length} orders total`}
            valueClass="text-gray-900"
          />
          <KpiTile
            label="Delivered GMV"
            value={fmtCompact(deliveredGmv)}
            sub={`${delivered.length} delivered`}
            valueClass="text-green-600"
          />
          <KpiTile
            label="RTO Rate"
            value={`${rtoRate.toFixed(1)}%`}
            sub={`${rto.length} of ${shipped.length} shipped`}
            valueClass={rtoRate > 25 ? "text-rose-600" : rtoRate > 15 ? "text-amber-600" : "text-green-600"}
          />
          <KpiTile
            label="D-ROAS"
            value={roas != null ? roas.toFixed(2) + "×" : "—"}
            sub={adStats ? `${fmtCompact(adStats.totalSpend)} ad spend` : "Connect ads"}
            valueClass={roas == null ? "text-gray-400" : roas >= 2 ? "text-green-600" : "text-amber-600"}
          />
        </div>

        {/* Secondary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiTile
            label="Avg Order Value"
            value={fmtCompact(aov)}
            sub="AOV across all orders"
            valueClass="text-gray-900"
          />
          <KpiTile
            label="COD Share"
            value={`${orders.length > 0 ? Math.round((codCount / orders.length) * 100) : 0}%`}
            sub={`${codCount} COD · ${prepaidCount} Prepaid`}
            valueClass="text-amber-600"
          />
          <KpiTile
            label="Platform Fee (est.)"
            value={fmtCompact(feeTotal)}
            sub={`${fmtCompact(feeBase)} + ${Math.round(feeBase * 0.18).toLocaleString("en-IN")} GST`}
            hint="3.5% on delivered GMV + 18% GST"
            valueClass="text-gray-700"
          />
        </div>

        {/* Sparkline + Funnel */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">

          {/* Sparkline */}
          <div className="md:col-span-3 bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm font-semibold text-gray-900">GMV — last 7 days</p>
              <p className="text-xs text-gray-400 tabular-nums">{fmtCompact(totalGmv)} total</p>
            </div>
            <svg viewBox="0 0 160 40" className="w-full h-20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={area} fill="url(#sparkGrad)" />
              <path d={line} fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              {vals.length > 0 && (
                <circle cx="160" cy={dotY} r="2.5" fill="#f59e0b" />
              )}
            </svg>
            <div className="flex justify-between mt-2 text-[10px] text-gray-400">
              {dayLabels.map((l, i) => <span key={i}>{l}</span>)}
            </div>
          </div>

          {/* Funnel */}
          <div className="md:col-span-2 bg-white rounded-xl border border-gray-200 p-5">
            <p className="text-sm font-semibold text-gray-900 mb-4">Order funnel</p>
            <div className="space-y-3">
              {funnelStages.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-gray-600">{s.label}</span>
                    <span className="font-semibold tabular-nums text-gray-900">
                      {s.count}{" "}
                      <span className="font-normal text-gray-400">({s.pct.toFixed(0)}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100">
                    <div
                      className={`h-1.5 rounded-full ${s.cls} transition-all duration-500`}
                      style={{ width: `${Math.max(s.pct, s.count > 0 ? 2 : 0)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {orders.length > 0 && (
              <div className="mt-5 pt-4 border-t border-gray-100">
                <p className="text-xs text-gray-400 mb-1.5">Payment split</p>
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex">
                  <div className="h-full bg-amber-400" style={{ width: `${(codCount / orders.length) * 100}%` }} />
                  <div className="h-full bg-green-400" style={{ width: `${(prepaidCount / orders.length) * 100}%` }} />
                </div>
                <div className="flex gap-3 mt-1.5 text-[10px] text-gray-500">
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-400" />
                    COD {Math.round((codCount / orders.length) * 100)}%
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-green-400" />
                    Prepaid {Math.round((prepaidCount / orders.length) * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Recent orders */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="border-b border-gray-200 px-6 py-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">Recent orders</h2>
            <Link href="/dashboard/orders" className="text-xs font-medium text-brand-600 hover:text-brand-700 transition-colors">
              View all →
            </Link>
          </div>

          {recent.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <span className="text-3xl">📦</span>
              <p className="text-sm font-medium text-gray-700">No orders yet</p>
              <p className="text-xs text-gray-400">Orders from your store will appear here</p>
              <Link
                href="/dashboard/orders"
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
              >
                + Create first order
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Order</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Customer</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Status</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">RTO Risk</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {recent.map((o) => (
                    <tr key={o.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3.5">
                        <Link href={`/dashboard/orders/${o.id}`} className="font-semibold text-brand-600 hover:text-brand-700 transition-colors">
                          {o.orderNumber}
                        </Link>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-gray-900">{o.shippingName}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{o.shippingPhone}</p>
                      </td>
                      <td className="px-5 py-3.5 hidden md:table-cell">
                        <OrderStatusBadge status={o.status} />
                      </td>
                      <td className="px-5 py-3.5 hidden lg:table-cell">
                        <RtoRiskBadge risk={o.rtoRisk} />
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        <p className="font-semibold text-gray-900">{fmt(Number(o.total))}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{o.paymentMode}</p>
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

function KpiTile({
  label, value, sub, valueClass, hint,
}: {
  label: string;
  value: string;
  sub: string;
  valueClass: string;
  hint?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</p>
      {hint && <p className="text-[10px] text-gray-400 leading-tight mt-0.5">{hint}</p>}
      <p className={`mt-2 text-2xl font-bold tabular-nums ${valueClass}`}>{value}</p>
      <p className="mt-0.5 text-xs text-gray-400">{sub}</p>
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  PENDING:       "bg-yellow-50 text-yellow-700 border-yellow-200",
  CONFIRMED:     "bg-blue-50 text-blue-700 border-blue-200",
  PROCESSING:    "bg-violet-50 text-violet-700 border-violet-200",
  SHIPPED:       "bg-indigo-50 text-indigo-700 border-indigo-200",
  DELIVERED:     "bg-green-50 text-green-700 border-green-200",
  CANCELLED:     "bg-gray-100 text-gray-500 border-gray-200",
  RTO_INITIATED: "bg-orange-50 text-orange-700 border-orange-200",
  RTO_DELIVERED: "bg-rose-50 text-rose-600 border-rose-200",
};

function OrderStatusBadge({ status }: { status: string }) {
  const cls = STATUS_STYLES[status] ?? "bg-gray-100 text-gray-500 border-gray-200";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function RtoRiskBadge({ risk }: { risk: string }) {
  const cls =
    risk === "LOW"  ? "bg-green-50 text-green-700 border-green-200" :
    risk === "HIGH" ? "bg-rose-50 text-rose-700 border-rose-200" :
                     "bg-yellow-50 text-yellow-700 border-yellow-200";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {risk ?? "—"}
    </span>
  );
}
