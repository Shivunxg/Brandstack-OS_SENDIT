"use client";
import { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type NdrShipment = {
  id: string;
  awb: string | null;
  courier: string | null;
  updatedAt: string;
  order: {
    id: string;
    orderNumber: string;
    shippingName: string;
    shippingPhone: string;
    total: number;
  };
  ndrEvents: {
    id: string;
    reason: string;
    attempt: number;
    createdAt: string;
  }[];
};

const REASON_LABEL: Record<string, string> = {
  customer_unavailable: "Customer unavailable",
  wrong_address:        "Wrong address",
  refused:              "Refused delivery",
  not_found:            "Address not found",
  unspecified:          "Unspecified",
};

function fmt(n: number) {
  return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export default function NdrPage() {
  const [shipments, setShipments] = useState<NdrShipment[]>([]);
  const [loading, setLoading]     = useState(true);
  const [sending, setSending]     = useState<string | null>(null);
  const [toast, setToast]         = useState<{ ok: boolean; text: string } | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 4000);
  };

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    fetch(`${API}/orders/ndr`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setShipments(d.data ?? []))
      .catch(() => showToast(false, "Failed to load NDR orders"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function sendRescueWa(shipment: NdrShipment) {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setSending(shipment.id);
    try {
      const attempt = shipment.ndrEvents[0]?.attempt ?? 1;
      const res = await fetch(`${API}/whatsapp/send/ndr-rescue`, {
        method:  "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ shipmentId: shipment.id, attempt }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Failed to send");
      showToast(true, `Rescue message sent to ${shipment.order.shippingName}`);
    } catch (e) {
      showToast(false, (e as Error).message);
    } finally {
      setSending(null);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${toast.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"}`}>
          {toast.ok
            ? <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6 9 17l-5-5"/></svg>
            : <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          }
          {toast.text}
        </div>
      )}

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">NDR — Failed Deliveries</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Orders with failed delivery attempts. Send a rescue WhatsApp to rescue the delivery.
            </p>
          </div>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            Refresh
          </button>
        </div>

        {/* Summary */}
        {!loading && shipments.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <svg className="h-4 w-4 text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <p className="text-sm font-semibold text-amber-800">
              {shipments.length} shipment{shipments.length !== 1 ? "s" : ""} with failed delivery — act quickly to avoid RTO
            </p>
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />)}
            </div>
          ) : shipments.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center">
                <svg className="h-7 w-7 text-green-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                  <polyline points="22 4 12 14.01 9 11.01"/>
                </svg>
              </div>
              <p className="text-sm font-semibold text-gray-700">No NDR orders</p>
              <p className="text-xs text-gray-400">All deliveries are on track</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[700px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    {["Order", "Customer", "AWB / Courier", "Failure Reason", "Attempt", "Value", "Action"].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {shipments.map((s) => {
                    const ev = s.ndrEvents[0];
                    return (
                      <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-gray-900 font-mono text-xs">{s.order.orderNumber}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            {new Date(s.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-gray-800">{s.order.shippingName}</p>
                          <p className="text-xs text-gray-400 font-mono">{s.order.shippingPhone}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-mono text-xs text-gray-700">{s.awb ?? "—"}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">{s.courier ?? "—"}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                            {REASON_LABEL[ev?.reason ?? ""] ?? (ev?.reason ?? "Unknown")}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-sm font-semibold text-gray-700 tabular-nums">
                          #{ev?.attempt ?? 1}
                        </td>
                        <td className="px-5 py-3.5 text-sm font-semibold text-gray-900 tabular-nums">
                          {fmt(s.order.total)}
                        </td>
                        <td className="px-5 py-3.5">
                          <button
                            disabled={sending === s.id}
                            onClick={() => sendRescueWa(s)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60 transition-colors"
                          >
                            {sending === s.id ? (
                              <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                              </svg>
                            ) : (
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="m22 2-7 20-4-9-9-4 20-7z"/>
                              </svg>
                            )}
                            {sending === s.id ? "Sending…" : "Rescue WA"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
