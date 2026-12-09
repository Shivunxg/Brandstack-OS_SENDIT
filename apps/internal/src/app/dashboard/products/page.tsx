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
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvResult, setCsvResult] = useState<{ created: number; skipped: number; errors: { row: number; message: string }[] } | null>(null);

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

  async function uploadCsv() {
    if (!csvFile) return;
    const token = localStorage.getItem("bs_token");
    setCsvUploading(true);
    setCsvResult(null);
    try {
      const text = await csvFile.text();
      const res = await fetch(`${API}/import/products`, {
        method: "POST",
        headers: { "Content-Type": "text/csv", Authorization: `Bearer ${token}` },
        body: text,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      setCsvResult(json.data);
      if (json.data.created > 0) {
        setStatusFilter("ALL");
      }
    } catch (err) {
      setCsvResult({ created: 0, skipped: 0, errors: [{ row: 0, message: err instanceof Error ? err.message : "Unknown error" }] });
    } finally {
      setCsvUploading(false);
    }
  }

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
            onClick={() => { setShowCsvImport(true); setCsvResult(null); setCsvFile(null); }}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
              <line x1="12" y1="11" x2="12" y2="17"/>
              <polyline points="9 14 12 11 15 14"/>
            </svg>
            Import CSV
          </button>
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

      {showCsvImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-xl">
            <h3 className="mb-1 text-lg font-bold text-gray-900">Import Products via CSV</h3>
            <p className="mb-4 text-sm text-gray-500">
              Upload a CSV file with columns: <span className="font-mono text-xs bg-gray-100 px-1 rounded">title</span>, <span className="font-mono text-xs bg-gray-100 px-1 rounded">price</span> (required) and optionally <span className="font-mono text-xs bg-gray-100 px-1 rounded">description</span>, <span className="font-mono text-xs bg-gray-100 px-1 rounded">comparePrice</span>, <span className="font-mono text-xs bg-gray-100 px-1 rounded">sku</span>, <span className="font-mono text-xs bg-gray-100 px-1 rounded">category</span>, <span className="font-mono text-xs bg-gray-100 px-1 rounded">imageUrl</span>, <span className="font-mono text-xs bg-gray-100 px-1 rounded">status</span>.
            </p>

            {!csvResult ? (
              <>
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 cursor-pointer hover:border-brand-400 hover:bg-brand-50 transition-colors">
                  <svg className="h-8 w-8 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="12" y1="11" x2="12" y2="17"/>
                    <polyline points="9 14 12 11 15 14"/>
                  </svg>
                  <span className="text-sm font-medium text-gray-600">
                    {csvFile ? csvFile.name : "Click to select a .csv file"}
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={() => setShowCsvImport(false)}
                    className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={uploadCsv}
                    disabled={!csvFile || csvUploading}
                    className="flex-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    {csvUploading ? "Uploading…" : "Upload & Import"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className={`rounded-xl p-5 mb-5 ${csvResult.created > 0 ? "bg-green-50 border border-green-200" : "bg-amber-50 border border-amber-200"}`}>
                  <div className="flex gap-6 text-sm font-medium">
                    <span className="text-green-700">{csvResult.created} created</span>
                    <span className="text-gray-500">{csvResult.skipped} skipped</span>
                  </div>
                  {csvResult.errors.length > 0 && (
                    <div className="mt-3 space-y-1 max-h-32 overflow-y-auto">
                      {csvResult.errors.map((e, i) => (
                        <p key={i} className="text-xs text-red-600">
                          {e.row > 0 ? `Row ${e.row}: ` : ""}{e.message}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => { setCsvResult(null); setCsvFile(null); }}
                    className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
                  >
                    Import Another
                  </button>
                  <button
                    onClick={() => { setShowCsvImport(false); setCsvResult(null); }}
                    className="flex-1 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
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
