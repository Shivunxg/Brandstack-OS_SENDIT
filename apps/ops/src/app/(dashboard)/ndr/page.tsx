import { cookies } from "next/headers";
import { apiFetch } from "@/lib/api";

interface NdrEvent {
  id: string;
  reason: string;
  attempt: number;
  courierNote: string | null;
}

interface Shipment {
  id: string;
  awb: string | null;
  courier: string | null;
  updatedAt: string;
  order: {
    orderNumber: string;
    total: string;
    paymentMode: string;
    rtoRisk: string;
    shippingName: string;
    shippingPhone: string;
    shippingCity: string;
    shippingState: string;
    shippingPincode: string;
    store: { slug: string; name: string };
  };
  ndrEvents: NdrEvent[];
}

const riskColor: Record<string, string> = {
  LOW:    "bg-green-100 text-green-700",
  MEDIUM: "bg-amber-100 text-amber-700",
  HIGH:   "bg-red-100 text-red-700",
};

export default async function NdrPage() {
  const token = cookies().get("ops_token")?.value ?? "";
  let shipments: Shipment[] = [];
  let total = 0;
  let err = "";

  try {
    const res = await apiFetch<{ ok: boolean; data: { shipments: Shipment[]; total: number } }>(
      "/ops/ndr",
      token
    );
    shipments = res.data.shipments;
    total = res.data.total;
  } catch (e) {
    err = (e as Error).message;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">NDR Queue</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {total} shipment{total !== 1 ? "s" : ""} in non-delivery report status.
        </p>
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
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">AWB</th>
              <th className="px-4 py-3">NDR Reason</th>
              <th className="px-4 py-3">Attempts</th>
              <th className="px-4 py-3">RTO Risk</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shipments.map((s) => {
              const ndr = s.ndrEvents[0];
              return (
                <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-gray-700">
                    {s.order.orderNumber}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{s.order.store.name}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{s.order.shippingName}</div>
                    <div className="text-xs text-gray-400">{s.order.shippingCity}, {s.order.shippingPincode}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{s.awb ?? "—"}</td>
                  <td className="px-4 py-3">
                    {ndr ? (
                      <span className="px-2 py-0.5 bg-orange-100 text-orange-700 rounded text-xs font-medium">
                        {ndr.reason.replace(/_/g, " ")}
                      </span>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold">{ndr?.attempt ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${riskColor[s.order.rtoRisk] ?? ""}`}>
                      {s.order.rtoRisk}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">{s.order.paymentMode}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">
                    {new Date(s.updatedAt).toLocaleDateString("en-IN")}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <button
                        className="px-2 py-1 text-xs bg-green-100 text-green-700 rounded font-medium hover:bg-green-200"
                        title="Reschedule"
                      >
                        Reschedule
                      </button>
                      <button
                        className="px-2 py-1 text-xs bg-red-100 text-red-700 rounded font-medium hover:bg-red-200"
                        title="Initiate RTO"
                      >
                        RTO
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {shipments.length === 0 && !err && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-gray-400">
                  No NDR shipments.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
