"use client";
import { useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Collection = {
  id: string; title: string; handle: string;
  description: string | null; imageUrl: string | null;
  _count: { products: number }; createdAt: string;
};

export default function CollectionsPage() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading]         = useState(true);
  const [creating, setCreating]       = useState(false);
  const [form, setForm]               = useState({ title: "", description: "" });
  const [error, setError]             = useState("");

  function token() { return localStorage.getItem("bs_token") ?? ""; }

  useEffect(() => {
    fetch(`${API}/collections`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => r.json())
      .then((d) => setCollections(d.data ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function createCollection(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true); setError("");
    try {
      const res = await fetch(`${API}/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setCollections((prev) => [json.data, ...prev]);
      setForm({ title: "", description: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setCreating(false);
    }
  }

  async function deleteCollection(id: string) {
    if (!confirm("Delete this collection? Products will not be deleted.")) return;
    await fetch(`${API}/collections/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token()}` } });
    setCollections((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-xl font-bold text-gray-900">Collections</h1>

      {/* Create form */}
      <div className="mb-6 rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-gray-700">New Collection</h2>
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        <form onSubmit={createCollection} className="flex flex-wrap gap-3">
          <input
            placeholder="Collection name *"
            value={form.title}
            required
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
          <input
            placeholder="Description (optional)"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            className="flex-[2] rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
          <button
            type="submit"
            disabled={!form.title.trim() || creating}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </form>
      </div>

      {/* Collection grid */}
      {loading ? (
        <p className="text-sm text-gray-400">Loading collections…</p>
      ) : collections.length === 0 ? (
        <p className="text-sm text-gray-400">No collections yet. Create one to group products.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {collections.map((col) => (
            <div key={col.id} className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{col.title}</p>
                  <p className="text-xs text-gray-400 font-mono mt-0.5">{col.handle}</p>
                </div>
                <button
                  onClick={() => deleteCollection(col.id)}
                  className="text-xs text-red-400 hover:text-red-600 ml-2 shrink-0"
                >
                  Delete
                </button>
              </div>
              {col.description && <p className="text-xs text-gray-500 mb-2">{col.description}</p>}
              <p className="text-xs text-gray-400">{col._count.products} products</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
