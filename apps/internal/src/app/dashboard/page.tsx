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
  if (n >= 1_000)   return "₹" + (n / 1_000).toFixed(1) + "K";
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
  const mx   = Math.max(...vals, 1);
  const pts  = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * W;
    const y = 4 + (1 - v / mx) * (H - 8);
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
  const [orders, setOrders]   = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [adStats, setAdStats] = useState<{ totalSpend: number; totalDeliveredRev: number } | null>(null);
  const [storeName, setStoreName]       = useState("");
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
          if (!s?.razorpayKeyId || !s?.swiftshipStoreCode) {
            setSetupIncomplete(true);
          }
        })
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [router, toast]);

  // Computed
  const totalGmv     = orders.reduce((s, o) => s + Number(o.total), 0);
  const delivered    = orders.filter((o) => o.status === "DELIVERED");
  const deliveredGmv = delivered.reduce((s, o) => s + Number(o.total), 0);
  const rto          = orders.filter((o) => o.status.startsWith("RTO"));
  const shipped      = orders.filter((o) => o.shipment?.awb);
  const rtoRate      = shipped.length > 0 ? (rto.length / shipped.length) * 100 : 0;
  const aov          = orders.length > 0 ? totalGmv / orders.length : 0;
  const codCount     = orders.filter((o) => o.paymentMode === "COD").length;
  const prepaidCount = orders.filter((o) => o.paymentMode === "PREPAID").length;
  const feeBase      = deliveredGmv * 0.035;
  const feeTotal     = feeBase * 1.18;
  const roas         = adStats && adStats.totalSpend > 0
    ? adStats.totalDeliveredRev / adStats.totalSpend
    : null;

  const { line, area, dayLabels, vals } = buildSparkline(orders);

  const funnelStages = [
    { label: "Placed",    count: orders.length,    pct: 100,                                                           cls: "bg-amber-400" },
    { label: "Shipped",   count: shipped.length,   pct: orders.length ? (shipped.length / orders.length) * 100 : 0,   cls: "bg-violet-400" },
    { label: "Delivered", count: delivered.length, pct: orders.length ? (delivered.length / orders.length) * 100 : 0, cls: "bg-green-400" },
    { label: "RTO",       count: rto.length,       pct: orders.length ? (rto.length / orders.length) * 100 : 0,       cls: "bg-red-300" },
  ];

  const recent = orders.slice(0, 8);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="h-7 w-48 bg-gray-100 rounded-lg animate-pulse" />
          <div className="h-24 bg-gray-100 rounded-xl animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="md:col-span-3 h-48 bg-gray-100 rounded-xl animate-pulse" />
            <div className="md:col-span-2 h-48 bg-gray-100 rounded-xl animate-pulse" />
          </div>
          <div className="h-56 bg-gray-100 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA]">

      {/* Toasts */}
      <div className="fixed top-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto px-4 py-2.5 rounded-full text-sm font-medium shadow-lg ${t.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="max-w-5xl mx-auto px-8 py-8 space-y-5">

        {/* Setup banner */}
        {setupIncomplete && (
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5">
            <div className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-amber-900">Finish setting up your store</p>
              <p className="text-xs text-amber-700 mt-0.5">Connect payments and shipping to start fulfilling orders.</p>
            </div>
            <Link
              href="/dashboard/onboarding"
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
            >
              Complete setup →
            </Link>
          </div>
        )}

        {/* Header */}
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-gray-400 mb-1">{greet()}</p>
            <h1 className="text-xl font-semibold text-gray-900 tracking-tight">{storeName || "Dashboard"}</h1>
            <p className="text-xs text-gray-400 mt-0.5">{orders.length} orders · Last 200 fetched</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/dashboard/orders" className="text-sm text-gray-500 hover:text-gray-900 transition-colors">
              All orders →
            </Link>
            <Link
              href="/dashboard/orders"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-gray-900 hover:bg-gray-700 text-white transition-colors"
            >
              + New order
            </Link>
          </div>
        </div>

        {/* Stat strip — primary KPIs */}
        <div className="grid grid-cols-4 divide-x divide-gray-100 rounded-xl overflow-hidden border border-gray-100 bg-white">
          <div className="px-5 py-4">
            <p className="text-xs text-gray-400 font-medium mb-2">Total GMV</p>
            <p className="text-2xl font-semibold text-gray-900 tracking-tight tabular-nums leading-none">
              {fmtCompact(totalGmv)}
            </p>
            <p className="text-xs text-gray-400 mt-1.5">{orders.length} orders total</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-gray-400 font-medium mb-2">Delivered GMV</p>
            <p className={`text-2xl font-semibold tracking-tight tabular-nums leading-none ${deliveredGmv > 0 ? "text-green-600" : "text-gray-900"}`}>
              {fmtCompact(deliveredGmv)}
            </p>
            <p className="text-xs text-gray-400 mt-1.5">{delivered.length} delivered</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-gray-400 font-medium mb-2">RTO Rate</p>
            <p className={`text-2xl font-semibold tracking-tight tabular-nums leading-none ${
              rtoRate > 25 ? "text-red-500" : rtoRate > 15 ? "text-amber-500" : "text-green-600"
            }`}>
              {rtoRate.toFixed(1)}%
            </p>
            <p className="text-xs text-gray-400 mt-1.5">{rto.length} of {shipped.length} shipped</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-gray-400 font-medium mb-2">D-ROAS</p>
            <p className={`text-2xl font-semibold tracking-tight tabular-nums leading-none ${
              roas == null ? "text-gray-300" : roas >= 2 ? "text-green-600" : "text-amber-500"
            }`}>
              {roas != null ? roas.toFixed(2) + "×" : "—"}
            </p>
            <p className="text-xs text-gray-400 mt-1.5">
              {adStats ? fmtCompact(adStats.totalSpend) + " ad spend" : "Connect ads"}
            </p>
          </div>
        </div>

        {/* Secondary KPIs — inline */}
        <div className="flex items-center gap-6 px-1">
          <div>
            <p className="text-xs text-gray-400">AOV</p>
            <p className="text-sm font-semibold text-gray-800 tabular-nums mt-0.5">{fmtCompact(aov)}</p>
          </div>
          <div className="w-px h-7 bg-gray-100" />
          <div>
            <p className="text-xs text-gray-400">COD Share</p>
            <p className="text-sm font-semibold text-amber-600 tabular-nums mt-0.5">
              {orders.length > 0 ? Math.round((codCount / orders.length) * 100) : 0}%
              <span className="text-xs font-normal text-gray-400 ml-1">{codCount} COD · {prepaidCount} Prepaid</span>
            </p>
          </div>
          <div className="w-px h-7 bg-gray-100" />
          <div>
            <p className="text-xs text-gray-400">Platform Fee (est.)</p>
            <p className="text-sm font-semibold text-gray-800 tabular-nums mt-0.5">
              {fmtCompact(feeTotal)}
              <span className="text-xs font-normal text-gray-400 ml-1">3.5% on delivered + 18% GST</span>
            </p>
          </div>
        </div>

        {/* Chart + Funnel */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">

          {/* Sparkline */}
          <div className="md:col-span-3 bg-white rounded-xl border border-gray-100 p-5">
            <div className="flex items-center justify-between mb-5">
              <p className="text-sm font-medium text-gray-900">GMV — last 7 days</p>
              <p className="text-xs text-gray-400 tabular-nums">{fmtCompact(totalGmv)} total</p>
            </div>
            <svg viewBox="0 0 160 40" className="w-full h-20" preserveAspectRatio="none">
              <defs>
                <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.12" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </linearGradient>
              </defs>
              {/* Grid lines */}
              <line x1="0" y1="13" x2="160" y2="13" stroke="#f5f5f5" strokeWidth="1" />
              <line x1="0" y1="27" x2="160" y2="27" stroke="#f5f5f5" strokeWidth="1" />
              <path d={area} fill="url(#sparkGrad)" />
              <path d={line} fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              {vals.length > 0 && (
                <circle
                  cx="160"
                  cy={4 + (1 - (vals[vals.length - 1] ?? 0) / Math.max(...vals, 1)) * 32}
                  r="2.5"
                  fill="#f59e0b"
                />
              )}
            </svg>
            <div className="flex justify-between mt-3">
              {dayLabels.map((l, i) => (
                <span key={i} className={`text-[10px] ${i === dayLabels.length - 1 ? "text-amber-500 font-medium" : "text-gray-300"}`}>
                  {l}
                </span>
              ))}
            </div>
          </div>

          {/* Funnel */}
          <div className="md:col-span-2 bg-white rounded-xl border border-gray-100 p-5">
            <p className="text-sm font-medium text-gray-900 mb-5">Order funnel</p>
            <div className="space-y-3.5">
              {funnelStages.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-gray-500">{s.label}</span>
                    <span className="font-medium text-gray-900 tabular-nums">
                      {s.count}
                      <span className="font-normal text-gray-300 ml-1">({s.pct.toFixed(0)}%)</span>
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-gray-100">
                    <div
                      className={`h-1 rounded-full ${s.cls} transition-all duration-500`}
                      style={{ width: `${Math.max(s.pct, s.count > 0 ? 2 : 0)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {orders.length > 0 && (
              <div className="mt-5 pt-4 border-t border-gray-100">
                <p className="text-xs text-gray-400 mb-2">Payment split</p>
                <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden flex">
                  <div className="h-full bg-amber-400" style={{ width: `${(codCount / orders.length) * 100}%` }} />
                  <div className="h-full bg-green-400" style={{ width: `${(prepaidCount / orders.length) * 100}%` }} />
                </div>
                <div className="flex gap-3 mt-1.5 text-[10px] text-gray-400">
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-400" />
                    COD {orders.length > 0 ? Math.round((codCount / orders.length) * 100) : 0}%
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-green-400" />
                    Prepaid {orders.length > 0 ? Math.round((prepaidCount / orders.length) * 100) : 0}%
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Recent orders */}
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="border-b border-gray-100 px-6 py-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-gray-900">Recent orders</h2>
            <Link href="/dashboard/orders" className="text-xs text-gray-400 hover:text-gray-700 transition-colors">
              View all →
            </Link>
          </div>

          {recent.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-5 w-5 text-gray-400">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-700">No orders yet</p>
                <p className="text-xs text-gray-400 mt-0.5">Orders from your store will appear here</p>
              </div>
              <Link
                href="/dashboard/orders"
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-gray-900 hover:bg-gray-700 text-white transition-colors"
              >
                + Create first order
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400">Order</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400">Customer</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 hidden md:table-cell">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 hidden lg:table-cell">RTO Risk</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-400">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {recent.map((o) => (
                    <tr key={o.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-3.5">
                        <Link href={`/dashboard/orders/${o.id}`} className="font-medium text-gray-900 hover:text-amber-600 transition-colors">
                          {o.orderNumber}
                        </Link>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </p>
                      </td>
                      <td className="px-6 py-3.5">
                        <p className="text-gray-900">{o.shippingName}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{o.shippingPhone}</p>
                      </td>
                      <td className="px-6 py-3.5 hidden md:table-cell">
                        <OrderStatusBadge status={o.status} />
                      </td>
                      <td className="px-6 py-3.5 hidden lg:table-cell">
                        <RtoRiskBadge risk={o.rtoRisk} />
                      </td>
                      <td className="px-6 py-3.5 text-right tabular-nums">
                        <p className="font-medium text-gray-900">{fmt(Number(o.total))}</p>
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

const STATUS_STYLES: Record<string, string> = {
  PENDING:       "bg-yellow-50 text-yellow-700",
  CONFIRMED:     "bg-blue-50 text-blue-700",
  PROCESSING:    "bg-violet-50 text-violet-700",
  SHIPPED:       "bg-indigo-50 text-indigo-700",
  DELIVERED:     "bg-green-50 text-green-700",
  CANCELLED:     "bg-gray-100 text-gray-500",
  RTO_INITIATED: "bg-orange-50 text-orange-700",
  RTO_DELIVERED: "bg-red-50 text-red-600",
};

function OrderStatusBadge({ status }: { status: string }) {
  const cls = STATUS_STYLES[status] ?? "bg-gray-100 text-gray-500";
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function RtoRiskBadge({ risk }: { risk: string }) {
  const cls =
    risk === "LOW"  ? "text-green-600 bg-green-50" :
    risk === "HIGH" ? "text-red-600 bg-red-50" :
                     "text-yellow-700 bg-yellow-50";
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>
      {risk ?? "—"}
    </span>
  );
}
