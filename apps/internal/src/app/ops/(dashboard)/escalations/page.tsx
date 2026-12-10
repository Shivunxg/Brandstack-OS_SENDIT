import { cookies } from "next/headers";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

type EscOrder = {
  id: string;
  orderNumber: string;
  status: string;
  total: number;
  createdAt: string;
  store: { name: string };
  customer: { phone: string; name: string | null; rtoCount: number; orderCount: number };
  shipment: { status: string; awb: string; courier: string | null } | null;
};

async function apiFetch<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

const RISK_COLOR: Record<string, string> = {
  HIGH_RTO:    "bg-red-100 text-red-700 border-red-200",
  MULTIPLE_NDR:"bg-orange-100 text-orange-700 border-orange-200",
  COD:         "bg-amber-100 text-amber-700 border-amber-200",
};

function riskTag(order: EscOrder) {
  if (order.customer.rtoCount >= 2) return "HIGH_RTO";
  if (order.shipment?.status === "NDR")  return "MULTIPLE_NDR";
  return "COD";
}

export default async function OpsEscalationsPage() {
  const token = cookies().get("ops_token")?.value ?? "";
  let orders: EscOrder[] = [];
  let error = "";
  try {
    const r = await apiFetch<{ ok: boolean; data: { orders: EscOrder[] } }>(
      "/ops/escalations", token
    );
    orders = r.data?.orders ?? [];
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load";
  }

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white mb-0.5">Escalations</h1>
        <p className="text-slate-400 text-sm">High-RTO customers and stalled shipments requiring manual follow-up</p>
      </div>

      {error ? (
        <div className="bg-red-900/30 border border-red-700 rounded-xl p-5 text-red-300 text-sm">{error}</div>
      ) : orders.length === 0 ? (
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-10 text-center text-slate-500 text-sm">
          No escalations — all clear.
        </div>
      ) : (
        <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead className="bg-slate-700/60 border-b border-slate-700">
                <tr>
                  {["Order", "Store", "Customer", "Shipment", "Risk", ""].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {orders.map((o) => {
                  const risk = riskTag(o);
                  return (
                    <tr key={o.id} className="hover:bg-slate-700/30 transition-colors">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-white font-mono text-xs">{o.orderNumber}</p>
                        <p className="text-slate-400 text-xs mt-0.5">
                          ₹{Number(o.total).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-300 text-xs">{o.store.name}</td>
                      <td className="px-4 py-3.5">
                        <p className="text-white text-xs font-medium">{o.customer.name ?? o.customer.phone}</p>
                        <p className="text-slate-400 text-xs mt-0.5 font-mono">{o.customer.phone}</p>
                        <p className="text-slate-500 text-[11px] mt-0.5">
                          {o.customer.orderCount} orders · {o.customer.rtoCount} RTO
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {o.shipment ? (
                          <>
                            <p className="text-xs font-mono text-slate-300">{o.shipment.awb}</p>
                            <p className="text-slate-400 text-[11px] mt-0.5">
                              {o.shipment.courier ?? "—"} · {o.shipment.status}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-500 text-xs">No shipment</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          RISK_COLOR[risk] ?? "bg-slate-700 text-slate-300 border-slate-600"
                        }`}>
                          {risk.replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <a
                          href={`/dashboard/orders/${o.id}`}
                          className="text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors"
                        >
                          View →
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
