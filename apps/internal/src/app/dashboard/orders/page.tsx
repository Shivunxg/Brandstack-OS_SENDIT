"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { ManualOrderModal } from "./ManualOrderModal";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

const STATUS_CHIPS = [
  { label: "All",       value: "" },
  { label: "Pending",   value: "PENDING" },
  { label: "Confirmed", value: "CONFIRMED" },
  { label: "Shipped",   value: "SHIPPED" },
  { label: "Delivered", value: "DELIVERED" },
  { label: "Cancelled", value: "CANCELLED" },
  { label: "RTO",       value: "RTO_INITIATED" },
];

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMode: string;
  rtoRisk: string;
  total: string | number;
  shippingName: string;
  shippingPhone: string;
  shippingPincode: string;
  shippingCity: string;
  shippingState: string;
  source?: string;
  createdAt: string;
  items?: { title: string; quantity: number; variantTitle?: string | null }[];
  shipment?: { awb: string | null; status: string; courier: string | null } | null;
};

const COURIERS: Record<string, string> = {
  delhivery: "Delhivery", xpressbees: "Xpressbees",
  ecom: "Ecom Express", shadowfax: "Shadowfax", sendit_fleet: "Sendit Fleet",
};

const STATUS_STYLES: Record<string, string> = {
  PENDING:       "bg-yellow-50  text-yellow-700  border-yellow-200",
  CONFIRMED:     "bg-blue-50    text-blue-700    border-blue-200",
  PROCESSING:    "bg-violet-50  text-violet-700  border-violet-200",
  SHIPPED:       "bg-indigo-50  text-indigo-700  border-indigo-200",
  DELIVERED:     "bg-green-50   text-green-700   border-green-200",
  CANCELLED:     "bg-gray-100   text-gray-500    border-gray-200",
  RTO_INITIATED: "bg-orange-50  text-orange-700  border-orange-200",
  RTO_DELIVERED: "bg-rose-50    text-rose-600    border-rose-200",
};

