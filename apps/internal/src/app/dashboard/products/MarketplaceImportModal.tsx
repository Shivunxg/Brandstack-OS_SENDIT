"use client";
import { useState } from "react";
import Image from "next/image";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type MarketplaceData = {
  title: string;
  description: string;
  price: number | null;
  imageUrl: string;
  sourceUrl: string;
  sourceType: string;
};

type Props = { onClose: () => void; onSaved: () => void };

const SOURCE_LABEL: Record<string, string> = {
  amazon:   "Amazon",
  flipkart: "Flipkart",
  meesho:   "Meesho",
};

export function MarketplaceImportModal({ onClose, onSaved }: Props) {
  const [url, setUrl]           = useState("");
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [product, setProduct]   = useState<MarketplaceData | null>(null);

  const [title, setTitle]           = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice]           = useState("");
  const [compareAt, setCompareAt]   = useState("");
  const [category, setCategory]     = useState("");
  const [imageUrl, setImageUrl]     = useState("");
  const [saving, setSaving]         = useState(false);
  const [saveError, setSaveError]   = useState("");

  async function fetchProduct(e: React.FormEvent) {
    e.preventDefault();
    setFetchError(""); setFetching(true);
    const token = localStorage.getItem("bs_token");
    try {
      const res = await fetch(
        `${API}/import/marketplace?url=${encodeURIComponent(url)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const json = await res.json() as { ok?: boolean; data?: MarketplaceData; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Could not fetch listing");
      const d = json.data!;
      setProduct(d);
      setTitle(d.title ?? "");
      setDescription(d.description ?? "");
      setPrice(d.price != null ? String(d.price) : "");
      setImageUrl(d.imageUrl ?? "");
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setFetching(false);
    }
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(""); setSaving(true);
    const token = localStorage.getItem("bs_token");
    try {
      const payload = {
        title,
        description: description || null,
        price: parseFloat(price),
        compareAt: compareAt ? parseFloat(compareAt) : null,
        category: category || null,
        images: imageUrl ? [{ url: imageUrl, alt: title, position: 0 }] : [],
        status: "DRAFT",
        sourceType: product?.sourceType ?? "marketplace",
        sourceUrl: product?.sourceUrl,
      };
      const res = await fetch(`${API}/products`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json() as { ok?: boolean; message?: string };
      if (!res.ok) throw new Error(json.message ?? "Failed to save");
      onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const inp = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white px-6 pt-5 pb-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-gray-900">Import from Marketplace</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* URL input */}
          <form onSubmit={fetchProduct} className="space-y-3">
            <label className="block text-xs font-semibold text-gray-600">Amazon / Flipkart / Meesho product URL</label>
            <div className="flex gap-2">
              <input
                required
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.amazon.in/dp/…"
                className={`${inp} flex-1`}
              />
              <button
                type="submit"
                disabled={fetching || !url}
                className="shrink-0 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
              >
                {fetching ? "Fetching…" : "Fetch"}
              </button>
            </div>
            {fetchError && <p className="text-xs text-red-500">{fetchError}</p>}
            <p className="text-[11px] text-gray-400">
              Paste a listing URL from Amazon, Flipkart, or Meesho. Title, description, price, and image are auto-filled.
            </p>
          </form>

          {/* Preview + edit form */}
          {product && (
            <form onSubmit={saveProduct} className="space-y-4 pt-2 border-t border-gray-100">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-500">Source:</span>
                <span className="text-xs font-semibold text-gray-700">
                  {SOURCE_LABEL[product.sourceType] ?? product.sourceType}
                </span>
              </div>

              {imageUrl && (
                <div className="relative h-40 w-full rounded-xl overflow-hidden bg-gray-50 border border-gray-100">
                  <Image src={imageUrl} alt={title} fill className="object-contain" />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Title</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} className={inp} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={`${inp} resize-none`}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Price (₹)</label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="999"
                    className={inp}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Compare at (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={compareAt}
                    onChange={(e) => setCompareAt(e.target.value)}
                    placeholder="1299 (optional)"
                    className={inp}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Category (optional)</label>
                <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Electronics" className={inp} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Image URL</label>
                <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className={`${inp} font-mono text-xs`} />
              </div>

              {saveError && <p className="text-xs text-red-500">{saveError}</p>}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50 transition-colors"
                >
                  {saving ? "Saving…" : "Save as Draft"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
