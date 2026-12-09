"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { InstagramImportModal } from "./InstagramImportModal";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Product = {
  id: string;
  handle: string;
  title: string;
  price: string | number;
  compareAt: string | number | null;
  status: string;
  images: Array<{ url: string; alt?: string }>;
  variants: Array<{ stock: number }>;
  category: string | null;
  createdAt: string;
};

const STATUS_OPTS = ["ALL", "ACTIVE", "DRAFT", "ARCHIVED"];

const statusChip = (s: string) =>
  s === "ACTIVE"
    ? "bg-green-50 text-green-700"
    : s === "DRAFT"
    ? "bg-amber-50 text-amber-700"
    : "bg-gray-100 text-gray-500";

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [storeSlug, setStoreSlug] = useState("");
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    const qs = new URLSearchParams();
    if (statusFilter !== "ALL") qs.set("status", statusFilter);
    if (debouncedQ) qs.set("q", debouncedQ);
    fetch(`${API}/products/mine?${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then(({ data }) => {
        setProducts(data?.products ?? []);
        setTotal(data?.total ?? 0);
        setStoreSlug(data?.storeSlug ?? "");
      })
      .finally(() => setLoading(false));
  }, [statusFilter, debouncedQ]);

  async function deleteProduct(id: string, title: string) {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    const token = localStorage.getItem("bs_token");
    await fetch(`${API}/products/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    setProducts((prev) => prev.filter((p) => p.id !== id));
    setTotal((t) => t - 1);
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Products</h1>
          <p className="text-sm text-gray-400 mt-0.5">{total} total</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowImport(true)}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
              <circle cx="12" cy="12" r="4"/>
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>
            </svg>
            Import from Instagram
          </button>
          <Link
            href="/dashboard/products/new"
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
          >
            + Add Product
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {STATUS_OPTS.map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                statusFilter === s
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder="Search products…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="ml-auto w-56 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-300"
        />
      </div>

      {showImport && (
        <InstagramImportModal
          onClose={() => setShowImport(false)}
          onSaved={() => { setShowImport(false); setStatusFilter("ALL"); }}
        />
      )}

      {loading ? (
        <p className="py-12 text-center text-sm text-gray-400">Loading…</p>
      ) : products.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-gray-200 py-16 text-center">
          <p className="text-sm text-gray-400">No products found.</p>
          <Link
            href="/dashboard/products/new"
            className="mt-3 inline-block text-sm font-medium text-brand-600 hover:text-brand-700"
          >
            Add your first product →
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-5 py-3 text-left">Product</th>
                <th className="px-5 py-3 text-left">Status</th>
                <th className="px-5 py-3 text-left hidden md:table-cell">Category</th>
                <th className="px-5 py-3 text-right">Price</th>
                <th className="px-5 py-3 text-right">Stock</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {products.map((p) => {
                const img = p.images?.[0]?.url;
                const totalStock = p.variants?.reduce((s, v) => s + (v.stock ?? 0), 0) ?? 0;
                const compareAt = p.compareAt ? Number(p.compareAt) : null;
                return (
                  <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                          {img ? (
                            <Image src={img} alt={p.title} fill className="object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-gray-300 text-xs">img</div>
                          )}
                        </div>
                        <div>
                          <Link
                            href={`/dashboard/products/${p.id}`}
                            className="font-medium text-gray-900 hover:text-brand-700"
                          >
                            {p.title}
                          </Link>
                          {storeSlug && (
                            <p className="text-xs text-gray-400 font-mono">
                              /s/{storeSlug}/{p.handle}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${statusChip(p.status)}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-gray-500 hidden md:table-cell">
                      {p.category ?? "—"}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      <span className="font-semibold">₹{Number(p.price).toLocaleString("en-IN")}</span>
                      {compareAt && compareAt > Number(p.price) && (
                        <span className="ml-1.5 text-xs text-gray-400 line-through">
                          ₹{compareAt.toLocaleString("en-IN")}
                        </span>
                      )}
                    </td>
                    <td className={`px-5 py-3 text-right tabular-nums font-medium ${totalStock === 0 ? "text-red-500" : "text-gray-700"}`}>
                      {totalStock}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/dashboard/products/${p.id}`}
                          className="text-xs font-medium text-brand-600 hover:text-brand-800"
                        >
                          Edit
                        </Link>
                        <button
                          onClick={() => deleteProduct(p.id, p.title)}
                          className="text-xs font-medium text-red-400 hover:text-red-600"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
