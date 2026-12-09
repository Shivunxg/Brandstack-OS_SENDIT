"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { ManualOrderModal } from "./ManualOrderModal";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

const STATUS_CHIPS = [
  { label: "All",          value: "" },
  { label: "Pending",      value: "PENDING" },
  { label: "Confirmed",    value: "CONFIRMED" },
  { label: "Processing",   value: "PROCESSING" },
  { label: "Delivered",    value: "DELIVERED" },
  { label: "Cancelled",    value: "CANCELLED" },
  { label: "RTO",          value: "RTO_INITIATED" },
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
  items?: { title: string; quantity: number }[];
  shipment?: { awb: string | null; status: string; courier: string | null } | null;
};

const COURIERS: Record<string, string> = {
  delhivery: "Delhivery", xpressbees: "Xpressbees",
  ecom: "Ecom Express", shadowfax: "Shadowfax", sendit_fleet: "Sendit Fleet",
};

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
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
  const [shipping, setShipping]       = useState<{ orderId: string; courier: string } | null>(null);
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [updating, setUpdating]        = useState<Set<string>>(new Set());
  const LIMIT = 25;

  // Debounce search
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

  // Client-side filter for search (API doesn't support text search on orders yet)
  const visible = debouncedQ
    ? orders.filter((o) =>
        o.orderNumber.toLowerCase().includes(debouncedQ.toLowerCase()) ||
        o.shippingName.toLowerCase().includes(debouncedQ.toLowerCase()) ||
        o.shippingPhone.includes(debouncedQ)
      )
    : orders;

  async function updateStatus(orderId: string, status: "SHIPPED" | "DELIVERED" | "CANCELLED") {
    const token = localStorage.getItem("bs_token");
    setUpdating((prev) => new Set(prev).add(orderId));
    try {
      const res = await fetch(`${API}/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      if (res.ok) load();
    } finally {
      setUpdating((prev) => { const s = new Set(prev); s.delete(orderId); return s; });
    }
  }

  async function createShipment() {
    if (!shipping) return;
    const token = localStorage.getItem("bs_token");
    const res = await fetch(`${API}/shipping/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ orderId: shipping.orderId, courier: shipping.courier }),
    });
    if (res.ok) { setShipping(null); load(); }
  }

  const totalPages = Math.ceil(total / LIMIT);
  const pageGmv = visible.reduce((s, o) => s + Number(o.total), 0);

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-5">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Orders</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {total} total · {fmt(pageGmv)} shown
          </p>
        </div>
        <button
          onClick={() => setShowNewOrder(true)}
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
        >
          + New Order
        </button>
      </div>

      {showNewOrder && (
        <ManualOrderModal
          onClose={() => setShowNewOrder(false)}
          onSaved={() => { setShowNewOrder(false); load(); }}
        />
      )}

      {/* Filters */}
      <div className="space-y-2">
        {/* Status chips */}
        <div className="flex flex-wrap gap-1.5">
          {STATUS_CHIPS.map((chip) => (
            <button
              key={chip.value}
              onClick={() => { setStatus(chip.value); setPage(1); }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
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
          <div className="flex gap-1">
            {(["", "COD", "PREPAID"] as const).map((m) => (
              <button
                key={m}
                onClick={() => { setPaymentMode(m); setPage(1); }}
                className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  paymentMode === m
                    ? "bg-brand-600 text-white border-brand-600"
                    : "bg-white text-gray-500 border-gray-200 hover:border-gray-400"
                }`}
              >
                {m === "" ? "All modes" : m}
              </button>
            ))}
          </div>
          <input
            type="search"
            placeholder="Search order #, name, phone…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="ml-auto w-56 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-300"
          />
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-16 text-center text-sm text-gray-400">Loading…</div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-5 py-3 text-left">Order</th>
                  <th className="px-5 py-3 text-left">Customer</th>
                  <th className="px-5 py-3 text-left hidden lg:table-cell">Items</th>
                  <th className="px-5 py-3 text-left">Shipment</th>
                  <th className="px-5 py-3 text-left">RTO Risk</th>
                  <th className="px-5 py-3 text-left">Status</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 w-20"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {visible.length === 0 ? (
                  <tr><td colSpan={8} className="px-5 py-12 text-center text-sm text-gray-400">No orders found</td></tr>
                ) : visible.map((o) => (
                  <tr key={o.id} className="hover:bg-gray-50 transition-colors">

                    {/* Order # */}
                    <td className="px-5 py-3">
                      <Link href={`/dashboard/orders/${o.id}`} className="font-semibold text-brand-600 hover:text-brand-800">
                        {o.orderNumber}
                      </Link>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <p className="text-xs text-gray-400">
                          {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}{" "}
                          {new Date(o.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <SourceBadge source={o.source} />
                      </div>
                    </td>

                    {/* Customer */}
                    <td className="px-5 py-3">
                      <p className="font-medium text-gray-900">{o.shippingName}</p>
                      <p className="text-xs text-gray-400">{o.shippingPhone} · {o.shippingCity}, {o.shippingPincode}</p>
                    </td>

                    {/* Items */}
                    <td className="px-5 py-3 text-xs text-gray-500 hidden lg:table-cell">
                      {o.items?.length
                        ? <span>{o.items.length} item{o.items.length > 1 ? "s" : ""}</span>
                        : "—"}
                    </td>

                    {/* Shipment */}
                    <td className="px-5 py-3">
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
                    <td className="px-5 py-3"><RtoRiskBadge risk={o.rtoRisk} /></td>

                    {/* Status */}
                    <td className="px-5 py-3"><OrderStatusBadge status={o.status} /></td>

                    {/* Total */}
                    <td className="px-5 py-3 text-right tabular-nums">
                      <p className="font-semibold text-gray-900">{fmt(Number(o.total))}</p>
                      <span className={`text-[10px] font-semibold rounded px-1.5 py-0.5 ${o.paymentMode === "COD" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
                        {o.paymentMode}
                      </span>
                    </td>

                    {/* Action */}
                    <td className="px-5 py-3 text-right">
                      <OrderActions
                        order={o}
                        busy={updating.has(o.id)}
                        onShipSwiftShip={() => setShipping({ orderId: o.id, courier: "delhivery" })}
                        onUpdateStatus={updateStatus}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t px-5 py-3 bg-gray-50/60">
              <span className="text-xs text-gray-500">
                Page {page} of {totalPages} · {total} orders
              </span>
              <div className="flex gap-2">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-600 hover:bg-white disabled:opacity-40 transition-colors">
                  Prev
                </button>
                <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-600 hover:bg-white disabled:opacity-40 transition-colors">
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create shipment modal */}
      {shipping && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-gray-900">Create Shipment</h2>
            <p className="text-sm text-gray-500">Select courier for order{" "}
              <span className="font-semibold text-gray-900">{orders.find((o) => o.id === shipping.orderId)?.orderNumber}</span>
            </p>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1.5">Courier</label>
              <select
                value={shipping.courier}
                onChange={(e) => setShipping({ ...shipping, courier: e.target.value })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              >
                {Object.entries(COURIERS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShipping(null)}
                className="px-4 py-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={createShipment}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 rounded-lg hover:bg-brand-700">
                Create shipment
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
      <a href={`https://brandstack.in/track/${order.shipment!.awb}`} target="_blank" rel="noopener"
        className="text-xs text-gray-400 hover:text-gray-600">Track</a>
    ) : null;
  }

  if (order.status === "CONFIRMED" || order.status === "PROCESSING") {
    return (
      <div className="flex flex-col items-end gap-1">
        {/* SwiftShip path */}
        <button onClick={onShipSwiftShip} disabled={busy}
          className="text-xs font-semibold text-brand-600 hover:text-brand-800 disabled:opacity-40 whitespace-nowrap">
          Ship via SwiftShip →
        </button>
        {/* Manual path */}
        <button onClick={() => onUpdateStatus(order.id, "SHIPPED")} disabled={busy}
          className="text-xs text-gray-400 hover:text-gray-600 disabled:opacity-40 whitespace-nowrap">
          {busy ? "…" : "Mark Shipped"}
        </button>
        <button onClick={() => onUpdateStatus(order.id, "DELIVERED")} disabled={busy}
          className="text-xs text-emerald-600 hover:text-emerald-800 disabled:opacity-40 whitespace-nowrap">
          {busy ? "…" : "Mark Delivered ✓"}
        </button>
      </div>
    );
  }

  if (order.status === "SHIPPED") {
    return (
      <div className="flex flex-col items-end gap-1">
        {hasAwb && (
          <a href={`https://brandstack.in/track/${order.shipment!.awb}`} target="_blank" rel="noopener"
            className="text-xs text-gray-400 hover:text-gray-600">Track</a>
        )}
        <button onClick={() => onUpdateStatus(order.id, "DELIVERED")} disabled={busy}
          className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 disabled:opacity-40 whitespace-nowrap">
          {busy ? "…" : "Mark Delivered ✓"}
        </button>
      </div>
    );
  }

  return null;
}

function OrderStatusBadge({ status }: { status: string }) {
  const s: Record<string, string> = {
    PENDING: "bg-yellow-50 text-yellow-700", CONFIRMED: "bg-blue-50 text-blue-700",
    PROCESSING: "bg-violet-50 text-violet-700", DELIVERED: "bg-emerald-50 text-emerald-700",
    CANCELLED: "bg-gray-100 text-gray-500", RTO_INITIATED: "bg-orange-50 text-orange-700",
    RTO_DELIVERED: "bg-rose-50 text-rose-600",
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${s[status] ?? "bg-gray-100 text-gray-500"}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

function RtoRiskBadge({ risk }: { risk: string }) {
  const s = risk === "LOW" ? "bg-emerald-50 text-emerald-700" : risk === "HIGH" ? "bg-rose-50 text-rose-700" : "bg-yellow-50 text-yellow-700";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${s}`}>{risk ?? "—"}</span>;
}

function SourceBadge({ source }: { source?: string }) {
  if (!source || source === "storefront") return null;
  const map: Record<string, { label: string; cls: string }> = {
    instagram_dm: { label: "Instagram",  cls: "bg-pink-50 text-pink-600" },
    whatsapp:     { label: "WhatsApp",   cls: "bg-green-50 text-green-700" },
    manual:       { label: "Manual",     cls: "bg-gray-100 text-gray-500" },
    swiftship:    { label: "SwiftShip",  cls: "bg-violet-50 text-violet-700" },
  };
  const cfg = map[source] ?? { label: source, cls: "bg-gray-100 text-gray-500" };
  return (
    <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}
