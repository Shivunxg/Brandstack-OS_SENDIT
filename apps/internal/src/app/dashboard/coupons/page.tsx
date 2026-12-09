"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Coupon = {
  id: string; code: string; type: string; value: number;
  minOrderValue: number | null; maxDiscount: number | null;
  usageLimit: number | null; usageCount: number;
  expiresAt: string | null; isActive: boolean; createdAt: string;
};

const TYPE_LABEL: Record<string, string> = {
  PERCENTAGE:    "% Off",
  FLAT:          "₹ Off",
  FREE_SHIPPING: "Free Shipping",
};

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError]     = useState("");
  const [form, setForm] = useState({
    code: "", type: "PERCENTAGE", value: 10,
    minOrderValue: 0, usageLimit: "", expiresAt: "",
  });

  function token() { return localStorage.getItem("bs_token") ?? ""; }

  useEffect(() => {
    fetch(`${API}/coupons`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => r.json())
      .then((d) => setCoupons(d.data ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true); setError("");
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(coupon: Coupon) {
    const res = await fetch(`${API}/coupons/${coupon.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ isActive: !coupon.isActive }),
    });
    const json = await res.json();
    if (res.ok) setCoupons((prev) => prev.map((c) => c.id === coupon.id ? json.data : c));
  }

  async function deleteCoupon(id: string) {
    if (!confirm("Delete this coupon?")) return;
    await fetch(`${API}/coupons/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token()}` } });
    setCoupons((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">Coupons</h1>

      {/* Create form */}
      <div className="mb-6 rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-gray-700">New Coupon</h2>
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        <form onSubmit={createCoupon} className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div className="col-span-2 md:col-span-1">
            <label className="block text-xs text-gray-500 mb-1">Code *</label>
            <input
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
              required placeholder="SAVE20"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Type</label>
            <select
              value={form.type}
              onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none"
            >
              <option value="PERCENTAGE">Percentage Off</option>
              <option value="FLAT">Flat Amount Off</option>
              <option value="FREE_SHIPPING">Free Shipping</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">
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
            <label className="block text-xs text-gray-500 mb-1">Min Order ₹</label>
            <input
              type="number" value={form.minOrderValue}
              onChange={(e) => setForm((p) => ({ ...p, minOrderValue: Number(e.target.value) }))}
              min={0}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Usage Limit</label>
            <input
              type="number" value={form.usageLimit}
              onChange={(e) => setForm((p) => ({ ...p, usageLimit: e.target.value }))}
              min={1} placeholder="Unlimited"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Expires</label>
            <input
              type="date" value={form.expiresAt}
              onChange={(e) => setForm((p) => ({ ...p, expiresAt: e.target.value }))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
          </div>
          <div className="col-span-2 md:col-span-3 flex justify-end">
            <button
              type="submit" disabled={!form.code.trim() || creating}
              className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create Coupon"}
            </button>
          </div>
        </form>
      </div>

      {/* Table */}
      {loading ? (
        <p className="text-sm text-gray-400">Loading coupons…</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                {["Code", "Type", "Discount", "Min Order", "Uses", "Expires", "Status", ""].map((h) => (
                  <th key={h} className="px-5 py-3 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {coupons.map((c) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3 font-mono font-semibold text-gray-800">{c.code}</td>
                  <td className="px-5 py-3 text-gray-500">{TYPE_LABEL[c.type] ?? c.type}</td>
                  <td className="px-5 py-3 tabular-nums">
                    {c.type === "PERCENTAGE" ? `${c.value}%` : c.type === "FLAT" ? `₹${c.value}` : "—"}
                  </td>
                  <td className="px-5 py-3 tabular-nums">{c.minOrderValue ? `₹${c.minOrderValue}` : "—"}</td>
                  <td className="px-5 py-3 tabular-nums">
                    {c.usageCount}{c.usageLimit ? ` / ${c.usageLimit}` : ""}
                  </td>
                  <td className="px-5 py-3 text-xs text-gray-400">
                    {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString("en-IN") : "Never"}
                  </td>
                  <td className="px-5 py-3">
                    <button onClick={() => toggleActive(c)}
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${c.isActive ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-400"}`}>
                      {c.isActive ? "Active" : "Inactive"}
                    </button>
                  </td>
                  <td className="px-5 py-3">
                    <button onClick={() => deleteCoupon(c.id)} className="text-xs text-red-400 hover:text-red-600">Delete</button>
                  </td>
                </tr>
              ))}
              {coupons.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-gray-400">No coupons yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
