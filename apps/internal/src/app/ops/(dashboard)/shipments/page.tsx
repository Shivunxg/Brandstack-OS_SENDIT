import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

interface Shipment {
  id: string;
  awb: string | null;
  courier: string | null;
  status: string;
  shippingCost: string | null;
  codAmount: string | null;
  codCollected: boolean;
  codRemitted: boolean;
  createdAt: string;
  order: {
    orderNumber: string;
    total: string;
    paymentMode: string;
    rtoRisk: string;
    store: { slug: string; name: string };
  };
}

const statusColor: Record<string, string> = {
  PENDING:          "bg-gray-100 text-gray-600",
  LABEL_CREATED:    "bg-blue-100 text-blue-700",
  PICKED_UP:        "bg-indigo-100 text-indigo-700",
  IN_TRANSIT:       "bg-purple-100 text-purple-700",
  OUT_FOR_DELIVERY: "bg-amber-100 text-amber-700",
  DELIVERED:        "bg-green-100 text-green-700",
  NDR:              "bg-orange-100 text-orange-700",
  RTO_INITIATED:    "bg-red-100 text-red-600",
  RTO_IN_TRANSIT:   "bg-red-100 text-red-700",
  RTO_DELIVERED:    "bg-red-200 text-red-800",
};

export default async function ShipmentsPage({
  searchParams,
}: {
  searchParams: { status?: string; courier?: string };
}) {
  const token = cookies().get("ops_token")?.value ?? "";
  const qs = new URLSearchParams();
  if (searchParams.status) qs.set("status", searchParams.status);
  if (searchParams.courier) qs.set("courier", searchParams.courier);

  let shipments: Shipment[] = [];
  let total = 0;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: { shipments: Shipment[]; total: number } }>(
      `/ops/shipments?${qs}`,
      token
    );
    shipments = res.data.shipments;
    total = res.data.total;
  } catch (e) {
    err = (e as Error).message;
  }

  const statuses = ["NDR", "RTO_INITIATED", "OUT_FOR_DELIVERY", "DELIVERED"];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Shipments</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total.toLocaleString()} total</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {statuses.map((s) => (
            <a
              key={s}
              href={`/shipments?status=${s}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                searchParams.status === s
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
              }`}
            >
              {s.replace(/_/g, " ")}
            </a>
          ))}
          <a
            href="/ops/shipments"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-gray-600 border border-gray-200 hover:border-gray-400"
          >
            All
          </a>
        </div>
      </div>

      {err && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
          {err}
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Store</th>
              <th className="px-4 py-3">AWB</th>
              <th className="px-4 py-3">Courier</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">COD Amt</th>
              <th className="px-4 py-3">COD Remitted</th>
              <th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shipments.map((s) => (
              <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 font-mono text-xs font-semibold text-gray-700">
                  {s.order.orderNumber}
                </td>
                <td className="px-4 py-3 text-gray-600">{s.order.store.name}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{s.awb ?? "—"}</td>
                <td className="px-4 py-3 text-xs capitalize text-gray-600">
                  {s.courier ?? "—"}
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusColor[s.status] ?? "bg-gray-100 text-gray-600"}`}>
                    {s.status.replace(/_/g, " ")}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">{s.order.paymentMode}</span>
                </td>
                <td className="px-4 py-3 font-mono text-xs">
                  {s.codAmount ? `₹${Number(s.codAmount).toLocaleString("en-IN")}` : "—"}
                </td>
                <td className="px-4 py-3">
                  {s.order.paymentMode === "COD" ? (
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${s.codRemitted ? "bg-green-100 text-green-700" : "bg-orange-100 text-orange-700"}`}>
                      {s.codRemitted ? "Yes" : "Pending"}
                    </span>
                  ) : "—"}
                </td>
                <td className="px-4 py-3 text-xs text-gray-400">
                  {new Date(s.createdAt).toLocaleDateString("en-IN")}
                </td>
              </tr>
            ))}
            {shipments.length === 0 && !err && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-gray-400">
                  No shipments found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