const SOURCE_STYLES: Record<string, { label: string; cls: string }> = {
  instagram_dm: { label: "Instagram", cls: "bg-pink-50  text-pink-600  border-pink-200" },
  whatsapp:     { label: "WhatsApp",  cls: "bg-green-50 text-green-700 border-green-200" },
  manual:       { label: "Manual",    cls: "bg-gray-100 text-gray-500  border-gray-200" },
  swiftship:    { label: "SwiftShip", cls: "bg-violet-50 text-violet-700 border-violet-200" },
};

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) +
    " " + d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export default function OrdersPage() {
  const [orders, setOrders]           = useState<Order[]>([]);
  const [total, setTotal]             = useState(0);
  const [status, setStatus]           = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [q, setQ]                     = useState("");
  const [debouncedQ, setDebouncedQ]   = useState("");
  const [page, setPage]               = useState(1);
  const [loading, setLoading]         = useState(true);
  const [shipping, setShipping]       = useState<{ orderId: string; orderNumber: string; courier: string } | null>(null);
  const [shipSaving, setShipSaving]   = useState(false);
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [exporting, setExporting]     = useState(false);
  const [updating, setUpdating]       = useState<Set<string>>(new Set());
  const [toast, setToast]             = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimer                    = useRef<ReturnType<typeof setTimeout>>();
  const LIMIT = 25;

  const showToast = useCallback((ok: boolean, text: string) => {
    clearTimeout(toastTimer.current);
    setToast({ ok, text });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  async function exportForSwiftShip() {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setExporting(true);
    try {
      const res = await fetch(`${API}/orders/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { showToast(false, "Export failed"); return; }
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href = url;
      a.download = `swiftship-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast(false, "Export failed");
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (status)      params.set("status", status);
    if (paymentMode) params.set("paymentMode", paymentMode);
    fetch(`${API}/orders?${params}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { setOrders(d.data?.orders ?? []); setTotal(d.data?.total ?? 0); })
      .finally(() => setLoading(false));
  }, [status, paymentMode, page]);

  useEffect(() => { load(); }, [load]);

  const visible = debouncedQ
    ? orders.filter((o) =>
        o.orderNumber.toLowerCase().includes(debouncedQ.toLowerCase()) ||
        o.shippingName.toLowerCase().includes(debouncedQ.toLowerCase()) ||
        o.shippingPhone.includes(debouncedQ)
      )
    : orders;

  async function updateStatus(orderId: string, newStatus: "SHIPPED" | "DELIVERED" | "CANCELLED") {
    const token = localStorage.getItem("bs_token");
    setUpdating((prev) => new Set(prev).add(orderId));
    try {
      const res = await fetch(`${API}/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json() as { ok?: boolean; error?: string };
      if (res.ok) {
        showToast(true, `Order marked ${newStatus.toLowerCase()}.`);
        load();
      } else {
        showToast(false, json.error ?? "Update failed");
      }
    } catch {
      showToast(false, "Network error");
    } finally {
      setUpdating((prev) => { const s = new Set(prev); s.delete(orderId); return s; });
    }
  }

  async function createShipment() {
    if (!shipping) return;
    const token = localStorage.getItem("bs_token");
    setShipSaving(true);
    try {
      const res = await fetch(`${API}/shipping/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ orderId: shipping.orderId, courier: shipping.courier }),
      });
      const json = await res.json() as { ok?: boolean; data?: { awb?: string }; error?: string };
      if (res.ok) {
        showToast(true, `Shipment created${json.data?.awb ? ` — AWB ${json.data.awb}` : ""}.`);
        setShipping(null);
        load();
      } else {
        showToast(false, json.error ?? "Shipment creation failed");
      }
    } catch {
      showToast(false, "Network error");
    } finally {
      setShipSaving(false);
    }
  }

  const totalPages = Math.ceil(total / LIMIT);
  const pageGmv    = visible.reduce((s, o) => s + Number(o.total), 0);
  const pendingCod = visible.filter((o) => o.status === "PENDING" && o.paymentMode === "COD").length;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
          toast.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"
        }`}>
          {toast.ok
            ? <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6 9 17l-5-5"/></svg>
            : <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          }
          {toast.text}
        </div>
      )}

      <div className="p-8 max-w-7xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {total} total
              {pageGmv > 0 && <> · {fmt(pageGmv)} shown</>}
              {pendingCod > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-amber-700 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {pendingCod} pending COD
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={exportForSwiftShip}
              disabled={exporting}
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              title="Download unshipped confirmed orders as CSV for SwiftShip bulk import"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              {exporting ? "Exporting…" : "Export for SwiftShip"}
            </button>
            <button
              onClick={() => setShowNewOrder(true)}
              className="flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              New Order
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="space-y-2.5">
          {/* Status chips */}
          <div className="flex flex-wrap gap-1.5">
            {STATUS_CHIPS.map((chip) => (
              <button
                key={chip.value}
                onClick={() => { setStatus(chip.value); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  status === chip.value
                    ? "bg-gray-900 text-white border-gray-900"
                    : "bg-white text-gray-500 border-gray-200 hover:border-gray-400"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Payment mode + search */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1.5 bg-white rounded-lg border border-gray-200 p-1">
              {(["", "COD", "PREPAID"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => { setPaymentMode(m); setPage(1); }}
                  className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
                    paymentMode === m
                      ? "bg-brand-500 text-white"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {m === "" ? "All modes" : m}
                </button>
              ))}
            </div>

            <div className="ml-auto flex items-center gap-2 bg-white rounded-lg border border-gray-200 px-3 py-1.5">
              <svg className="h-3.5 w-3.5 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                type="search"
                placeholder="Order #, name, phone…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="w-48 text-sm text-gray-700 placeholder-gray-400 focus:outline-none bg-transparent"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="py-20 text-center text-sm text-gray-400">Loading orders…</div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center mb-3">
                <svg className="h-5 w-5 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/>
                  <path d="M16 10a4 4 0 0 1-8 0"/>
                </svg>
              </div>
              <p className="text-sm font-medium text-gray-600">No orders found</p>
              <p className="text-xs text-gray-400 mt-1">Try adjusting your filters or create a new order</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[780px]">
                <thead className="border-b border-gray-100 bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Order</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Customer</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 hidden lg:table-cell">Items</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Shipment</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">RTO Risk</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Status</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Total</th>
                    <th className="px-5 py-3 w-28"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {visible.map((o) => (
                    <tr key={o.id} className="hover:bg-gray-50 transition-colors group">

                      {/* Order # */}
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/dashboard/orders/${o.id}`}
                          className="font-semibold text-brand-600 hover:text-brand-800 hover:underline"
                        >
                          {o.orderNumber}
                        </Link>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <p className="text-xs text-gray-400">{fmtDate(o.createdAt)}</p>
                          {o.source && o.source !== "storefront" && (
                            <span className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              (SOURCE_STYLES[o.source] ?? { cls: "bg-gray-100 text-gray-500 border-gray-200" }).cls
                            }`}>
                              {SOURCE_STYLES[o.source]?.label ?? o.source}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Customer */}
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-gray-900">{o.shippingName}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{o.shippingPhone} · {o.shippingCity}{o.shippingPincode ? ` ${o.shippingPincode}` : ""}</p>
                      </td>

                      {/* Items */}
                      <td className="px-5 py-3.5 hidden lg:table-cell">
                        {o.items?.length ? (
                          <p className="text-xs text-gray-600">
                            {o.items.slice(0, 2).map((i) => `${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ""} ×${i.quantity}`).join(", ")}
                            {o.items.length > 2 ? ` +${o.items.length - 2} more` : ""}
                          </p>
                        ) : <span className="text-xs text-gray-400">—</span>}
                      </td>

                      {/* Shipment */}
                      <td className="px-5 py-3.5">
                        {o.shipment?.awb ? (
                          <div>
                            <p className="text-xs font-mono text-gray-700 leading-tight">{o.shipment.awb}</p>
                            <p className="text-[10px] text-gray-400 mt-0.5">
                              {COURIERS[o.shipment.courier ?? ""] ?? o.shipment.courier ?? "—"}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>

                      {/* RTO Risk */}
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                          o.rtoRisk === "LOW"    ? "bg-green-50  text-green-700  border-green-200" :
                          o.rtoRisk === "HIGH"   ? "bg-rose-50   text-rose-700   border-rose-200" :
                                                   "bg-yellow-50 text-yellow-700 border-yellow-200"
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            o.rtoRisk === "LOW" ? "bg-green-500" : o.rtoRisk === "HIGH" ? "bg-rose-500" : "bg-yellow-500"
                          }`} />
                          {o.rtoRisk ?? "—"}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_STYLES[o.status] ?? "bg-gray-100 text-gray-500 border-gray-200"
                        }`}>
                          {o.status.replace(/_/g, " ")}
                        </span>
                      </td>

                      {/* Total */}
                      <td className="px-5 py-3.5 text-right">
                        <p className="font-semibold text-gray-900 tabular-nums">{fmt(Number(o.total))}</p>
                        <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          o.paymentMode === "COD" ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700"
                        }`}>
                          {o.paymentMode}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-3.5">
                        <OrderActions
                          order={o}
                          busy={updating.has(o.id)}
                          onShipSwiftShip={() => setShipping({ orderId: o.id, orderNumber: o.orderNumber, courier: "delhivery" })}
                          onUpdateStatus={updateStatus}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 bg-gray-50">
              <span className="text-xs text-gray-500">
                Page {page} of {totalPages} · {total} orders
              </span>
              <div className="flex gap-2">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 text-gray-600 hover:bg-white disabled:opacity-40 transition-colors">
                  ← Prev
                </button>
                <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 text-gray-600 hover:bg-white disabled:opacity-40 transition-colors">
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Order modal */}
      {showNewOrder && (
        <ManualOrderModal
          onClose={() => setShowNewOrder(false)}
          onSaved={() => { setShowNewOrder(false); load(); showToast(true, "Order created successfully."); }}
        />
      )}

      {/* Create shipment modal */}
      {shipping && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">Create Shipment</h2>
              <button onClick={() => setShipping(null)} className="text-gray-400 hover:text-gray-600">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <p className="text-sm text-gray-500">
              Book AWB for order{" "}
              <span className="font-semibold text-gray-900">{shipping.orderNumber}</span>
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Courier</label>
              <select
                value={shipping.courier}
                onChange={(e) => setShipping({ ...shipping, courier: e.target.value })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              >
                {Object.entries(COURIERS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                onClick={() => setShipping(null)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={createShipment}
                disabled={shipSaving}
                className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
              >
                {shipSaving ? "Booking…" : "Book Shipment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderActions({
  order, busy, onShipSwiftShip, onUpdateStatus,
}: {
  order: Order;
  busy: boolean;
  onShipSwiftShip: () => void;
  onUpdateStatus: (id: string, status: "SHIPPED" | "DELIVERED" | "CANCELLED") => void;
}) {
  const hasAwb = !!order.shipment?.awb;

  if (order.status === "DELIVERED" || order.status === "CANCELLED" || order.status.startsWith("RTO")) {
    return hasAwb ? (
      <a
        href={`https://brandstack.in/track/${order.shipment!.awb}`}
        target="_blank" rel="noopener"
        className="text-xs text-gray-400 hover:text-gray-700 hover:underline"
      >
        Track
      </a>
    ) : null;
  }

  if (order.status === "CONFIRMED" || order.status === "PROCESSING") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <button
          onClick={onShipSwiftShip}
          disabled={busy}
          className="text-xs font-semibold text-brand-600 hover:text-brand-800 disabled:opacity-40 whitespace-nowrap"
        >
          {busy ? "…" : "Ship via SwiftShip →"}
        </button>
        <button
          onClick={() => onUpdateStatus(order.id, "SHIPPED")}
          disabled={busy}
          className="text-xs text-gray-400 hover:text-gray-700 disabled:opacity-40 whitespace-nowrap"
        >
          {busy ? "…" : "Mark Shipped"}
        </button>
        <button
          onClick={() => onUpdateStatus(order.id, "CANCELLED")}
          disabled={busy}
          className="text-xs text-red-400 hover:text-red-600 disabled:opacity-40 whitespace-nowrap"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (order.status === "SHIPPED") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        {hasAwb && (
          <a
            href={`https://brandstack.in/track/${order.shipment!.awb}`}
            target="_blank" rel="noopener"
            className="text-xs text-gray-400 hover:text-gray-700 hover:underline"
          >
            Track AWB
          </a>
        )}
        <button
          onClick={() => onUpdateStatus(order.id, "DELIVERED")}
          disabled={busy}
          className="text-xs font-semibold text-green-600 hover:text-green-800 disabled:opacity-40 whitespace-nowrap"
        >
          {busy ? "…" : "Mark Delivered ✓"}
        </button>
      </div>
    );
  }

  if (order.status === "PENDING") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <button
          onClick={() => onUpdateStatus(order.id, "SHIPPED")}
          disabled={busy}
          className="text-xs text-gray-500 hover:text-gray-800 disabled:opacity-40 whitespace-nowrap"
        >
          Confirm & Ship
        </button>
        <button
          onClick={() => onUpdateStatus(order.id, "CANCELLED")}
          disabled={busy}
          className="text-xs text-red-400 hover:text-red-600 disabled:opacity-40 whitespace-nowrap"
        >
          Cancel
        </button>
      </div>
    );
  }

  return null;
}
