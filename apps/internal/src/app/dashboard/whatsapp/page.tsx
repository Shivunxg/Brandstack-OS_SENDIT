"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Message = {
  id: string;
  to: string;
  type: string;
  templateName: string;
  status: string;
  content: Record<string, string> | null;
  createdAt: string;
};

type StoreStatus = {
  whatsappConnected: boolean;
};

const TYPE_META: Record<string, { label: string; desc: string; trigger: string; color: string }> = {
  ORDER_CONFIRM: {
    label: "Order Confirmed",
    desc: "Sent immediately when a new COD order is placed. Includes order number, items count, total and payment mode.",
    trigger: "On new order (COD)",
    color: "text-blue-600 bg-blue-50 border-blue-200",
  },
  SHIPPING_UPDATE: {
    label: "Shipping Update",
    desc: "Triggered when shipment status changes. Includes courier name, AWB number and a live tracking link.",
    trigger: "On shipment status change",
    color: "text-violet-600 bg-violet-50 border-violet-200",
  },
  NDR_RESCUE: {
    label: "NDR Rescue",
    desc: "Sent when delivery fails (NDR). Gives customers a one-click link to reschedule or convert to prepaid — reduces RTO.",
    trigger: "On failed delivery attempt",
    color: "text-orange-600 bg-orange-50 border-orange-200",
  },
  CART_RECOVERY: {
    label: "Cart Recovery",
    desc: "Sent to customers who added products to cart but didn't complete checkout. Includes cart total and checkout link.",
    trigger: "On abandoned cart (P1)",
    color: "text-green-600 bg-green-50 border-green-200",
  },
};

const FILTER_OPTS = [
  { value: "", label: "All" },
  { value: "ORDER_CONFIRM",   label: "Order Confirm" },
  { value: "SHIPPING_UPDATE", label: "Shipping" },
  { value: "NDR_RESCUE",      label: "NDR Rescue" },
  { value: "CART_RECOVERY",   label: "Cart Recovery" },
];

