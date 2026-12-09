import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

interface Metrics {
  totalSellers: number;
  activeSellers: number;
  pendingKyc: number;
  totalOrders: number;
  deliveredOrders: number;
  deliveryRate: number;
  totalRevenue: string;
  totalFees: string;
}

function fmt(n: string | number) {
  return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export default async function OverviewPage() {
  const token = cookies().get("admin_token")?.value ?? "";
  let metrics: Metrics | null = null;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: Metrics }>("/admin/metrics", token);
    metrics = res.data;
  } catch (e) {
    err = (e as Error).message;
  }

  const kpis = metrics
    ? [
        { label: "Total Sellers",    value: metrics.totalSellers.toLocaleString(), sub: `${metrics.activeSellers} live stores` },
        { label: "Pending KYC",      value: metrics.pendingKyc.toLocaleString(),   sub: "Awaiting review", urgent: metrics.pendingKyc > 0 },
        { label: "Total Orders",     value: metrics.totalOrders.toLocaleString(),  sub: `${metrics.deliveryRate}% delivery rate` },
        { label: "Platform Revenue", value: fmt(metrics.totalRevenue),             sub: `${fmt(metrics.totalFees)} in fees` },
      ]
    : [];

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Platform Overview</h1>
        <p className="text-sm text-gray-500 mt-1">Live metrics across all BrandStack sellers.</p>
      </div>

      {err && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
          Could not load metrics: {err}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
        {kpis.map(({ label, value, sub, urgent }) => (
          <div
            key={label}
            className={`bg-white rounded-xl border p-5 shadow-sm ${
              urgent ? "border-amber-400 ring-1 ring-amber-200" : "border-gray-200"
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">{label}</p>
            <p className={`text-2xl font-bold mt-2 ${urgent ? "text-amber-600" : "text-gray-900"}`}>
              {value}
            </p>
            <p className="text-xs text-gray-400 mt-1">{sub}</p>
          </div>
        ))}
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { href: "/admin/sellers?kycStatus=SUBMITTED", label: "Review KYC queue", icon: "verified_user", color: "amber" },
          { href: "/admin/orders",                       label: "All orders",        icon: "shopping_bag",  color: "blue"  },
          { href: "/admin/billing",                      label: "Platform fees",     icon: "receipt_long",  color: "green" },
        ].map(({ href, label, icon, color }) => (
          <a
            key={href}
            href={href}
            className={`flex items-center gap-3 p-4 bg-white border border-gray-200 rounded-xl shadow-sm hover:shadow transition-shadow group`}
          >
            <div className={`w-10 h-10 rounded-lg bg-${color}-100 text-${color}-700 flex items-center justify-center`}>
              <span className="material-symbols-outlined">{icon}</span>
            </div>
            <span className="text-sm font-semibold text-gray-700 group-hover:text-gray-900">{label}</span>
            <span className="ml-auto material-symbols-outlined text-gray-300 text-sm">arrow_forward</span>
          </a>
        ))}
      </div>
    </div>
  );
}
