"use client";
import { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Coupon = {
  id: string; code: string; type: string; value: number;
  minOrderValue: number | null; maxDiscount: number | null;
  usageLimit: number | null; usageCount: number;
  expiresAt: string | null; isActive: boolean; createdAt: string;
};

type Toast = { id: number; msg: string; ok: boolean };

function token() { return localStorage.getItem("bs_token") ?? ""; }

function discountLabel(c: Coupon) {
  if (c.type === "PERCENTAGE") return `${c.value}% off`;
  if (c.type === "FLAT") return `₹${c.value} off`;
  return "Free shipping";
}

function typeBadgeCls(type: string) {
  if (type === "PERCENTAGE") return "bg-brand-50 text-amber-700 border-amber-200";
  if (type === "FLAT") return "bg-blue-50 text-blue-700 border-blue-200";
  return "bg-green-50 text-green-700 border-green-200";
}

function typeLabel(type: string) {
  if (type === "PERCENTAGE") return "% Off";
  if (type === "FLAT") return "₹ Off";
  return "Free Ship";
}

export default function CouponsPage() {
  const [coupons, setCoupons]   = useState<Coupon[]>([]);
  const [loading, setLoading]   = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [toasts, setToasts]     = useState<Toast[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [form, setForm] = useState({
    code: "", type: "PERCENTAGE", value: 10,
    minOrderValue: 0, usageLimit: "", expiresAt: "",
  });

  const toast = useCallback((msg: string, ok = true) => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, ok }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 4000);
  }, []);

  useEffect(() => {
    fetch(`${API}/coupons`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => r.json())
      .then((d) => setCoupons(d.data ?? []))
      .catch(() => toast("Failed to load coupons", false))
      .finally(() => setLoading(false));
  }, [toast]);

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        code:          form.code.toUpperCase(),
        type:          form.type,
        value:         Number(form.value),
        minOrderValue: Number(form.minOrderValue),
      };
      if (form.usageLimit) payload.usageLimit = Number(form.usageLimit);
      if (form.expiresAt)  payload.expiresAt  = new Date(form.expiresAt).toISOString();
      const res = await fetch(`${API}/coupons`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setCoupons((prev) => [json.data, ...prev]);
      setForm({ code: "", type: "PERCENTAGE", value: 10, minOrderValue: 0, usageLimit: "", expiresAt: "" });
      setShowForm(false);
      toast(`Coupon ${payload.code as string} created`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Something went wrong", false);
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(coupon: Coupon) {
    try {
      const res = await fetch(`${API}/coupons/${coupon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ isActive: !coupon.isActive }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setCoupons((prev) => prev.map((c) => c.id === coupon.id ? json.data : c));
      toast(`Coupon ${coupon.isActive ? "paused" : "activated"}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update coupon", false);
    }
  }

  async function deleteCoupon(id: string) {
    try {
      await fetch(`${API}/coupons/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      setCoupons((prev) => prev.filter((c) => c.id !== id));
      toast("Coupon deleted");
    } catch {
      toast("Failed to delete coupon", false);
    } finally {
      setConfirmId(null);
    }
  }

  const isExpired = (c: Coupon) => !!c.expiresAt && new Date(c.expiresAt) < new Date();
  const expiringSoon = (c: Coupon) => {
    if (!c.expiresAt) return false;
    const diff = new Date(c.expiresAt).getTime() - Date.now();
    return diff > 0 && diff < 3 * 24 * 60 * 60 * 1000;
  };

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
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Coupons</h1>
            <p className="text-sm text-gray-500 mt-0.5">Discount codes customers can use at checkout</p>
          </div>
          <button
            onClick={() => setShowForm((p) => !p)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
          >
            {showForm ? "✕ Cancel" : "+ New Coupon"}
          </button>
        </div>

        {/* Create form */}
        {showForm && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="text-sm font-semibold text-gray-900 mb-4">New Coupon</h2>
            <form onSubmit={createCoupon} className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="col-span-2 md:col-span-1">
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Code *</label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                    required placeholder="SAVE20"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Type</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white"
                  >
                    <option value="PERCENTAGE">Percentage Off</option>
                    <option value="FLAT">Flat Amount Off</option>
                    <option value="FREE_SHIPPING">Free Shipping</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">
                    {form.type === "PERCENTAGE" ? "Discount %" : form.type === "FLAT" ? "Discount ₹" : "Value"}
                  </label>
                  <input
                    type="number" value={form.value}
                    onChange={(e) => setForm((p) => ({ ...p, value: Number(e.target.value) }))}
                    min={0} max={form.type === "PERCENTAGE" ? 100 : undefined}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Min Order ₹</label>
                  <input
                    type="number" value={form.minOrderValue}
                    onChange={(e) => setForm((p) => ({ ...p, minOrderValue: Number(e.target.value) }))}
                    min={0}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Usage Limit</label>
                  <input
                    type="number" value={form.usageLimit}
                    onChange={(e) => setForm((p) => ({ ...p, usageLimit: e.target.value }))}
                    min={1} placeholder="Unlimited"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Expires on</label>
                  <input
                    type="date" value={form.expiresAt}
                    onChange={(e) => setForm((p) => ({ ...p, expiresAt: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!form.code.trim() || creating}
                  className="px-5 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50 transition-colors"
                >
                  {creating ? "Creating…" : "Create Coupon"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Coupons table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <h2 className="text-sm font-semibold text-gray-900">All Coupons</h2>
            {!loading && coupons.length > 0 && (
              <span className="text-xs text-gray-400">
                {coupons.filter((c) => c.isActive).length} active · {coupons.length} total
              </span>
            )}
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />)}
            </div>
          ) : coupons.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <span className="text-3xl">🏷️</span>
              <p className="text-sm font-medium text-gray-700">No coupons yet</p>
              <p className="text-xs text-gray-400">Create discount codes to run promotions</p>
              <button
                onClick={() => setShowForm(true)}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
              >
                + New Coupon
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Code</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Type</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Discount</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Min Order</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Uses</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">Expires</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {coupons.map((c) => {
                    const expired = isExpired(c);
                    const soon    = expiringSoon(c);
                    return (
                      <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-5 py-3.5">
                          <span className="font-mono font-semibold text-gray-900 tracking-wide">{c.code}</span>
                        </td>
                        <td className="px-5 py-3.5 hidden sm:table-cell">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${typeBadgeCls(c.type)}`}>
                            {typeLabel(c.type)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 font-medium text-gray-900 tabular-nums">
                          {discountLabel(c)}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-gray-500 tabular-nums hidden md:table-cell">
                          {c.minOrderValue ? `₹${c.minOrderValue}` : "—"}
                        </td>
                        <td className="px-5 py-3.5 hidden md:table-cell">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-900 tabular-nums font-medium">
                              {c.usageCount}{c.usageLimit ? ` / ${c.usageLimit}` : ""}
                            </span>
                            {c.usageLimit && c.usageLimit > 0 && (
                              <div className="w-16 h-1 rounded-full bg-gray-100 overflow-hidden">
                                <div
                                  className="h-full bg-brand-400 rounded-full"
                                  style={{ width: `${Math.min((c.usageCount / c.usageLimit) * 100, 100)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs hidden lg:table-cell">
                          {c.expiresAt ? (
                            <span className={expired ? "text-red-500 font-medium" : soon ? "text-amber-600 font-medium" : "text-gray-400"}>
                              {expired ? "Expired " : soon ? "Expires " : ""}
                              {new Date(c.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                            </span>
                          ) : (
                            <span className="text-gray-400">Never</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <button
                            onClick={() => toggleActive(c)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                              c.isActive && !expired
                                ? "bg-green-50 text-green-700 border-green-200 hover:bg-green-100"
                                : "bg-gray-100 text-gray-400 border-gray-200 hover:bg-gray-200"
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${c.isActive && !expired ? "bg-green-500" : "bg-gray-400"}`} />
                            {c.isActive && !expired ? "Active" : expired ? "Expired" : "Paused"}
                          </button>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {confirmId === c.id ? (
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-xs text-gray-500">Delete?</span>
                              <button onClick={() => deleteCoupon(c.id)} className="text-xs font-semibold text-red-600 hover:text-red-700">Yes</button>
                              <button onClick={() => setConfirmId(null)} className="text-xs text-gray-400 hover:text-gray-600">No</button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmId(c.id)}
                              className="text-xs text-gray-400 hover:text-red-500 transition-colors"
                            >
                              Delete
                            </button>
                          )}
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
