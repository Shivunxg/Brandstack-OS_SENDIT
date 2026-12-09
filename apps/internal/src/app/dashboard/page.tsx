"use client";
import { useEffect, useState } from "react";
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

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}
function fmtCompact(n: number) {
  if (n >= 100_000) return "₹" + (n / 100_000).toFixed(1) + "L";
  if (n >= 1_000) return "₹" + (n / 1_000).toFixed(1) + "K";
  return fmt(n);
}

// 7-day SVG sparkline computed from orders array
function buildSparkline(orders: Order[], W = 160, H = 36) {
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
    const y = H - 4 - ((v / mx) * (H - 8));
    return [x, y] as [number, number];
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  return { line, area };
}

export default function DashboardPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [adStats, setAdStats] = useState<{ totalSpend: number; totalDeliveredRev: number } | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) { router.push("/login"); return; }
    Promise.all([
      fetch(`${API}/orders?limit=200`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => { if (r.status === 401) router.push("/login"); return r.json(); })
        .then((d) => setOrders(d.data?.orders ?? [])),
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
    ]).finally(() => setLoading(false));
  }, [router]);

  // — Computed stats —
  const totalGmv      = orders.reduce((s, o) => s + Number(o.total), 0);
  const delivered     = orders.filter((o) => o.status === "DELIVERED");
  const deliveredGmv  = delivered.reduce((s, o) => s + Number(o.total), 0);
  const rto           = orders.filter((o) => o.status.startsWith("RTO"));
  const shipped       = orders.filter((o) => o.shipment?.awb);
  const rtoRate       = shipped.length > 0 ? (rto.length / shipped.length) * 100 : 0;
  const aov           = orders.length > 0 ? totalGmv / orders.length : 0;
  const codCount      = orders.filter((o) => o.paymentMode === "COD").length;
  const prepaidCount  = orders.filter((o) => o.paymentMode === "PREPAID").length;

  // Platform fee: 3.5% + 18% GST on delivered GMV (GROWTH plan)
  const feeBase  = deliveredGmv * 0.035;
  const feeTax   = feeBase * 0.18;
  const feeTotal = feeBase + feeTax;

  // ROAS: delivered revenue / ad spend (from campaigns fetch)
  const roas = adStats && adStats.totalSpend > 0
    ? adStats.totalDeliveredRev / adStats.totalSpend
    : null;

  const { line, area } = buildSparkline(orders);

  const funnelStages = [
    { label: "Placed",    count: orders.length,    pct: 100,                                            color: "bg-blue-500" },
    { label: "Shipped",   count: shipped.length,   pct: orders.length ? shipped.length / orders.length * 100 : 0, color: "bg-violet-500" },
    { label: "Delivered", count: delivered.length, pct: orders.length ? delivered.length / orders.length * 100 : 0, color: "bg-emerald-500" },
    { label: "RTO",       count: rto.length,       pct: orders.length ? rto.length / orders.length * 100 : 0,       color: "bg-rose-400" },
  ];

  const recent = orders.slice(0, 8);

  if (loading) return <div className="p-8 text-sm text-gray-400">Loading…</div>;

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Overview</h1>
          <p className="text-xs text-gray-400 mt-0.5">Based on last {orders.length} orders</p>
        </div>
        <Link href="/dashboard/orders" className="text-xs font-medium text-brand-600 hover:text-brand-800">
          All orders →
        </Link>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiTile label="Total GMV"          value={fmtCompact(totalGmv)}    sub={`${orders.length} orders total`}                           accent="text-blue-600" />
        <KpiTile label="Delivered GMV"      value={fmtCompact(deliveredGmv)} sub={`${delivered.length} orders delivered`}                   accent="text-emerald-600" />
        <KpiTile label="RTO Rate"           value={`${rtoRate.toFixed(1)}%`} sub={`${rto.length} of ${shipped.length} shipped`}             accent={rtoRate > 25 ? "text-rose-600" : rtoRate > 15 ? "text-amber-600" : "text-emerald-600"} />
        <KpiTile label="D-ROAS"             value={roas != null ? roas.toFixed(2) + "x" : "—"}
                                            sub={adStats ? `₹${fmtCompact(adStats.totalSpend)} spent` : "connect ads"}                     accent={roas != null && roas >= 2 ? "text-emerald-600" : roas != null ? "text-amber-600" : "text-gray-400"} />
        <KpiTile label="Avg Order Value"    value={fmtCompact(aov)}         sub="AOV across all orders"                                     accent="text-violet-600" />
        <KpiTile label="COD Share"          value={`${orders.length > 0 ? Math.round(codCount / orders.length * 100) : 0}%`}
                                            sub={`${codCount} COD · ${prepaidCount} Prepaid`}                                               accent="text-amber-600" />
        <KpiTile label="Platform Fee (est.)"value={fmtCompact(feeTotal)}    sub={`${fmtCompact(feeBase)} + ₹${Math.round(feeTax).toLocaleString("en-IN")} GST`} accent="text-gray-600" />
      </div>

      {/* Sparkline + Funnel */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">

        <div className="md:col-span-3 rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">GMV — last 7 days</p>
          <svg viewBox="0 0 160 36" className="w-full h-16" preserveAspectRatio="none">
            <defs>
              <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#sg)" />
            <path d={line} fill="none" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="flex justify-between mt-1 text-[10px] text-gray-400">
            {["6d ago","5d","4d","3d","2d","1d","Today"].map((l) => <span key={l}>{l}</span>)}
          </div>
        </div>

        <div className="md:col-span-2 rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-4">Order funnel</p>
          <div className="space-y-3">
            {funnelStages.map((s) => (
              <div key={s.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-600">{s.label}</span>
                  <span className="font-semibold tabular-nums">{s.count} <span className="font-normal text-gray-400">({s.pct.toFixed(0)}%)</span></span>
                </div>
                <div className="h-1.5 rounded-full bg-gray-100">
                  <div className={`h-1.5 rounded-full ${s.color} transition-all duration-500`} style={{ width: `${Math.max(s.pct, s.count > 0 ? 2 : 0)}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* COD vs Prepaid pill */}
          {orders.length > 0 && (
            <div className="mt-5 pt-4 border-t border-gray-50">
              <p className="text-[10px] text-gray-400 mb-1.5">Payment split</p>
              <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex">
                <div className="h-full bg-amber-400" style={{ width: `${codCount / orders.length * 100}%` }} />
                <div className="h-full bg-emerald-400" style={{ width: `${prepaidCount / orders.length * 100}%` }} />
              </div>
              <div className="flex gap-3 mt-1 text-[10px] text-gray-500">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />COD {Math.round(codCount / orders.length * 100)}%</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />Prepaid {Math.round(prepaidCount / orders.length * 100)}%</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent orders */}
      <div className="rounded-xl border border-gray-100 bg-white shadow-sm overflow-hidden">
        <div className="border-b px-6 py-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700">Recent orders</h2>
          <Link href="/dashboard/orders" className="text-xs text-brand-600 hover:text-brand-800">See all</Link>
        </div>
        <table className="w-full text-sm">
          <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-2.5 text-left">Order</th>
              <th className="px-5 py-2.5 text-left">Customer</th>
              <th className="px-5 py-2.5 text-left hidden md:table-cell">Status</th>
              <th className="px-5 py-2.5 text-left hidden lg:table-cell">RTO Risk</th>
              <th className="px-5 py-2.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {recent.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-gray-400">No orders yet</td></tr>
            ) : recent.map((o) => (
              <tr key={o.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-5 py-3">
                  <Link href={`/dashboard/orders/${o.id}`} className="font-semibold text-brand-600 hover:text-brand-800">
                    {o.orderNumber}
                  </Link>
                  <p className="text-xs text-gray-400">{new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
                </td>
                <td className="px-5 py-3">
                  <p className="font-medium text-gray-900">{o.shippingName}</p>
                  <p className="text-xs text-gray-400">{o.shippingPhone}</p>
                </td>
                <td className="px-5 py-3 hidden md:table-cell"><OrderStatusBadge status={o.status} /></td>
                <td className="px-5 py-3 hidden lg:table-cell"><RtoRiskBadge risk={o.rtoRisk} /></td>
                <td className="px-5 py-3 text-right tabular-nums">
                  <p className="font-semibold">{fmt(Number(o.total))}</p>
                  <p className="text-xs text-gray-400">{o.paymentMode}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function KpiTile({ label, value, sub, accent }: { label: string; value: string; sub: string; accent: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${accent}`}>{value}</p>
      <p className="mt-0.5 text-xs text-gray-400">{sub}</p>
    </div>
  );
}

function OrderStatusBadge({ status }: { status: string }) {
  const s: Record<string, string> = {
    PENDING: "bg-yellow-50 text-yellow-700", CONFIRMED: "bg-blue-50 text-blue-700",
    PROCESSING: "bg-violet-50 text-violet-700", DELIVERED: "bg-emerald-50 text-emerald-700",
    CANCELLED: "bg-gray-100 text-gray-500", RTO_INITIATED: "bg-orange-50 text-orange-700",
    RTO_DELIVERED: "bg-rose-50 text-rose-600", SHIPPED: "bg-indigo-50 text-indigo-700",
  };
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${s[status] ?? "bg-gray-100 text-gray-500"}`}>{status.replace(/_/g, " ")}</span>;
}

function RtoRiskBadge({ risk }: { risk: string }) {
  const s = risk === "LOW" ? "bg-emerald-50 text-emerald-700" : risk === "HIGH" ? "bg-rose-50 text-rose-700" : "bg-yellow-50 text-yellow-700";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${s}`}>{risk ?? "—"}</span>;
}
