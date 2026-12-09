"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Invoice = {
  id: string;
  monthlyBudget: number; feeAmount: number; gstAmount: number; totalCharged: number;
  status: "PENDING" | "PAID" | "WAIVED" | "FAILED";
  razorpayOrderId: string | null; paidAt: string | null; createdAt: string;
  campaign: { id: string; name: string; platform: string; status: string; dailyBudget: number };
};

type Summary = {
  totalSpend: number; totalCount: number;
  pendingAmount: number; pendingCount: number;
  paidAmount: number; paidCount: number;
};

export default function BillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary]   = useState<Summary | null>(null);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    const auth = { headers: { Authorization: `Bearer ${token}` } } as RequestInit;

    Promise.all([
      fetch(`${API}/billing/invoices`, auth).then((r) => r.json()),
      fetch(`${API}/billing/summary`,  auth).then((r) => r.json()),
    ]).then(([inv, sum]) => {
      setInvoices(inv.data?.invoices ?? []);
      setSummary(sum.data ?? null);
    }).finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">Billing</h1>

      {/* Summary tiles */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
          <Tile label="Total Charged"   value={`₹${Number(summary.totalSpend).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}   sub={`${summary.totalCount} invoices`} />
          <Tile label="Paid"            value={`₹${Number(summary.paidAmount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}    sub={`${summary.paidCount} paid`} accent />
          <Tile label="Pending Payment" value={`₹${Number(summary.pendingAmount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`} sub={`${summary.pendingCount} pending`} warn={summary.pendingCount > 0} />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400">Loading invoices…</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3 text-left">Campaign</th>
                <th className="px-6 py-3 text-right">Monthly Budget</th>
                <th className="px-6 py-3 text-right">Fee (12%)</th>
                <th className="px-6 py-3 text-right">GST (18%)</th>
                <th className="px-6 py-3 text-right">Total</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-left">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-gray-50">
                  <td className="px-6 py-3">
                    <p className="font-medium text-gray-900">{inv.campaign.name}</p>
                    <p className="text-xs text-gray-400">{inv.campaign.platform} · ₹{inv.campaign.dailyBudget}/day</p>
                  </td>
                  <td className="px-6 py-3 text-right tabular-nums">₹{Number(inv.monthlyBudget).toLocaleString("en-IN")}</td>
                  <td className="px-6 py-3 text-right tabular-nums">₹{Number(inv.feeAmount).toFixed(2)}</td>
                  <td className="px-6 py-3 text-right tabular-nums">₹{Number(inv.gstAmount).toFixed(2)}</td>
                  <td className="px-6 py-3 text-right tabular-nums font-semibold">₹{Number(inv.totalCharged).toFixed(2)}</td>
                  <td className="px-6 py-3"><InvoiceStatus status={inv.status} /></td>
                  <td className="px-6 py-3 text-xs text-gray-400">
                    {new Date(inv.paidAt ?? inv.createdAt).toLocaleDateString("en-IN")}
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr><td colSpan={7} className="px-6 py-8 text-center text-sm text-gray-400">No invoices yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function InvoiceStatus({ status }: { status: Invoice["status"] }) {
  const styles = {
    PAID:    "bg-green-50 text-green-700",
    PENDING: "bg-amber-50 text-amber-700",
    WAIVED:  "bg-blue-50 text-blue-700",
    FAILED:  "bg-red-50 text-red-700",
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? "bg-gray-100 text-gray-500"}`}>
      {status}
    </span>
  );
}

function Tile({ label, value, sub, accent, warn }: { label: string; value: string; sub: string; accent?: boolean; warn?: boolean }) {
  const bg = accent ? "bg-emerald-50 border-emerald-200" : warn ? "bg-amber-50 border-amber-200" : "bg-white border-gray-100 shadow-sm";
  const textColor = accent ? "text-emerald-700" : warn ? "text-amber-700" : "text-gray-900";
  return (
    <div className={`rounded-xl border p-5 ${bg}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400 mb-1">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${textColor}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </div>
  );
}
