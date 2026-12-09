import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

export default async function AdminOrdersPage() {
  const token = cookies().get("admin_token")?.value ?? "";
  let orders: any[] = [];
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: { orders: any[] } }>("/orders?limit=50", token);
    orders = res.data.orders ?? [];
  } catch (e) {
    err = (e as Error).message;
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">All Orders</h1>
      <p className="text-gray-500 text-sm mb-6">Platform-wide order view</p>

      {err && <p className="text-red-600 bg-red-50 px-4 py-3 rounded-lg text-sm mb-4">{err}</p>}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              {["Order ID", "Store", "Customer", "Amount", "Status", "Date"].map(h => (
                <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {orders.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No orders yet</td></tr>
            ) : orders.map((o: any) => (
              <tr key={o.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs text-gray-600">{o.id.slice(0, 8)}…</td>
                <td className="px-4 py-3 text-gray-700">{o.store?.name ?? "—"}</td>
                <td className="px-4 py-3 text-gray-700">{o.customerName ?? "—"}</td>
                <td className="px-4 py-3 font-medium">₹{Number(o.totalAmount ?? 0).toLocaleString("en-IN")}</td>
                <td className="px-4 py-3"><span className="px-2 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-700">{o.status}</span></td>
                <td className="px-4 py-3 text-gray-500">{new Date(o.createdAt).toLocaleDateString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
