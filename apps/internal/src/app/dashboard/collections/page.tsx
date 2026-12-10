"use client";
import { useCallback, useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Collection = {
  id: string; title: string; handle: string;
  description: string | null; imageUrl: string | null;
  _count: { products: number }; createdAt: string;
};

type Toast = { id: number; msg: string; ok: boolean };

function token() { return localStorage.getItem("bs_token") ?? ""; }

export default function CollectionsPage() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showForm, setShowForm]       = useState(false);
  const [creating, setCreating]       = useState(false);
  const [confirmId, setConfirmId]     = useState<string | null>(null);
  const [form, setForm]               = useState({ title: "", description: "", imageUrl: "" });
  const [toasts, setToasts]           = useState<Toast[]>([]);

  const toast = useCallback((msg: string, ok = true) => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, ok }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 4000);
  }, []);

  useEffect(() => {
    fetch(`${API}/collections`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => r.json())
      .then((d) => setCollections(d.data ?? []))
      .catch(() => toast("Failed to load collections", false))
      .finally(() => setLoading(false));
  }, [toast]);

  async function createCollection(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const payload: Record<string, unknown> = { title: form.title, description: form.description };
      if (form.imageUrl.trim()) payload.imageUrl = form.imageUrl.trim();
      const res = await fetch(`${API}/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setCollections((prev) => [json.data, ...prev]);
      setForm({ title: "", description: "", imageUrl: "" });
      setShowForm(false);
      toast("Collection created");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Something went wrong", false);
    } finally {
      setCreating(false);
    }
  }

  async function deleteCollection(id: string) {
    try {
      await fetch(`${API}/collections/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token()}` },
      });
      setCollections((prev) => prev.filter((c) => c.id !== id));
      toast("Collection deleted");
    } catch {
      toast("Failed to delete collection", false);
    } finally {
      setConfirmId(null);
    }
  }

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
            <h1 className="text-2xl font-bold text-gray-900">Collections</h1>
            <p className="text-sm text-gray-500 mt-0.5">Group products into themed collections for your storefront</p>
          </div>
          <button
            onClick={() => setShowForm((p) => !p)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
          >
            {showForm ? "✕ Cancel" : "+ New Collection"}
          </button>
        </div>

        {/* Create form */}
        {showForm && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h2 className="text-sm font-semibold text-gray-900 mb-4">New Collection</h2>
            <form onSubmit={createCollection} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Name *</label>
                  <input
                    placeholder="e.g. Summer Essentials"
                    value={form.title}
                    required
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1.5">Cover Image URL</label>
                  <input
                    placeholder="https://…"
                    value={form.imageUrl}
                    onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Description</label>
                <textarea
                  rows={2}
                  placeholder="Short description shown on the storefront (optional)"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 resize-none"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!form.title.trim() || creating}
                  className="px-5 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white disabled:opacity-50 transition-colors"
                >
                  {creating ? "Creating…" : "Create Collection"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Collection grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-32 bg-gray-200 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : collections.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 flex flex-col items-center gap-3 py-20 text-center">
            <span className="text-4xl">🗂️</span>
            <p className="text-sm font-medium text-gray-700">No collections yet</p>
            <p className="text-xs text-gray-400 max-w-xs">Collections help customers browse themed groups of products on your storefront.</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
            >
              + New Collection
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {collections.map((col) => (
              <div key={col.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                {col.imageUrl ? (
                  <img src={col.imageUrl} alt={col.title} className="w-full h-28 object-cover" />
                ) : (
                  <div className="w-full h-28 bg-gradient-to-br from-brand-50 to-amber-50 flex items-center justify-center">
                    <span className="text-3xl">🗂️</span>
                  </div>
                )}
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 text-sm truncate">{col.title}</p>
                      <p className="text-[11px] text-gray-400 font-mono mt-0.5 truncate">/{col.handle}</p>
                    </div>
                    <span className="shrink-0 inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                      {col._count.products} products
                    </span>
                  </div>
                  {col.description && (
                    <p className="text-xs text-gray-500 mt-2 line-clamp-2 leading-relaxed">{col.description}</p>
                  )}
                  <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between">
                    <p className="text-[11px] text-gray-400">
                      {new Date(col.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                    {confirmId === col.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500">Delete?</span>
                        <button onClick={() => deleteCollection(col.id)} className="text-xs font-semibold text-red-600 hover:text-red-700">Yes</button>
                        <button onClick={() => setConfirmId(null)} className="text-xs text-gray-400 hover:text-gray-600">No</button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmId(col.id)}
                        className="text-xs text-gray-400 hover:text-red-500 transition-colors"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
