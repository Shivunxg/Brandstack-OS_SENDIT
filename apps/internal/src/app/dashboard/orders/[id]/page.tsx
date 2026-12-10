"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type OrderItem = {
  id: string;
  title: string;
  variantTitle: string | null;
  sku: string | null;
  price: number;
  quantity: number;
  imageUrl: string | null;
};

type Customer = {
  id: string;
  name: string;
  phone: string;
  orderCount: number;
  totalSpend: string | number;
};

type Shipment = {
  id: string;
  awb: string | null;
  status: string;
  courier: string | null;
  deliveredAt: string | null;
};

type RtoEvent = {
  id: string;
  score: number;
  action: string;
  orderValue: number;
  scoreAt: string;
};

type Fee = {
  id: string;
  amount: string | number;
  type: string;
  status: string;
} | null;

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMode: string;
  paymentStatus: string;
  source: string | null;
  subtotal: string | number;
  tax: string | number;
  discount: string | number;
  couponCode: string | null;
  couponDiscount: string | number;
  total: string | number;
  shippingName: string;
  shippingPhone: string;
  shippingLine1: string;
  shippingLine2: string | null;
  shippingCity: string;
  shippingState: string;
  shippingPincode: string;
  rtoScore: number | null;
  rtoRisk: string | null;
  rtoAction: string | null;
  notes: string | null;
  fbclid: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  customer: Customer | null;
  shipment: Shipment | null;
  rtoEvents: RtoEvent[];
  fee: Fee;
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

const STATUS_FLOW = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];

const COURIERS: Record<string, string> = {
  delhivery: "Delhivery", xpressbees: "Xpressbees",
  ecom: "Ecom Express", shadowfax: "Shadowfax", sendit_fleet: "Sendit Fleet",
};

