"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

type Metric = { label: string; value: string; sub?: string };

export default function DashboardPage() {
  const router = useRouter();
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) { router.push("/login"); return; }

    async function load() {
      try {
        const [ordersRes] = await Promise.all([
          fetch(`${API}/orders?limit=10`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (ordersRes.status === 401) { router.push("/login"); return; }

        const ordersData = ordersRes.ok ? await ordersRes.json() : { data: { orders: [] } };
        const orders: Order[] = ordersData.data?.orders ?? [];
        setRecentOrders(orders);

        // Build summary metrics
        const gmv = orders.reduce((s: number, o: Order) => s + Number(o.total), 0);
        const cod = orders.filter((o) => o.paymentMode === "COD").length;
        setMetrics([
          { label: "Total GMV",    value: `₹${gmv.toLocaleString("en-IN")}`,  sub: "last 10 orders" },
          { label: "Orders",       value: orders.length.toString(),            sub: "recent" },
          { label: "COD orders",   value: cod.toString(),                      sub: `${orders.length > 0 ? Math.round(cod / orders.length * 100) : 0}% of orders` },
        ]);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-gray-400">
        Loading…
      </div>
    );
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">Overview</h1>

      {/* Metric cards */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.label} className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{m.label}</p>
            <p className="mt-2 text-3xl font-bold text-gray-900 tabular-nums">{m.value}</p>
            {m.sub && <p className="mt-1 text-xs text-gray-400">{m.sub}</p>}
          </div>
        ))}
      </div>

      {/* Recent orders */}
      <div className="rounded-xl border border-gray-100 bg-white shadow-sm">
        <div className="border-b px-6 py-4">
          <h2 className="text-sm font-semibold text-gray-700">Recent Orders</h2>
        </div>
        {recentOrders.length === 0 ? (
          <div className="px-6 py-8 text-sm text-gray-400">No orders yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3 text-left">Order</th>
                <th className="px-6 py-3 text-left">Customer</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {recentOrders.map((order) => (
                <tr key={order.id} className="hover:bg-gray-50">
                  <td className="px-6 py-3 font-medium text-brand-600">{order.orderNumber}</td>
                  <td className="px-6 py-3 text-gray-600">{order.shippingName}</td>
                  <td className="px-6 py-3">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-6 py-3 text-right font-medium tabular-nums">
                    ₹{Number(order.total).toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PENDING:    "bg-yellow-50 text-yellow-700",
    CONFIRMED:  "bg-blue-50 text-blue-700",
    PROCESSING: "bg-purple-50 text-purple-700",
    DELIVERED:  "bg-green-50 text-green-700",
    CANCELLED:  "bg-red-50 text-red-700",
    RTO_INITIATED: "bg-orange-50 text-orange-700",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? "bg-gray-100 text-gray-600"}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  shippingName: string;
  total: string | number;
  paymentMode: string;
};
