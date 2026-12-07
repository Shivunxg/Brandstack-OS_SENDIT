"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

type Order = {
  id: string; orderNumber: string; status: string;
  shippingName: string; shippingPhone: string; shippingPincode: string;
  total: string | number; paymentMode: string; rtoRisk: string;
  createdAt: string;
  shipment?: { awb: string; status: string; courier: string };
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;

    const params = new URLSearchParams();
    if (status) params.set("status", status);

    fetch(`${API}/orders?${params}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setOrders(d.data?.orders ?? []))
      .finally(() => setLoading(false));
  }, [status]);

  const STATUSES = ["", "PENDING", "CONFIRMED", "PROCESSING", "DELIVERED", "CANCELLED", "RTO_INITIATED"];

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900">Orders</h1>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s || "All statuses"}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Loading orders…</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3 text-left">Order</th>
                <th className="px-6 py-3 text-left">Customer</th>
                <th className="px-6 py-3 text-left">AWB</th>
                <th className="px-6 py-3 text-left">RTO Risk</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-gray-50">
                  <td className="px-6 py-3">
                    <p className="font-medium text-brand-600">{o.orderNumber}</p>
                    <p className="text-xs text-gray-400">{new Date(o.createdAt).toLocaleDateString("en-IN")}</p>
                  </td>
                  <td className="px-6 py-3">
                    <p className="text-gray-900">{o.shippingName}</p>
                    <p className="text-xs text-gray-400">{o.shippingPhone}</p>
                  </td>
                  <td className="px-6 py-3 text-xs font-mono text-gray-600">
                    {o.shipment?.awb ?? "—"}
                  </td>
                  <td className="px-6 py-3">
                    <RtoRiskBadge risk={o.rtoRisk} />
                  </td>
                  <td className="px-6 py-3">
                    <span className="text-xs text-gray-600">{o.status.replace(/_/g, " ")}</span>
                  </td>
                  <td className="px-6 py-3 text-right font-medium tabular-nums">
                    <p>₹{Number(o.total).toLocaleString("en-IN")}</p>
                    <p className="text-xs text-gray-400">{o.paymentMode}</p>
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr><td colSpan={6} className="px-6 py-8 text-center text-sm text-gray-400">No orders found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RtoRiskBadge({ risk }: { risk: string }) {
  const style =
    risk === "LOW"    ? "bg-green-50 text-green-700" :
    risk === "MEDIUM" ? "bg-yellow-50 text-yellow-700" :
    risk === "HIGH"   ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-500";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>
      {risk ?? "—"}
    </span>
  );
}
