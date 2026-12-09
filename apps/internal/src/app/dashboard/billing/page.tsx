"use client";
import { useEffect, useState, useCallback } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Invoice = {
  id: string;
  monthlyBudget: number;
  feeRate: number;
  feeAmount: number;
  gstAmount: number;
  totalCharged: number;
  status: "PENDING" | "PAID" | "WAIVED" | "FAILED";
  razorpayOrderId: string | null;
  paidAt: string | null;
  createdAt: string;
  campaign: { id: string; name: string; platform: string; status: string; dailyBudget: number };
};

type Summary = {
  totalSpend: number; totalCount: number;
  pendingAmount: number; pendingCount: number;
  paidAmount: number; paidCount: number;
};

type RazorpayOptions = {
  key: string; amount: number; currency: string; order_id: string;
  name: string; description: string; image?: string;
  handler: (res: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  modal?: { ondismiss?: () => void };
};
// window.Razorpay type already declared in ads/page.tsx as Record<string,unknown>; cast locally
type RazorpayCtor = new (opts: RazorpayOptions) => { open(): void };

function fmt(n: number) {
  return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}
function fmtDec(n: number) {
  return "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function BillingPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary]   = useState<Summary | null>(null);
  const [loading, setLoading]   = useState(true);
  const [paying, setPaying]     = useState<string | null>(null);
  const [toast, setToast]       = useState<{ msg: string; ok: boolean } | null>(null);

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    const auth: RequestInit = { headers: { Authorization: `Bearer ${token}` } };
    setLoading(true);
    Promise.all([
      fetch(`${API}/billing/invoices`, auth).then((r) => r.json()),
      fetch(`${API}/billing/summary`, auth).then((r) => r.json()),
    ]).then(([inv, sum]) => {
      setInvoices(inv.data?.invoices ?? []);
      setSummary(sum.data ?? null);
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  // Load Razorpay checkout script once
  useEffect(() => {
    if (document.getElementById("rzp-script")) return;
    const s = document.createElement("script");
    s.id  = "rzp-script";
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    document.head.appendChild(s);
  }, []);

  async function payInvoice(invoice: Invoice) {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setPaying(invoice.id);
    try {
      const res = await fetch(`${API}/billing/invoices/${invoice.id}/pay`, {
        method:  "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to initiate payment");

      const { razorpayOrderId, razorpayKeyId, amount, description } = data.data;

      const opts: RazorpayOptions = {
        key:         razorpayKeyId,
        amount,
        currency:    "INR",
        order_id:    razorpayOrderId,
        name:        "BrandStack",
        description,
        theme:       { color: "#f59e0b" },
        modal:       { ondismiss: () => setPaying(null) },
        handler: async (rzRes) => {
          try {
            const vRes = await fetch(`${API}/billing/invoices/${invoice.id}/verify`, {
              method:  "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body:    JSON.stringify(rzRes),
            });
            const vData = await vRes.json();
            if (!vRes.ok || !vData.ok) throw new Error(vData.error ?? "Verification failed");
            showToast("Payment successful! Campaign is now active.", true);
            load();
          } catch (e) {
            showToast((e as Error).message, false);
          } finally {
            setPaying(null);
          }
        },
      };
      new (window.Razorpay as unknown as RazorpayCtor)(opts).open();
    } catch (e) {
      showToast((e as Error).message, false);
      setPaying(null);
    }
  }

  const pendingInvoices = invoices.filter((i) => i.status === "PENDING");

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg transition-all ${
          toast.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"
        }`}>
          {toast.ok ? (
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M20 6 9 17l-5-5"/>
            </svg>
          ) : (
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          )}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Billing</h1>
        <p className="text-sm text-gray-500 mt-0.5">Ad spend invoices and payment history</p>
      </div>

      {/* Pending payment alert */}
      {!loading && pendingInvoices.length > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5">
          <svg className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
            <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <div>
            <p className="text-sm font-semibold text-amber-800">
              {pendingInvoices.length} invoice{pendingInvoices.length > 1 ? "s" : ""} pending payment
            </p>
            <p className="text-xs text-amber-700 mt-0.5">
              Campaigns remain paused until fees are paid. Total due:{" "}
              <span className="font-semibold">
                {fmt(pendingInvoices.reduce((s, i) => s + Number(i.totalCharged), 0))}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Summary tiles */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <SummaryTile
            label="Total Charged"
            value={fmt(summary.totalSpend)}
            sub={`${summary.totalCount} invoice${summary.totalCount !== 1 ? "s" : ""}`}
            icon={
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5">
                <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
              </svg>
            }
          />
          <SummaryTile
            label="Paid"
            value={fmt(summary.paidAmount)}
            sub={`${summary.paidCount} paid`}
            variant="success"
            icon={
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            }
          />
          <SummaryTile
            label="Pending Payment"
            value={fmt(summary.pendingAmount)}
            sub={`${summary.pendingCount} pending`}
            variant={summary.pendingCount > 0 ? "warn" : "default"}
            icon={
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5">
                <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
              </svg>
            }
          />
        </div>
      )}

      {/* Fee explanation */}
      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-gray-700 mb-3">How billing works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          {[
            {
              step: "1",
              title: "Campaign created",
              desc: "When you launch a Meta campaign, we calculate 12% of your monthly ad budget as a platform fee.",
            },
            {
              step: "2",
              title: "Fee charged upfront",
              desc: "Platform fee (12%) + GST (18% on fee) is collected before the campaign goes live on Meta.",
            },
            {
              step: "3",
              title: "Campaign activates",
              desc: "Once payment is confirmed, your campaign status changes to Active and ads start running.",
            },
          ].map(({ step, title, desc }) => (
            <div key={step} className="flex gap-3">
              <div className="w-6 h-6 rounded-full bg-brand-500 text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                {step}
              </div>
              <div>
                <p className="font-medium text-gray-800">{title}</p>
                <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Invoice table */}
      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-sm font-semibold text-gray-700">Invoices</h2>
          {!loading && invoices.length > 0 && (
            <span className="text-xs text-gray-400">{invoices.length} total</span>
          )}
        </div>

        {loading ? (
          <div className="px-5 py-10 text-center text-sm text-gray-400">Loading…</div>
        ) : invoices.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <svg className="mx-auto h-10 w-10 text-gray-200 mb-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
            </svg>
            <p className="text-sm text-gray-500 font-medium">No invoices yet</p>
            <p className="text-xs text-gray-400 mt-1">Invoices appear when you launch a Meta campaign</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-100 bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-400">
                <tr>
                  <th className="px-5 py-3 text-left">Campaign</th>
                  <th className="px-5 py-3 text-right">Monthly Budget</th>
                  <th className="px-5 py-3 text-right">Fee (12%)</th>
                  <th className="px-5 py-3 text-right">GST (18%)</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-left">Status</th>
                  <th className="px-5 py-3 text-left">Date</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-gray-900 truncate max-w-[180px]">{inv.campaign.name}</p>
                      <p className="text-xs text-gray-400 mt-0.5 uppercase tracking-wide">
                        {inv.campaign.platform} · {fmtDec(inv.campaign.dailyBudget)}/day
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-gray-700">
                      {fmtDec(inv.monthlyBudget)}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-gray-700">
                      {fmtDec(inv.feeAmount)}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-gray-500">
                      {fmtDec(inv.gstAmount)}
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-gray-900">
                      {fmtDec(inv.totalCharged)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-gray-400 whitespace-nowrap">
                      {new Date(inv.paidAt ?? inv.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric", month: "short", year: "numeric",
                      })}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {inv.status === "PENDING" ? (
                        <button
                          disabled={paying === inv.id}
                          onClick={() => payInvoice(inv)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-60 transition-colors"
                        >
                          {paying === inv.id ? (
                            <>
                              <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                              </svg>
                              Processing…
                            </>
                          ) : (
                            <>
                              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
                              </svg>
                              Pay Now
                            </>
                          )}
                        </button>
                      ) : inv.status === "PAID" ? (
                        <span className="text-xs text-gray-400">—</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: Invoice["status"] }) {
  const styles: Record<string, string> = {
    PAID:    "bg-green-50 text-green-700 border-green-200",
    PENDING: "bg-amber-50 text-amber-700 border-amber-200",
    WAIVED:  "bg-blue-50  text-blue-700  border-blue-200",
    FAILED:  "bg-red-50   text-red-700   border-red-200",
  };
  const dots: Record<string, string> = {
    PAID:    "bg-green-500",
    PENDING: "bg-amber-500",
    WAIVED:  "bg-blue-500",
    FAILED:  "bg-red-500",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status] ?? "bg-gray-100 text-gray-500 border-gray-200"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dots[status] ?? "bg-gray-400"}`} />
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

function SummaryTile({
  label, value, sub, icon, variant = "default",
}: {
  label: string; value: string; sub: string;
  icon: React.ReactNode; variant?: "default" | "success" | "warn";
}) {
  const bg: Record<string, string> = {
    default: "bg-white border-gray-200",
    success: "bg-green-50 border-green-200",
    warn:    "bg-amber-50 border-amber-200",
  };
  const iconColor: Record<string, string> = {
    default: "text-gray-400",
    success: "text-green-500",
    warn:    "text-amber-500",
  };
  const valColor: Record<string, string> = {
    default: "text-gray-900",
    success: "text-green-700",
    warn:    "text-amber-700",
  };
  return (
    <div className={`rounded-xl border p-5 ${bg[variant]}`}>
      <div className="flex items-start justify-between mb-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</p>
        <span className={iconColor[variant]}>{icon}</span>
      </div>
      <p className={`text-2xl font-bold tabular-nums ${valColor[variant]}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-1">{sub}</p>
    </div>
  );
}