const SOURCE_LABEL: Record<string, string> = {
  instagram_dm: "Instagram DM",
  whatsapp:     "WhatsApp",
  manual:       "Manual",
  storefront:   "Storefront",
};

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) +
    " · " + d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export default function OrderDetailPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();
  const [order, setOrder]     = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [courier, setCourier]   = useState("delhivery");
  const [toast, setToast]       = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  const showToast = useCallback((ok: boolean, text: string) => {
    clearTimeout(toastTimer.current);
    setToast({ ok, text });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    fetch(`${API}/orders/${id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setOrder(d.data ?? null))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function updateStatus(newStatus: "SHIPPED" | "DELIVERED" | "CANCELLED") {
    const token = localStorage.getItem("bs_token");
    setUpdating(true);
    try {
      const res = await fetch(`${API}/orders/${id}/status`, {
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
      setUpdating(false);
    }
  }

  async function createShipment() {
    const token = localStorage.getItem("bs_token");
    setUpdating(true);
    try {
      const res = await fetch(`${API}/shipping/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ orderId: id, courier }),
      });
      const json = await res.json() as { ok?: boolean; data?: { awb?: string }; error?: string };
      if (res.ok) {
        showToast(true, `Shipment booked${json.data?.awb ? ` — AWB ${json.data.awb}` : ""}.`);
        setShipping(false);
        load();
      } else {
        showToast(false, json.error ?? "Shipment creation failed");
      }
    } catch {
      showToast(false, "Network error");
    } finally {
      setUpdating(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-sm text-gray-400">Loading order…</div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-3">
        <p className="text-sm font-medium text-gray-600">Order not found</p>
        <Link href="/dashboard/orders" className="text-sm text-brand-600 hover:underline">← Back to orders</Link>
      </div>
    );
  }

  const total     = Number(order.total);
  const subtotal  = Number(order.subtotal);
  const tax       = Number(order.tax);
  const discount  = Number(order.discount);
  const hasAwb    = !!order.shipment?.awb;
  const statusIdx = STATUS_FLOW.indexOf(order.status);
  const isFinal   = ["DELIVERED", "CANCELLED", "RTO_INITIATED", "RTO_DELIVERED"].includes(order.status);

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

      <div className="p-8 max-w-6xl mx-auto space-y-5">

        {/* Breadcrumb + header */}
        <div>
          <div className="flex items-center gap-2 text-xs text-gray-400 mb-3">
            <Link href="/dashboard/orders" className="hover:text-gray-600 transition-colors">Orders</Link>
            <span>/</span>
            <span className="text-gray-600 font-medium">{order.orderNumber}</span>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-900">{order.orderNumber}</h1>
              <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${
                STATUS_STYLES[order.status] ?? "bg-gray-100 text-gray-500 border-gray-200"
              }`}>
                {order.status.replace(/_/g, " ")}
              </span>
              {order.source && (
                <span className="text-xs text-gray-400">{SOURCE_LABEL[order.source] ?? order.source}</span>
              )}
            </div>
            {/* Action buttons */}
            {!isFinal && (
              <div className="flex items-center gap-2 flex-wrap">
                {(order.status === "CONFIRMED" || order.status === "PROCESSING") && (
                  <button
                    onClick={() => setShipping(true)}
                    disabled={updating}
                    className="flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
                      <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
                    </svg>
                    Ship via SwiftShip
                  </button>
                )}
                {(order.status === "CONFIRMED" || order.status === "PROCESSING") && (
                  <button
                    onClick={() => updateStatus("SHIPPED")}
                    disabled={updating}
                    className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
                  >
                    Mark Shipped
                  </button>
                )}
                {order.status === "SHIPPED" && (
                  <button
                    onClick={() => updateStatus("DELIVERED")}
                    disabled={updating}
                    className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6 9 17l-5-5"/></svg>
                    Mark Delivered
                  </button>
                )}
                {order.status !== "CANCELLED" && (
                  <button
                    onClick={() => updateStatus("CANCELLED")}
                    disabled={updating}
                    className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-500 hover:bg-red-50 disabled:opacity-50 transition-colors"
                  >
                    Cancel Order
                  </button>
                )}
              </div>
            )}
          </div>
          <p className="text-xs text-gray-400 mt-1.5">{fmtDate(order.createdAt)}</p>
        </div>

        {/* Progress bar — only for active orders */}
        {!isFinal && statusIdx >= 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-center gap-0">
              {STATUS_FLOW.map((s, i) => (
                <div key={s} className="flex items-center flex-1 last:flex-none">
                  <div className="flex flex-col items-center gap-1">
                    <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                      i < statusIdx
                        ? "border-green-500 bg-green-500"
                        : i === statusIdx
                        ? "border-brand-500 bg-brand-500"
                        : "border-gray-200 bg-white"
                    }`}>
                      {i < statusIdx && (
                        <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M20 6 9 17l-5-5"/></svg>
                      )}
                      {i === statusIdx && <div className="w-2 h-2 rounded-full bg-white" />}
                    </div>
                    <span className={`text-[10px] font-semibold whitespace-nowrap ${
                      i <= statusIdx ? "text-gray-700" : "text-gray-400"
                    }`}>
                      {s.charAt(0) + s.slice(1).toLowerCase()}
                    </span>
                  </div>
                  {i < STATUS_FLOW.length - 1 && (
                    <div className={`flex-1 h-0.5 mb-5 mx-1 ${i < statusIdx ? "bg-green-400" : "bg-gray-200"}`} />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* LEFT — items + RTO */}
          <div className="lg:col-span-2 space-y-5">

            {/* Items */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-100">
                <h2 className="text-sm font-bold text-gray-900">
                  {order.items.length} {order.items.length === 1 ? "item" : "items"}
                </h2>
              </div>
              <div className="divide-y divide-gray-50">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3.5 px-5 py-3.5">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.title}
                        className="w-12 h-12 rounded-lg object-cover border border-gray-100 shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-gray-100 border border-gray-200 shrink-0 flex items-center justify-center">
                        <svg className="h-5 w-5 text-gray-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <rect x="3" y="3" width="18" height="18" rx="2"/><path d="m21 15-5-5L5 21"/>
                          <circle cx="8.5" cy="8.5" r="1.5"/>
                        </svg>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{item.title}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {item.variantTitle && (
                          <span className="text-xs text-gray-500">{item.variantTitle}</span>
                        )}
                        {item.sku && (
                          <span className="text-[10px] font-mono text-gray-400">SKU: {item.sku}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold text-gray-900 tabular-nums">
                        {fmt(Number(item.price) * item.quantity)}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {fmt(Number(item.price))} × {item.quantity}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              {/* Financial summary */}
              <div className="border-t border-gray-100 px-5 py-3.5 space-y-1.5 bg-gray-50">
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{fmt(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-xs text-green-600">
                    <span>Discount{order.couponCode ? ` (${order.couponCode})` : ""}</span>
                    <span className="tabular-nums">−{fmt(discount)}</span>
                  </div>
                )}
                {tax > 0 && (
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>GST (18%)</span>
                    <span className="tabular-nums">{fmt(tax)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-gray-900 pt-1 border-t border-gray-200">
                  <span>Total</span>
                  <span className="tabular-nums">{fmt(total)}</span>
                </div>
                <div className="flex justify-between items-center pt-0.5">
                  <span className="text-xs text-gray-400">Payment</span>
                  <span className={`inline-flex rounded px-2 py-0.5 text-xs font-bold ${
                    order.paymentMode === "COD" ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700"
                  }`}>
                    {order.paymentMode} · {order.paymentStatus}
                  </span>
                </div>
              </div>
            </div>

            {/* Platform fee */}
            {order.fee && (
              <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
                <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">Platform Fee</h2>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{fmt(Number(order.fee.amount))}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{order.fee.type}</p>
                  </div>
                  <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    order.fee.status === "SETTLED"
                      ? "bg-green-50 text-green-700 border-green-200"
                      : "bg-yellow-50 text-yellow-700 border-yellow-200"
                  }`}>
                    {order.fee.status}
                  </span>
                </div>
              </div>
            )}

            {/* RTO */}
            {order.rtoRisk && (
              <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
                <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">RTO Risk Assessment</h2>
                <div className="flex items-center gap-4">
                  <div className={`w-14 h-14 rounded-xl flex flex-col items-center justify-center border ${
                    order.rtoRisk === "LOW"  ? "bg-green-50 border-green-200" :
                    order.rtoRisk === "HIGH" ? "bg-rose-50 border-rose-200"  :
                                               "bg-yellow-50 border-yellow-200"
                  }`}>
                    <span className={`text-lg font-black tabular-nums leading-none ${
                      order.rtoRisk === "LOW"  ? "text-green-700" :
                      order.rtoRisk === "HIGH" ? "text-rose-700"  :
                                                 "text-yellow-700"
                    }`}>{order.rtoScore ?? "—"}</span>
                    <span className={`text-[9px] font-bold uppercase tracking-wide mt-0.5 ${
                      order.rtoRisk === "LOW"  ? "text-green-600" :
                      order.rtoRisk === "HIGH" ? "text-rose-600"  :
                                                 "text-yellow-600"
                    }`}>{order.rtoRisk}</span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900 capitalize">
                      {order.rtoAction?.replace(/_/g, " ") ?? "—"}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">System action triggered</p>
                    {order.utmSource && (
                      <p className="text-xs text-gray-400 mt-1">
                        Source: <span className="text-gray-600">{order.utmSource}</span>
                        {order.utmCampaign && <> · Campaign: <span className="text-gray-600">{order.utmCampaign}</span></>}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Notes */}
            {order.notes && (
              <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
                <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">Notes</h2>
                <p className="text-sm text-gray-700 leading-relaxed">{order.notes}</p>
              </div>
            )}
          </div>

          {/* RIGHT — customer, address, shipment */}
          <div className="space-y-5">

            {/* Customer */}
            <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
              <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">Customer</h2>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-brand-50 border border-brand-100 flex items-center justify-center shrink-0">
                  <span className="text-sm font-bold text-brand-600">
                    {order.shippingName.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">{order.shippingName}</p>
                  <a href={`tel:${order.shippingPhone}`}
                    className="text-xs text-gray-500 hover:text-brand-600 transition-colors mt-0.5 block">
                    {order.shippingPhone}
                  </a>
                  <a href={`https://wa.me/91${order.shippingPhone}`}
                    target="_blank" rel="noopener"
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 hover:text-green-900">
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
                      <path d="M12 0C5.373 0 0 5.373 0 12c0 2.136.564 4.14 1.546 5.877L0 24l6.336-1.52A11.943 11.943 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-1.846 0-3.573-.5-5.065-1.372l-.362-.215-3.761.902.937-3.656-.232-.38A9.964 9.964 0 0 1 2 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z"/>
                    </svg>
                    WhatsApp
                  </a>
                </div>
              </div>
              {order.customer && (
                <div className="mt-3 pt-3 border-t border-gray-100 flex gap-4">
                  <div>
                    <p className="text-xs font-semibold text-gray-900 tabular-nums">{order.customer.orderCount}</p>
                    <p className="text-[10px] text-gray-400">total orders</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-900 tabular-nums">
                      {fmt(Number(order.customer.totalSpend))}
                    </p>
                    <p className="text-[10px] text-gray-400">lifetime spend</p>
                  </div>
                </div>
              )}
            </div>

            {/* Delivery address */}
            <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
              <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">Delivery Address</h2>
              <address className="not-italic text-sm text-gray-700 leading-relaxed">
                {order.shippingLine1}<br />
                {order.shippingLine2 && <>{order.shippingLine2}<br /></>}
                {order.shippingCity}, {order.shippingState}<br />
                {order.shippingPincode}
              </address>
              <a
                href={`https://maps.google.com/?q=${encodeURIComponent(
                  `${order.shippingLine1}, ${order.shippingCity}, ${order.shippingState} ${order.shippingPincode}`
                )}`}
                target="_blank" rel="noopener"
                className="mt-2 inline-flex items-center gap-1 text-xs text-gray-400 hover:text-brand-600 transition-colors"
              >
                <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
                </svg>
                View on Maps
              </a>
            </div>

            {/* Shipment */}
            <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
              <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">Shipment</h2>
              {order.shipment ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-500">Status</span>
                    <span className="text-xs font-semibold text-gray-800">
                      {order.shipment.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  {order.shipment.courier && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-500">Courier</span>
                      <span className="text-xs font-semibold text-gray-800">
                        {COURIERS[order.shipment.courier] ?? order.shipment.courier}
                      </span>
                    </div>
                  )}
                  {hasAwb && (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">AWB</span>
                        <span className="text-xs font-mono font-semibold text-gray-800">{order.shipment.awb}</span>
                      </div>
                      <a
                        href={`https://brandstack.in/track/${order.shipment.awb}`}
                        target="_blank" rel="noopener"
                        className="mt-1 flex items-center justify-center gap-1.5 w-full rounded-lg border border-gray-200 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                        </svg>
                        Track Shipment
                      </a>
                    </>
                  )}
                  {order.shipment.deliveredAt && (
                    <div className="pt-1.5 border-t border-gray-100">
                      <p className="text-[10px] text-gray-400">
                        Delivered {fmtDate(order.shipment.deliveredAt)}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-gray-400">No shipment booked yet.</p>
                  {!isFinal && (order.status === "CONFIRMED" || order.status === "PROCESSING") && (
                    <button
                      onClick={() => setShipping(true)}
                      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-brand-500 py-2 text-xs font-semibold text-white hover:bg-brand-600 transition-colors"
                    >
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                      </svg>
                      Book Shipment
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* UTM / attribution */}
            {(order.utmSource || order.fbclid) && (
              <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
                <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">Attribution</h2>
                <div className="space-y-1">
                  {order.utmSource && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400">Source</span>
                      <span className="font-medium text-gray-700">{order.utmSource}</span>
                    </div>
                  )}
                  {order.utmCampaign && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400">Campaign</span>
                      <span className="font-medium text-gray-700 truncate ml-2">{order.utmCampaign}</span>
                    </div>
                  )}
                  {order.fbclid && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400">fbclid</span>
                      <span className="font-mono text-gray-500 text-[10px] truncate ml-2">{order.fbclid.slice(0, 16)}…</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Book Shipment modal */}
      {shipping && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">Book Shipment</h2>
              <button onClick={() => setShipping(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <p className="text-sm text-gray-500">
              Book AWB for <span className="font-semibold text-gray-900">{order.orderNumber}</span> — {order.shippingCity}, {order.shippingPincode}
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Courier</label>
              <select
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              >
                {Object.entries(COURIERS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                onClick={() => setShipping(false)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={createShipment}
                disabled={updating}
                className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
              >
                {updating ? "Booking…" : "Book Shipment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