function maskPhone(p: string) {
  if (p.length < 6) return p;
  return p.slice(0, -4).replace(/\d/g, "·") + p.slice(-4);
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) +
    " " + d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export default function WhatsAppPage() {
  const [messages, setMessages]       = useState<Message[]>([]);
  const [loading, setLoading]         = useState(true);
  const [filter, setFilter]           = useState("");
  const [storeStatus, setStoreStatus] = useState<StoreStatus | null>(null);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    const params = filter ? `?type=${filter}` : "";
    Promise.all([
      fetch(`${API}/whatsapp/messages${params}`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json()),
      fetch(`${API}/stores/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json()),
    ]).then(([msgData, storeData]) => {
      setMessages(msgData.data ?? []);
      setStoreStatus(storeData.data ?? null);
    }).finally(() => setLoading(false));
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const isConnected  = storeStatus?.whatsappConnected ?? false;
  const total        = messages.length;
  const sent         = messages.filter((m) => m.status === "SENT").length;
  const failed       = messages.filter((m) => m.status === "FAILED").length;
  const pending      = messages.filter((m) => m.status === "PENDING").length;
  const deliveryRate = total > 0 ? Math.round((sent / total) * 100) : 0;

  const typeCounts = messages.reduce<Record<string, number>>((acc, m) => {
    acc[m.type] = (acc[m.type] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="p-8 max-w-6xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">WhatsApp Automation</h1>
            <p className="text-sm text-gray-500 mt-0.5">Automated messages sent to customers via WhatsApp Business API</p>
          </div>
          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              Connected · Active
            </span>
          ) : (
            <Link
              href="/dashboard/connections"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
            >
              Connect WhatsApp →
            </Link>
          )}
        </div>

        {/* Not connected banner */}
        {!isConnected && !loading && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
            <svg className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m10.29 3.86-8.23 14.26A2 2 0 0 0 3.78 21h16.44a2 2 0 0 0 1.72-3.03L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <div>
              <p className="text-sm font-semibold text-amber-900">WhatsApp not connected</p>
              <p className="text-xs text-amber-700 mt-0.5">
                Automated messages are paused. Go to{" "}
                <Link href="/dashboard/connections" className="underline font-semibold">Connections</Link>{" "}
                to link your Gupshup BSP account and resume automation.
              </p>
            </div>
          </div>
        )}

        {/* Stats tiles */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total Sent",  value: total,         sub: "last 50 loaded",    color: "" },
            { label: "Delivered",   value: sent,          sub: `${deliveryRate}% rate`, color: sent > 0 ? "text-green-700" : "" },
            { label: "Failed",      value: failed,        sub: "not delivered",     color: failed > 0 ? "text-red-600" : "" },
            { label: "Pending",     value: pending,       sub: "queued",            color: pending > 0 ? "text-amber-700" : "" },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{s.label}</p>
              <p className={`text-2xl font-black tabular-nums mt-1 ${s.color || "text-gray-900"}`}>{s.value}</p>
              <p className="text-xs text-gray-400 mt-0.5">{s.sub}</p>
            </div>
          ))}
        </div>

        {/* Automation flows */}
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Automation Flows</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(TYPE_META).map(([type, meta]) => (
              <div key={type} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5">
                    <span className={`inline-flex rounded-lg border px-2 py-1 text-xs font-bold ${meta.color}`}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      isConnected
                        ? "border-green-200 bg-green-50 text-green-700"
                        : "border-gray-200 bg-gray-100 text-gray-400"
                    }`}>
                      {isConnected ? (
                        <><span className="w-1 h-1 rounded-full bg-green-500" />Active</>
                      ) : "Paused"}
                    </span>
                    {(typeCounts[type] ?? 0) > 0 && (
                      <span className="text-[10px] font-semibold text-gray-400 tabular-nums">
                        {typeCounts[type]} sent
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-xs text-gray-500 leading-relaxed">{meta.desc}</p>
                <p className="text-[11px] text-gray-400 mt-2 font-medium">
                  Triggers: <span className="text-gray-500">{meta.trigger}</span>
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Message log */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Message Log</h2>
            <div className="flex gap-1.5 flex-wrap">
              {FILTER_OPTS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    filter === opt.value
                      ? "bg-gray-900 text-white border-gray-900"
                      : "bg-white text-gray-500 border-gray-200 hover:border-gray-400"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            {loading ? (
              <div className="py-16 text-center text-sm text-gray-400">Loading messages…</div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16">
                <div className="w-11 h-11 rounded-xl bg-gray-100 flex items-center justify-center mb-3">
                  <svg className="h-5 w-5 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                </div>
                <p className="text-sm font-medium text-gray-600">No messages yet</p>
                <p className="text-xs text-gray-400 mt-1">Messages appear here once automation fires</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead className="border-b border-gray-100 bg-gray-50">
                    <tr>
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Recipient</th>
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Type</th>
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 hidden lg:table-cell">Template</th>
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Status</th>
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {messages.map((m) => {
                      const meta = TYPE_META[m.type];
                      return (
                        <tr key={m.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-green-50 border border-green-100 flex items-center justify-center shrink-0">
                                <svg className="h-3.5 w-3.5 text-green-600" viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a9.09 9.09 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
                                  <path d="M12 0C5.373 0 0 5.373 0 12c0 2.136.564 4.14 1.546 5.877L0 24l6.336-1.52A11.943 11.943 0 0 0 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-1.846 0-3.573-.5-5.065-1.372l-.362-.215-3.761.902.937-3.656-.232-.38A9.964 9.964 0 0 1 2 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z"/>
                                </svg>
                              </div>
                              <span className="text-xs font-mono text-gray-700">{maskPhone(m.to)}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            {meta ? (
                              <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.color}`}>
                                {meta.label}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-500">{m.type}</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-xs font-mono text-gray-400 hidden lg:table-cell">
                            {m.templateName}
                          </td>
                          <td className="px-5 py-3.5">
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                              m.status === "SENT"
                                ? "bg-green-50 text-green-700 border-green-200"
                                : m.status === "FAILED"
                                ? "bg-red-50 text-red-600 border-red-200"
                                : "bg-gray-100 text-gray-500 border-gray-200"
                            }`}>
                              <span className={`w-1 h-1 rounded-full ${
                                m.status === "SENT" ? "bg-green-500" :
                                m.status === "FAILED" ? "bg-red-500" : "bg-gray-400"
                              }`} />
                              {m.status}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-gray-400">{fmtDate(m.createdAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {messages.length > 0 && (
              <div className="border-t border-gray-100 px-5 py-3 bg-gray-50 flex items-center justify-between">
                <span className="text-xs text-gray-400">
                  {messages.length} messages · Phone numbers masked for privacy
                </span>
                <button onClick={load} className="text-xs font-semibold text-brand-600 hover:text-brand-700">
                  Refresh
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Template reference */}
        <div className="bg-white rounded-xl border border-gray-200 px-5 py-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">Template Variables</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2">
            {[
              { tpl: "order_confirm",   vars: "order_number, store_name, total, items_count, payment_mode" },
              { tpl: "shipping_update", vars: "order_number, courier, awb, tracking_url, status" },
              { tpl: "ndr_rescue",      vars: "order_number, attempt, reschedule_url, prepaid_convert_url" },
              { tpl: "cart_recovery",   vars: "customer_name, cart_value, cart_url" },
            ].map((t) => (
              <div key={t.tpl} className="flex gap-2 text-xs">
                <code className="font-mono text-brand-700 shrink-0">{t.tpl}</code>
                <span className="text-gray-400">{t.vars}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-400 mt-3 border-t border-gray-100 pt-3">
            Templates are pre-approved on your Gupshup BSP account. Contact BrandStack support to customise template content.
          </p>
        </div>
      </div>
    </div>
  );
}
