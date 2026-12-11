"use client";
import { useCallback, useEffect, useState } from "react";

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

type WalletTx = {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  description: string | null;
  createdAt: string;
  razorpayPaymentId: string | null;
};

type WalletData = {
  balance: number;
  graceUntil: string | null;
  transactions: WalletTx[];
};

type PlanKey = "GROWTH" | "SCALE" | "SAAS";

const PLANS: { key: PlanKey; name: string; price: string; priceNote: string; fee: string; feeNote: string; highlight?: boolean }[] = [
  {
    key:       "GROWTH",
    name:      "Growth",
    price:     "₹0",
    priceNote: "No monthly subscription",
    fee:       "3.5% GMV",
    feeNote:   "Platform fee on delivered orders + 18% GST",
  },
  {
    key:       "SCALE",
    name:      "Scale",
    price:     "1% GMV",
    priceNote: "On delivered orders",
    fee:       "1% GMV",
    feeNote:   "Lower rate as you grow — no flat subscription",
    highlight: true,
  },
  {
    key:       "SAAS",
    name:      "Self-serve",
    price:     "₹1,999",
    priceNote: "Per month + 18% GST",
    fee:       "Flat subscription",
    feeNote:   "No % fee on orders — ideal for white-label resellers",
  },
];

type RazorpayOptions = {
  key: string; amount: number; currency: string; order_id: string;
  name: string; description: string;
  handler: (res: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
  theme?: { color?: string };
  modal?: { ondismiss?: () => void };
};
type RazorpayCtor = new (opts: RazorpayOptions) => { open(): void };

type Toast = { id: number; msg: string; ok: boolean };

function fmt(n: number) {
  return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}
function fmtDec(n: number) {
  return "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const TOPUP_PRESETS = [500, 1000, 2000, 5000];

export default function BillingPage() {
  const [invoices, setInvoices]   = useState<Invoice[]>([]);
  const [summary, setSummary]     = useState<Summary | null>(null);
  const [wallet, setWallet]       = useState<WalletData | null>(null);
  const [storePlan, setStorePlan] = useState<PlanKey>("GROWTH");
  const [loading, setLoading]     = useState(true);
  const [paying, setPaying]       = useState<string | null>(null);
  const [topping, setTopping]     = useState(false);
  const [topupAmt, setTopupAmt]   = useState<number | "">(1000);
  const [showTopup, setShowTopup] = useState(false);
  const [toasts, setToasts]       = useState<Toast[]>([]);

  const toast = useCallback((msg: string, ok = true) => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, ok }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 4000);
  }, []);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    const auth: RequestInit = { headers: { Authorization: `Bearer ${token}` } };
    setLoading(true);
    Promise.all([
      fetch(`${API}/billing/invoices`, auth).then((r) => r.json()),
      fetch(`${API}/billing/summary`, auth).then((r) => r.json()),
      fetch(`${API}/stores/me`, auth).then((r) => r.json()),
      fetch(`${API}/billing/wallet`, auth).then((r) => r.json()),
    ])
      .then(([inv, sum, store, wal]) => {
        setInvoices(inv.data?.invoices ?? []);
        setSummary(sum.data ?? null);
        setWallet(wal.data ?? null);
        const p = store.data?.plan as string | undefined;
        if (p === "GROWTH" || p === "SCALE" || p === "SAAS") setStorePlan(p);
      })
      .catch(() => toast("Failed to load billing data", false))
      .finally(() => setLoading(false));
  }, [toast]);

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
            toast("Payment successful! Campaign is now active.", true);
            load();
          } catch (e) {
            toast((e as Error).message, false);
          } finally {
            setPaying(null);
          }
        },
      };
      new (window.Razorpay as unknown as RazorpayCtor)(opts).open();
    } catch (e) {
      toast((e as Error).message, false);
      setPaying(null);
    }
  }

  async function topupWallet() {
    const amount = Number(topupAmt);
    if (!amount || amount < 100) { toast("Minimum top-up is ₹100", false); return; }
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setTopping(true);
    try {
      const res = await fetch(`${API}/billing/wallet/topup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed to initiate top-up");
      const { razorpayOrderId, razorpayKeyId, amount: paise, txId } = data.data;
      const opts: RazorpayOptions = {
        key:         razorpayKeyId,
        amount:      paise,
        currency:    "INR",
        order_id:    razorpayOrderId,
        name:        "BrandStack",
        description: `Wallet top-up ₹${amount}`,
        theme:       { color: "#f59e0b" },
        modal:       { ondismiss: () => setTopping(false) },
        handler: async (rzRes) => {
          try {
            const vRes = await fetch(`${API}/billing/wallet/topup/verify`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ ...rzRes, txId }),
            });
            const vData = await vRes.json();
            if (!vRes.ok || !vData.ok) throw new Error(vData.error ?? "Verification failed");
            toast(`₹${amount} added to wallet!`, true);
            setShowTopup(false);
            load();
          } catch (e) {
            toast((e as Error).message, false);
          } finally {
            setTopping(false);
          }
        },
      };
      new (window.Razorpay as unknown as RazorpayCtor)(opts).open();
    } catch (e) {
      toast((e as Error).message, false);
      setTopping(false);
    }
  }

  const pendingInvoices = invoices.filter((i) => i.status === "PENDING");
  const pendingTotal    = pendingInvoices.reduce((s, i) => s + Number(i.totalCharged), 0);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Toasts */}
      <div className="fixed top-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto px-4 py-2.5 rounded-full text-sm font-medium shadow-lg ${t.ok ? "bg-green-600 text-white" : "bg-red-600 text-white"}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Billing</h1>
          <p className="text-sm text-gray-500 mt-0.5">Ad campaign invoices and payment history</p>
        </div>

        {/* Wallet */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Platform Wallet</h2>
              <p className="text-xs text-gray-500 mt-0.5">Prepaid balance auto-deducted on each delivered order</p>
            </div>
            <button
              onClick={() => setShowTopup((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 transition-colors"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Add Money
            </button>
          </div>

          <div className="px-6 py-5">
            {/* Balance row */}
            <div className="flex items-end gap-4 mb-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Available Balance</p>
                {loading ? (
                  <div className="h-10 w-32 bg-gray-200 rounded-lg animate-pulse" />
                ) : (
                  <p className={`text-4xl font-extrabold tabular-nums ${
                    (wallet?.balance ?? 0) < 0   ? "text-red-600" :
                    (wallet?.balance ?? 0) < 500 ? "text-amber-600" :
                    "text-gray-900"
                  }`}>
                    {fmtDec(wallet?.balance ?? 0)}
                  </p>
                )}
              </div>
              {!loading && wallet?.graceUntil && (
                <div className="mb-1 flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                  Grace until {new Date(wallet.graceUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </div>
              )}
              {!loading && !wallet?.graceUntil && (wallet?.balance ?? 0) < 500 && (wallet?.balance ?? 0) >= 0 && (
                <div className="mb-1 flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                  Low balance — add money to avoid disruption
                </div>
              )}
            </div>

            {/* Top-up panel */}
            {showTopup && (
              <div className="mb-5 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-xs font-semibold text-gray-700 mb-3">Select amount to add</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {TOPUP_PRESETS.map((p) => (
                    <button
                      key={p}
                      onClick={() => setTopupAmt(p)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        topupAmt === p
                          ? "border-brand-500 bg-brand-50 text-brand-700"
                          : "border-gray-300 bg-white text-gray-700 hover:border-brand-400"
                      }`}
                    >
                      ₹{p.toLocaleString("en-IN")}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 max-w-[160px]">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-500 font-medium">₹</span>
                    <input
                      type="number"
                      min={100}
                      step={100}
                      value={topupAmt}
                      onChange={(e) => setTopupAmt(e.target.value === "" ? "" : Number(e.target.value))}
                      className="w-full rounded-lg border border-gray-300 py-1.5 pl-7 pr-3 text-xs focus:border-brand-400 focus:outline-none"
                      placeholder="Custom amount"
                    />
                  </div>
                  <button
                    disabled={topping || !topupAmt || Number(topupAmt) < 100}
                    onClick={topupWallet}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-60 transition-colors"
                  >
                    {topping ? (
                      <>
                        <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                        </svg>
                        Processing…
                      </>
                    ) : "Pay & Add"}
                  </button>
                  <button onClick={() => setShowTopup(false)} className="text-xs text-gray-400 hover:text-gray-600">Cancel</button>
                </div>
              </div>
            )}

            {/* Transaction history */}
            {loading ? (
              <div className="space-y-2">
                {[0,1,2].map((i) => <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />)}
              </div>
            ) : !wallet?.transactions?.length ? (
              <p className="text-xs text-gray-400 py-4 text-center">No transactions yet — your wallet history will appear here</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="pb-2 text-left text-xs font-semibold text-gray-400">Description</th>
                      <th className="pb-2 text-right text-xs font-semibold text-gray-400">Amount</th>
                      <th className="pb-2 text-right text-xs font-semibold text-gray-400">Balance After</th>
                      <th className="pb-2 text-left text-xs font-semibold text-gray-400 pl-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {wallet.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 text-xs text-gray-700">
                          {tx.description ?? tx.type}
                          {!tx.razorpayPaymentId && tx.type === "TOPUP" && (
                            <span className="ml-2 text-[10px] font-medium text-amber-600 uppercase tracking-wide">pending</span>
                          )}
                        </td>
                        <td className={`py-2.5 text-right text-xs font-semibold tabular-nums ${Number(tx.amount) >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {Number(tx.amount) >= 0 ? "+" : ""}{fmtDec(tx.amount)}
                        </td>
                        <td className="py-2.5 text-right text-xs tabular-nums text-gray-500">{fmtDec(tx.balanceAfter)}</td>
                        <td className="py-2.5 pl-4 text-xs text-gray-400 whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Subscription plan */}
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Subscription Plan</h2>
              <p className="text-xs text-gray-500 mt-0.5">Your current billing model for the BrandStack platform</p>
            </div>
            <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-amber-700">
              Current: {PLANS.find((p) => p.key === storePlan)?.name}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {PLANS.map((plan) => {
              const active = plan.key === storePlan;
              return (
                <div
                  key={plan.key}
                  className={`relative rounded-xl border-2 p-5 transition-colors ${
                    active
                      ? "border-brand-500 bg-brand-50"
                      : "border-gray-200 bg-gray-50 hover:border-gray-300"
                  }`}
                >
                  {plan.highlight && !active && (
                    <span className="absolute -top-2.5 left-4 inline-flex items-center rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white uppercase tracking-wide">
                      Popular
                    </span>
                  )}
                  {active && (
                    <span className="absolute -top-2.5 left-4 inline-flex items-center rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold text-white uppercase tracking-wide">
                      Active
                    </span>
                  )}
                  <p className="text-sm font-bold text-gray-900 mb-1">{plan.name}</p>
                  <p className="text-2xl font-extrabold text-gray-900 tabular-nums">{plan.price}</p>
                  <p className="text-xs text-gray-500 mt-0.5 mb-3">{plan.priceNote}</p>
                  <div className="border-t border-gray-200 pt-3">
                    <p className="text-xs font-semibold text-gray-700">{plan.fee}</p>
                    <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">{plan.feeNote}</p>
                  </div>
                  {!active && (
                    <button className="mt-4 w-full rounded-lg border border-gray-300 bg-white py-1.5 text-xs font-semibold text-gray-700 hover:border-brand-400 hover:text-brand-600 transition-colors">
                      Switch to {plan.name}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-gray-400">To change your plan, contact <a href="mailto:support@brandstack.in" className="text-brand-600 hover:underline">support@brandstack.in</a> or use the Switch button above to request a change.</p>
        </div>

        {/* Pending payment alert */}
        {!loading && pendingInvoices.length > 0 && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5">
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
                <span className="font-semibold">{fmt(pendingTotal)}</span>
              </p>
            </div>
          </div>
        )}

        {/* Summary tiles */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => <div key={i} className="h-28 bg-gray-200 rounded-xl animate-pulse" />)}
          </div>
        ) : summary && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SummaryTile
              label="Total Charged"
              value={fmt(summary.totalSpend)}
              sub={`${summary.totalCount} invoice${summary.totalCount !== 1 ? "s" : ""}`}
              variant="default"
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

        {/* How billing works */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">How billing works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: "1",
                title: "Campaign created",
                desc: "When you launch a Meta campaign, we calculate 12% of your monthly ad budget as the platform management fee.",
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
                  <p className="text-sm font-medium text-gray-800">{title}</p>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Invoices table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <h2 className="text-sm font-semibold text-gray-900">Invoices</h2>
            {!loading && invoices.length > 0 && (
              <span className="text-xs text-gray-400">{invoices.length} total</span>
            )}
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-12 bg-gray-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : invoices.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <svg className="h-10 w-10 text-gray-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
              </svg>
              <p className="text-sm font-medium text-gray-700">No invoices yet</p>
              <p className="text-xs text-gray-400">Invoices appear when you launch a Meta campaign</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Campaign</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Monthly Budget</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Fee (12%)</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">GST (18%)</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Date</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-gray-900 truncate max-w-[180px]">{inv.campaign.name}</p>
                        <p className="text-xs text-gray-400 mt-0.5 uppercase tracking-wide">
                          {inv.campaign.platform} · {fmtDec(inv.campaign.dailyBudget)}/day
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-gray-700">{fmtDec(inv.monthlyBudget)}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-gray-700">{fmtDec(inv.feeAmount)}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-gray-500">{fmtDec(inv.gstAmount)}</td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-gray-900">{fmtDec(inv.totalCharged)}</td>
                      <td className="px-5 py-3.5"><StatusBadge status={inv.status} /></td>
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
    </div>
  );
}

function StatusBadge({ status }: { status: Invoice["status"] }) {
  const cls =
    status === "PAID"    ? "bg-green-50 text-green-700 border-green-200" :
    status === "PENDING" ? "bg-amber-50 text-amber-700 border-amber-200" :
    status === "WAIVED"  ? "bg-blue-50 text-blue-700 border-blue-200" :
    status === "FAILED"  ? "bg-red-50 text-red-700 border-red-200" :
                           "bg-gray-100 text-gray-500 border-gray-200";
  const dot =
    status === "PAID"    ? "bg-green-500" :
    status === "PENDING" ? "bg-amber-500" :
    status === "WAIVED"  ? "bg-blue-500" :
    status === "FAILED"  ? "bg-red-500" :
                           "bg-gray-400";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}

function SummaryTile({
  label, value, sub, icon, variant,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  variant: "default" | "success" | "warn";
}) {
  const bg       = variant === "success" ? "bg-green-50 border-green-200" : variant === "warn" ? "bg-amber-50 border-amber-200" : "bg-white border-gray-200";
  const iconCls  = variant === "success" ? "text-green-500" : variant === "warn" ? "text-amber-500" : "text-gray-400";
  const valCls   = variant === "success" ? "text-green-700" : variant === "warn" ? "text-amber-700" : "text-gray-900";
  return (
    <div className={`rounded-xl border p-5 ${bg}`}>
      <div className="flex items-start justify-between mb-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</p>
        <span className={iconCls}>{icon}</span>
      </div>
      <p className={`text-2xl font-bold tabular-nums ${valCls}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-1">{sub}</p>
    </div>
  );
}
