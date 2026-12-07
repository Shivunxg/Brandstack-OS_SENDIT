"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

type Message = {
  id: string; to: string; type: string;
  templateName: string; status: string; createdAt: string;
};

const TYPE_LABELS: Record<string, string> = {
  ORDER_CONFIRM: "Order Confirm",
  SHIPPING_UPDATE: "Shipping Update",
  NDR_RESCUE: "NDR Rescue",
  CART_RECOVERY: "Cart Recovery",
};

export default function WhatsAppPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;

    const params = filter ? `?type=${filter}` : "";
    fetch(`${API}/whatsapp/messages${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => setMessages(d.data ?? []))
      .finally(() => setLoading(false));
  }, [filter]);

  // Delivery stats
  const sent   = messages.filter((m) => m.status === "SENT").length;
  const failed = messages.filter((m) => m.status === "FAILED").length;

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">WhatsApp</h1>

      {/* Stats */}
      <div className="mb-6 grid grid-cols-3 gap-4">
        {[
          { label: "Total Sent",   value: messages.length.toString() },
          { label: "Delivered",    value: sent.toString() },
          { label: "Failed",       value: failed.toString() },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{s.label}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filter + table */}
      <div className="flex items-center gap-3 mb-4">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none"
        >
          <option value="">All types</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3 text-left">To</th>
                <th className="px-6 py-3 text-left">Type</th>
                <th className="px-6 py-3 text-left">Template</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-left">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {messages.map((m) => (
                <tr key={m.id} className="hover:bg-gray-50">
                  <td className="px-6 py-3 font-mono text-xs">{m.to}</td>
                  <td className="px-6 py-3">{TYPE_LABELS[m.type] ?? m.type}</td>
                  <td className="px-6 py-3 text-xs text-gray-500">{m.templateName}</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                      m.status === "SENT"    ? "bg-green-50 text-green-700" :
                      m.status === "FAILED"  ? "bg-red-50 text-red-700"   :
                      "bg-gray-100 text-gray-500"
                    }`}>
                      {m.status}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-xs text-gray-400">
                    {new Date(m.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                  </td>
                </tr>
              ))}
              {messages.length === 0 && (
                <tr><td colSpan={5} className="px-6 py-8 text-center text-sm text-gray-400">No messages yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
