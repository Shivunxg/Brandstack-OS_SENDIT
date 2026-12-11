"use client";
import { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Broadcast = {
  id: string;
  name: string;
  templateName: string;
  segment: string;
  status: string;
  scheduledAt: string | null;
  sentAt: string | null;
  totalSent: number;
  totalFailed: number;
  createdAt: string;
};

const STATUS_STYLE: Record<string, string> = {
  DRAFT:     "bg-gray-100 text-gray-500 border-gray-200",
  SCHEDULED: "bg-blue-50 text-blue-700 border-blue-200",
  SENDING:   "bg-amber-50 text-amber-700 border-amber-200",
  SENT:      "bg-green-50 text-green-700 border-green-200",
  FAILED:    "bg-red-50 text-red-600 border-red-200",
};

const SEGMENT_LABEL: Record<string, string> = {
  ALL:           "All Customers",
  COD_ONLY:      "COD Only",
  PREPAID_ONLY:  "Prepaid Only",
  RTO_RISK:      "High RTO Risk",
};

function fmtDate(s: string | null) {
  if (!s) return "—";
  return new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function BroadcastsPage() {
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [loading, setLoading]       = useState(true);
  const [showNew, setShowNew]       = useState(false);
  const [sending, setSending]       = useState<string | null>(null);
  const [toast, setToast]           = useState<{ ok: boolean; text: string } | null>(null);

  // New broadcast form
  const [name, setName]             = useState("");
  const [templateName, setTemplateName] = useState("");
  const [segment, setSegment]       = useState<string>("ALL");
  const [scheduledAt, setScheduledAt] = useState("");
  const [saving, setSaving]         = useState(false);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 4000);
  };

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    fetch(`${API}/whatsapp/broadcasts`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => setBroadcasts(data ?? []))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function sendBroadcast(id: string) {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setSending(id);
    try {
      const res = await fetch(`${API}/whatsapp/broadcasts/${id}/send`, {
        method:  "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json() as { ok?: boolean; data?: { totalSent: number; totalFailed: number; total: number }; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Send failed");
      const { totalSent, total } = json.data!;
      showToast(true, `Sent to ${totalSent} of ${total} customers`);
      load();
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setSending(null);
    }
  }

  async function createBroadcast(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(`${API}/whatsapp/broadcasts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name,
          templateName,
          segment,
          ...(scheduledAt && { scheduledAt: new Date(scheduledAt).toISOString() }),
        }),
      });
      const json = await res.json() as { ok?: boolean; message?: string };
      if (!res.ok) throw new Error(json.message ?? "Failed to create");
      showToast(true, "Broadcast created.");
      setShowNew(false);
      setName(""); setTemplateName(""); setSegment("ALL"); setScheduledAt("");
      load();
    } catch (err) {
      showToast(false, (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const inp = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white";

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

      <div className="p-8 max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Broadcast Campaigns</h1>
            <p className="text-sm text-gray-500 mt-0.5">Send bulk WhatsApp messages to customer segments</p>
          </div>
          <button
            onClick={() => setShowNew(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            New Broadcast
          </button>
        </div>

        {/* Info callout */}
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4">
          <svg className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <div>
            <p className="text-sm font-semibold text-blue-900">Broadcasts use pre-approved Gupshup templates</p>
            <p className="text-xs text-blue-700 mt-0.5">
              Enter the exact template name from your Gupshup account. Scheduled broadcasts are queued — actual sending is triggered by the BrandStack task runner.
            </p>
          </div>
        </div>

        {/* Broadcasts list */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="py-16 text-center text-sm text-gray-400">Loading broadcasts…</div>
          ) : broadcasts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center mb-3">
                <svg className="h-6 w-6 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="m22 2-7 20-4-9-9-4 20-7z"/>
                </svg>
              </div>
              <p className="text-sm font-medium text-gray-600">No broadcasts yet</p>
              <p className="text-xs text-gray-400 mt-1">Create your first campaign to reach customers at scale</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead className="border-b border-gray-100 bg-gray-50">
                  <tr>
                    {["Campaign", "Template", "Segment", "Status", "Sent / Failed", "Scheduled", "Action"].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {broadcasts.map((b) => (
                    <tr key={b.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-gray-900 text-sm">{b.name}</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">{fmtDate(b.createdAt)}</p>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-gray-600">{b.templateName}</td>
                      <td className="px-5 py-3.5 text-xs text-gray-600">{SEGMENT_LABEL[b.segment] ?? b.segment}</td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          STATUS_STYLE[b.status] ?? "bg-gray-100 text-gray-500 border-gray-200"
                        }`}>
                          {b.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs tabular-nums text-gray-600">
                        <span className="text-green-700 font-semibold">{b.totalSent}</span>
                        {" / "}
                        <span className={b.totalFailed > 0 ? "text-red-500 font-semibold" : "text-gray-400"}>{b.totalFailed}</span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-gray-500 tabular-nums">{fmtDate(b.scheduledAt)}</td>
                      <td className="px-5 py-3.5">
                        {(b.status === "DRAFT" || b.status === "SCHEDULED") ? (
                          <button
                            disabled={sending === b.id}
                            onClick={() => sendBroadcast(b.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60 transition-colors"
                          >
                            {sending === b.id ? (
                              <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                              </svg>
                            ) : (
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="m22 2-7 20-4-9-9-4 20-7z"/>
                              </svg>
                            )}
                            {sending === b.id ? "Sending…" : "Send Now"}
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* New broadcast modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-bold text-gray-900">New Broadcast</h3>
              <button onClick={() => setShowNew(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            <form onSubmit={createBroadcast} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Campaign Name</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali Sale Announcement" className={inp} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Gupshup Template Name</label>
                <input
                  required
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. diwali_sale_promo"
                  className={`${inp} font-mono`}
                />
                <p className="text-[11px] text-gray-400 mt-1">Must match your approved template name exactly</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Customer Segment</label>
                <select value={segment} onChange={(e) => setSegment(e.target.value)} className={inp}>
                  <option value="ALL">All Customers</option>
                  <option value="COD_ONLY">COD Customers Only</option>
                  <option value="PREPAID_ONLY">Prepaid Customers Only</option>
                  <option value="RTO_RISK">High RTO Risk Customers</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Schedule for <span className="font-normal text-gray-400">(leave blank to save as draft)</span>
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className={inp}
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowNew(false)}
                  className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">
                  Cancel
                </button>
                <button type="submit" disabled={saving}
                  className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors">
                  {saving ? "Creating…" : scheduledAt ? "Schedule" : "Save Draft"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
