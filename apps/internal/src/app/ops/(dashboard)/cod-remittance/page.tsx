import { cookies } from "next/headers";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

type CodShipment = {
  id: string;
  awb: string;
  courier: string | null;
  codAmount: number;
  codRemitted: boolean;
  deliveredAt: string | null;
  order: {
    orderNumber: string;
    total: number;
    store: { name: string };
    customer: { name: string | null; phone: string };
  };
};

async function apiFetch<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function fmtDate(s: string | null) {
  if (!s) return "—";
  return new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default async function OpsCodRemittancePage() {
  const token = cookies().get("ops_token")?.value ?? "";
  let shipments: CodShipment[] = [];
  let pendingCount = 0;
  let pendingTotal = 0;
  let error = "";
  try {
    const r = await apiFetch<{
      ok: boolean;
      data: { shipments: CodShipment[]; pendingCount: number; pendingTotal: number };
    }>("/ops/cod-remittance", token);
    shipments = r.data?.shipments ?? [];
    pendingCount = r.data?.pendingCount ?? 0;
    pendingTotal = r.data?.pendingTotal ?? 0;
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load";
  }

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white mb-0.5">COD Remittance</h1>
        <p className="text-slate-400 text-sm">Track courier COD settlements — delivered but unremitted cash</p>
      </div>

      {error ? (
        <div className="bg-red-900/30 border border-red-700 rounded-xl p-5 text-red-300 text-sm">{error}</div>
      ) : (
        <>
          {/* Summary tiles */}
          <div className="grid grid-cols-2 gap-4 mb-6 sm:grid-cols-2 max-w-sm">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
              <p className="text-slate-400 text-xs font-semibold uppercase tracking-wide mb-1">Pending</p>
              <p className="text-2xl font-bold text-white tabular-nums">{pendingCount}</p>
              <p className="text-slate-400 text-xs mt-0.5">shipments</p>
            </div>
            <div className="bg-slate-800 border border-amber-700/40 rounded-xl p-4">
              <p className="text-slate-400 text-xs font-semibold uppercase tracking-wide mb-1">Pending COD</p>
              <p className="text-2xl font-bold text-amber-400 tabular-nums">{fmt(pendingTotal)}</p>
              <p className="text-slate-400 text-xs mt-0.5">unremitted</p>
            </div>
          </div>

          {shipments.length === 0 ? (
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-10 text-center text-slate-500 text-sm">
              No pending COD remittances.
            </div>
          ) : (
            <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead className="bg-slate-700/60 border-b border-slate-700">
                    <tr>
                      {["AWB / Courier", "Order", "Store", "Customer", "COD Amount", "Delivered", "Status"].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-400">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {shipments.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-700/30 transition-colors">
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-xs text-slate-200">{s.awb}</p>
                          <p className="text-slate-400 text-[11px] mt-0.5">{s.courier ?? "—"}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-xs text-white">{s.order.orderNumber}</p>
                          <p className="text-slate-400 text-[11px] mt-0.5">{fmt(s.order.total)}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-300">{s.order.store.name}</td>
                        <td className="px-4 py-3.5">
                          <p className="text-xs text-white">{s.order.customer.name ?? "—"}</p>
                          <p className="font-mono text-[11px] text-slate-400 mt-0.5">{s.order.customer.phone}</p>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-amber-300 tabular-nums text-sm">
                          {fmt(Number(s.codAmount))}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-300 tabular-nums">
                          {fmtDate(s.deliveredAt)}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            s.codRemitted
                              ? "bg-green-900/40 text-green-400 border-green-700"
                              : "bg-amber-900/40 text-amber-300 border-amber-700"
                          }`}>
                            {s.codRemitted ? "Remitted" : "Pending"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
