"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { InstagramImportModal } from "./InstagramImportModal";
import { MarketplaceImportModal } from "./MarketplaceImportModal";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Product = {
  id: string;
  handle: string;
  title: string;
  price: string | number;
  compareAt: string | number | null;
  status: string;
  images: Array<{ url: string; alt?: string }>;
  variants: Array<{ id: string; stock: number; price: string | number }>;
  category: string | null;
  createdAt: string;
};

const STATUS_OPTS = ["ALL", "ACTIVE", "DRAFT", "ARCHIVED"] as const;

const STATUS_STYLE: Record<string, string> = {
  ACTIVE:   "bg-green-50 text-green-700 border-green-200",
  DRAFT:    "bg-amber-50 text-amber-700 border-amber-200",
  ARCHIVED: "bg-gray-100 text-gray-500 border-gray-200",
};

function fmt(n: number) {
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export default function ProductsPage() {
  const [products, setProducts]   = useState<Product[]>([]);
  const [storeSlug, setStoreSlug] = useState("");
  const [total, setTotal]         = useState(0);
  const [loading, setLoading]     = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [q, setQ]                 = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [showImport, setShowImport]       = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [showUrlImport, setShowUrlImport] = useState(false);
  const [csvFile, setCsvFile]     = useState<File | null>(null);
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvResult, setCsvResult] = useState<{ created: number; skipped: number; errors: { row: number; message: string }[] } | null>(null);
  const [deleting, setDeleting]   = useState<string | null>(null);
  const [toast, setToast]         = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimer                = useRef<ReturnType<typeof setTimeout>>();

  const showToast = useCallback((ok: boolean, text: string) => {
    clearTimeout(toastTimer.current);
    setToast({ ok, text });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;
    setLoading(true);
    const qs = new URLSearchParams();
    if (statusFilter !== "ALL") qs.set("status", statusFilter);
    if (debouncedQ) qs.set("q", debouncedQ);
    fetch(`${API}/products/mine?${qs}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => {
        setProducts(data?.products ?? []);
        setTotal(data?.total ?? 0);
        setStoreSlug(data?.storeSlug ?? "");
      })
      .finally(() => setLoading(false));
  }, [statusFilter, debouncedQ]);

  useEffect(() => { load(); }, [load]);

  async function quickStatus(id: string, status: string) {
    const token = localStorage.getItem("bs_token");
    const res = await fetch(`${API}/products/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      showToast(true, `Product ${status.toLowerCase()}.`);
      load();
    } else {
      showToast(false, "Update failed");
    }
  }

  async function deleteProduct(id: string, title: string) {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    setDeleting(id);
    const token = localStorage.getItem("bs_token");
    try {
      await fetch(`${API}/products/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setProducts((prev) => prev.filter((p) => p.id !== id));
      setTotal((t) => t - 1);
      showToast(true, `"${title}" deleted.`);
    } catch {
      showToast(false, "Delete failed");
    } finally {
      setDeleting(null);
    }
  }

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
      const json = await res.json() as { ok?: boolean; data?: typeof csvResult; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      setCsvResult(json.data ?? null);
      if ((json.data?.created ?? 0) > 0) {
        setStatusFilter("ALL");
        load();
      }
    } catch (err) {
      setCsvResult({ created: 0, skipped: 0, errors: [{ row: 0, message: err instanceof Error ? err.message : "Unknown error" }] });
    } finally {
      setCsvUploading(false);
    }
  }

  const outOfStock = products.filter((p) => p.variants.reduce((s, v) => s + (v.stock ?? 0), 0) === 0).length;
  const draftCount = products.filter((p) => p.status === "DRAFT").length;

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

      <div className="p-8 max-w-6xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Products</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {total} total
              {outOfStock > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-red-600 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  {outOfStock} out of stock
                </span>
              )}
              {draftCount > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-amber-700 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {draftCount} draft
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => { setShowCsvImport(true); setCsvResult(null); setCsvFile(null); }}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="12" y1="11" x2="12" y2="17"/>
                <polyline points="9 14 12 11 15 14"/>
              </svg>
              Import CSV
            </button>
            <button
              onClick={() => setShowUrlImport(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
              Import from URL
            </button>
            <button
              onClick={() => setShowImport(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
                <circle cx="12" cy="12" r="4"/>
                <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>
              </svg>
              From Instagram
            </button>
            <Link
              href="/dashboard/products/new"
              className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Add Product
            </Link>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex gap-1.5">
            {STATUS_OPTS.map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  statusFilter === s
                    ? "bg-gray-900 text-white border-gray-900"
                    : "bg-white text-gray-500 border-gray-200 hover:border-gray-400"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2 bg-white rounded-lg border border-gray-200 px-3 py-1.5">
            <svg className="h-3.5 w-3.5 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              type="search"
              placeholder="Search products…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-48 text-sm text-gray-700 placeholder-gray-400 focus:outline-none bg-transparent"
            />
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {loading ? (
            <div className="py-20 text-center text-sm text-gray-400">Loading products…</div>
          ) : products.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center mb-3">
                <svg className="h-5 w-5 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/>
                  <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>
                </svg>
              </div>
              <p className="text-sm font-medium text-gray-600">No products found</p>
              <p className="text-xs text-gray-400 mt-1">Add your first product or import from Instagram</p>
              <Link
                href="/dashboard/products/new"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Add Product
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead className="border-b border-gray-100 bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Product</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Status</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 hidden md:table-cell">Category</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Price</th>
                    <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Stock</th>
                    <th className="px-5 py-3 w-28"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {products.map((p) => {
                    const img        = p.images?.[0]?.url;
                    const totalStock = p.variants?.reduce((s, v) => s + (v.stock ?? 0), 0) ?? 0;
                    const compareAt  = p.compareAt ? Number(p.compareAt) : null;
                    const isDeleting = deleting === p.id;
                    return (
                      <tr key={p.id} className="hover:bg-gray-50 transition-colors group">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-gray-100 border border-gray-100">
                              {img ? (
                                <Image src={img} alt={p.title} fill className="object-cover" />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center">
                                  <svg className="h-4 w-4 text-gray-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                    <rect x="3" y="3" width="18" height="18" rx="2"/>
                                    <path d="m21 15-5-5L5 21"/>
                                    <circle cx="8.5" cy="8.5" r="1.5"/>
                                  </svg>
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`/dashboard/products/${p.id}`}
                                className="font-semibold text-gray-900 hover:text-brand-600 transition-colors line-clamp-1"
                              >
                                {p.title}
                              </Link>
                              {storeSlug && (
                                <p className="text-[11px] text-gray-400 font-mono mt-0.5 truncate">
                                  /s/{storeSlug}/{p.handle}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-1.5">
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${
                              STATUS_STYLE[p.status] ?? "bg-gray-100 text-gray-500 border-gray-200"
                            }`}>
                              {p.status}
                            </span>
                            {p.status === "DRAFT" && (
                              <button
                                onClick={() => quickStatus(p.id, "ACTIVE")}
                                className="text-[10px] text-gray-400 hover:text-green-600 transition-colors opacity-0 group-hover:opacity-100"
                              >
                                Publish
                              </button>
                            )}
                            {p.status === "ACTIVE" && (
                              <button
                                onClick={() => quickStatus(p.id, "DRAFT")}
                                className="text-[10px] text-gray-400 hover:text-amber-600 transition-colors opacity-0 group-hover:opacity-100"
                              >
                                Unpublish
                              </button>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-3.5 text-xs text-gray-500 hidden md:table-cell">
                          {p.category ?? <span className="text-gray-300">—</span>}
                        </td>

                        <td className="px-5 py-3.5 text-right">
                          <span className="font-semibold text-gray-900 tabular-nums">{fmt(Number(p.price))}</span>
                          {compareAt && compareAt > Number(p.price) && (
                            <span className="ml-1.5 text-xs text-gray-400 line-through tabular-nums">
                              {fmt(compareAt)}
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-right">
                          <span className={`text-sm font-semibold tabular-nums ${
                            totalStock === 0 ? "text-red-500" : totalStock <= 5 ? "text-amber-600" : "text-gray-700"
                          }`}>
                            {totalStock}
                          </span>
                          {p.variants.length > 1 && (
                            <span className="ml-1 text-[10px] text-gray-400">{p.variants.length}v</span>
                          )}
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-3">
                            <Link
                              href={`/dashboard/products/${p.id}`}
                              className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                            >
                              Edit
                            </Link>
                            <button
                              onClick={() => deleteProduct(p.id, p.title)}
                              disabled={isDeleting}
                              className="text-xs font-medium text-red-400 hover:text-red-600 disabled:opacity-40"
                            >
                              {isDeleting ? "…" : "Delete"}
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
      </div>

      {/* Marketplace URL import */}
      {showUrlImport && (
        <MarketplaceImportModal
          onClose={() => setShowUrlImport(false)}
          onSaved={() => { setShowUrlImport(false); setStatusFilter("ALL"); load(); showToast(true, "Product imported from marketplace."); }}
        />
      )}

      {/* Instagram import */}
      {showImport && (
        <InstagramImportModal
          onClose={() => setShowImport(false)}
          onSaved={() => { setShowImport(false); setStatusFilter("ALL"); load(); showToast(true, "Products imported from Instagram."); }}
        />
      )}

      {/* CSV import modal */}
      {showCsvImport && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">Import via CSV</h3>
              <button onClick={() => setShowCsvImport(false)} className="text-gray-400 hover:text-gray-600">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              Required columns:{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">title</code>,{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">price</code>.
              Optional:{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">description</code>,{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">comparePrice</code>,{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">sku</code>,{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">category</code>,{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">imageUrl</code>,{" "}
              <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded font-mono">status</code>.
            </p>

            {!csvResult ? (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 p-8 cursor-pointer hover:border-brand-400 hover:bg-brand-50 transition-colors">
                  <svg className="h-7 w-7 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="12" y1="11" x2="12" y2="17"/>
                    <polyline points="9 14 12 11 15 14"/>
                  </svg>
                  <span className="text-sm font-medium text-gray-600">
                    {csvFile ? csvFile.name : "Click to select a .csv file"}
                  </span>
                  <span className="text-xs text-gray-400">{csvFile ? `${(csvFile.size / 1024).toFixed(1)} KB` : "CSV format"}</span>
                  <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)} />
                </label>
                <div className="flex gap-3">
                  <button onClick={() => setShowCsvImport(false)}
                    className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">
                    Cancel
                  </button>
                  <button onClick={uploadCsv} disabled={!csvFile || csvUploading}
                    className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors">
                    {csvUploading ? "Importing…" : "Import"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className={`rounded-xl p-4 border ${csvResult.created > 0 ? "bg-green-50 border-green-200" : "bg-amber-50 border-amber-200"}`}>
                  <div className="flex gap-6 text-sm font-semibold mb-2">
                    <span className="text-green-700">{csvResult.created} created</span>
                    <span className="text-gray-500">{csvResult.skipped} skipped</span>
                  </div>
                  {csvResult.errors.length > 0 && (
                    <div className="mt-2 space-y-1 max-h-32 overflow-y-auto">
                      {csvResult.errors.map((e, i) => (
                        <p key={i} className="text-xs text-red-600">
                          {e.row > 0 ? `Row ${e.row}: ` : ""}{e.message}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-3">
                  <button onClick={() => { setCsvResult(null); setCsvFile(null); }}
                    className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50">
                    Import Another
                  </button>
                  <button onClick={() => { setShowCsvImport(false); setCsvResult(null); }}
                    className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 transition-colors">
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
