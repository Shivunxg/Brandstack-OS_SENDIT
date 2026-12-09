"use client";
import { useState } from "react";
import Image from "next/image";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type ImportedPost = {
  title: string;
  description: string;
  imageUrl: string;
  sourceUrl: string;
};

type Props = {
  onClose: () => void;
  onSaved: () => void;
};

export function InstagramImportModal({ onClose, onSaved }: Props) {
  const [url, setUrl] = useState("");
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [post, setPost] = useState<ImportedPost | null>(null);

  // Editable product fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [compareAt, setCompareAt] = useState("");
  const [category, setCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  async function fetchPost() {
    if (!url.trim()) return;
    setFetching(true);
    setFetchError("");
    setPost(null);
    try {
      const token = localStorage.getItem("bs_token");
      const res = await fetch(
        `${API}/import/instagram?url=${encodeURIComponent(url.trim())}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFetchError(json.error ?? "Could not fetch post. Enter details manually below.");
        setPost({ title: "", description: "", imageUrl: "", sourceUrl: url.trim() });
        setTitle(""); setDescription("");
        return;
      }
      const d = json.data as ImportedPost;
      setPost(d);
      setTitle(d.title);
      setDescription(d.description);
    } catch {
      setFetchError("Network error. Enter details manually.");
      setPost({ title: "", description: "", imageUrl: "", sourceUrl: url.trim() });
    } finally {
      setFetching(false);
    }
  }

  async function saveProduct() {
    if (!price || !title) { setSaveError("Title and price are required."); return; }
    setSaving(true);
    setSaveError("");
    try {
      const token = localStorage.getItem("bs_token");
      const body = {
        title,
        description,
        price: parseFloat(price),
        compareAt: compareAt ? parseFloat(compareAt) : undefined,
        category: category || undefined,
        images: post?.imageUrl ? [{ url: post.imageUrl, alt: title, position: 0 }] : [],
        sourceUrl: post?.sourceUrl,
        sourceType: "instagram",
        variants: [],
      };
      const res = await fetch(`${API}/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) { setSaveError(json.message ?? "Could not save product."); return; }
      onSaved();
    } catch {
      setSaveError("Network error.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div className="flex items-center gap-2">
            <svg className="h-5 w-5 text-pink-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
              <circle cx="12" cy="12" r="4"/>
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>
            </svg>
            <h2 className="text-base font-bold text-gray-900">Import from Instagram</h2>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>

        <div className="p-6 space-y-5">
          {/* URL input */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1.5">
              Instagram post URL
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchPost()}
                placeholder="https://www.instagram.com/p/…"
                className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
              <button
                onClick={fetchPost}
                disabled={fetching || !url.trim()}
                className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-700 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {fetching ? "Fetching…" : "Fetch"}
              </button>
            </div>
            {fetchError && (
              <p className="mt-1.5 text-xs text-amber-600">{fetchError}</p>
            )}
          </div>

          {/* Post preview + form — shown after fetch attempt */}
          {post !== null && (
            <>
              {post.imageUrl && (
                <div className="relative h-48 w-full overflow-hidden rounded-xl bg-gray-100">
                  <Image
                    src={post.imageUrl}
                    alt="Instagram post"
                    fill
                    className="object-cover"
                    unoptimized
                  />
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Product title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Handmade Pearl Earrings"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none"
                  />
                </div>

                <div className="flex gap-3">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Price (₹) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder="499"
                      min="0"
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-gray-700 mb-1">MRP / Compare at (₹)</label>
                    <input
                      type="number"
                      value={compareAt}
                      onChange={(e) => setCompareAt(e.target.value)}
                      placeholder="799"
                      min="0"
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Category (optional)</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Jewellery, Clothing, Home Decor"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                  />
                </div>

                {saveError && <p className="text-xs text-red-600">{saveError}</p>}

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={onClose}
                    className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={saveProduct}
                    disabled={saving || !title || !price}
                    className="flex-1 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50 transition-colors"
                  >
                    {saving ? "Saving…" : "Save Product"}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
