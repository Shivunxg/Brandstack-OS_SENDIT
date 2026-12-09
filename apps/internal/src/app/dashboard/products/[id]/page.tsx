"use client";
import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Variant = { id?: string; title: string; sku: string; price: string; stock: string; option1: string; option2: string };

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [storeSlug, setStoreSlug] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [compareAt, setCompareAt] = useState("");
  const [category, setCategory] = useState("");
  const [hsnCode, setHsnCode] = useState("");
  const [weight, setWeight] = useState("");
  const [tags, setTags] = useState("");
  const [imageUrls, setImageUrls] = useState("");
  const [status, setStatus] = useState("DRAFT");
  const [variants, setVariants] = useState<Variant[]>([]);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;

    // Get store slug
    fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => setStoreSlug(data?.store?.slug ?? ""));

    // Load product
    fetch(`${API}/products/mine?limit=200`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => {
        const p = data?.products?.find((x: { id: string }) => x.id === id);
        if (!p) { router.push("/dashboard/products"); return; }
        setTitle(p.title ?? "");
        setDescription(p.description ?? "");
        setPrice(String(p.price ?? ""));
        setCompareAt(p.compareAt ? String(p.compareAt) : "");
        setCategory(p.category ?? "");
        setHsnCode(p.hsnCode ?? "");
        setWeight(p.weight ? String(p.weight) : "");
        setTags((p.tags ?? []).join(", "));
        setImageUrls((p.images ?? []).map((img: { url: string }) => img.url).join("\n"));
        setStatus(p.status ?? "DRAFT");
        setVariants(
          (p.variants ?? []).map((v: { id?: string; title: string; sku?: string; price: number; stock: number; option1?: string; option2?: string }) => ({
            id: v.id,
            title: v.title ?? "",
            sku: v.sku ?? "",
            price: String(v.price ?? ""),
            stock: String(v.stock ?? 0),
            option1: v.option1 ?? "",
            option2: v.option2 ?? "",
          }))
        );
        setLoading(false);
      });
  }, [id, router]);

  function updateVariant(i: number, field: keyof Variant, val: string) {
    setVariants((prev) => prev.map((v, idx) => (idx === i ? { ...v, [field]: val } : v)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const token = localStorage.getItem("bs_token");

    const images = imageUrls
      .split("\n")
      .map((u) => u.trim())
      .filter(Boolean)
      .map((url, position) => ({ url, position }));

    try {
      const res = await fetch(`${API}/products/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title,
          description: description || undefined,
          price: parseFloat(price),
          compareAt: compareAt ? parseFloat(compareAt) : null,
          category: category || null,
          hsnCode: hsnCode || null,
          weight: weight ? parseFloat(weight) : null,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          images,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Failed to update product");
      router.push("/dashboard/products");
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-sm text-gray-400">Loading…</div>;
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-700">
          ← Products
        </button>
        <h1 className="text-xl font-bold text-gray-900">Edit Product</h1>
        {storeSlug && (
          <a
            href={`/s/${storeSlug}/${status === "ACTIVE" ? id : "#"}`}
            target="_blank"
            rel="noopener"
            className="ml-auto text-xs text-brand-600 hover:text-brand-800"
          >
            View on storefront ↗
          </a>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic info */}
        <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Basic Info</h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Price (₹) *</label>
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Compare-at (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={compareAt}
                onChange={(e) => setCompareAt(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">HSN Code</label>
              <input
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Weight (kg)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              >
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tags</label>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="summer, cotton, festive"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
          </div>
        </section>

        {/* Images */}
        <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Images</h2>
          <textarea
            rows={3}
            value={imageUrls}
            onChange={(e) => setImageUrls(e.target.value)}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300 resize-none"
          />
          <p className="text-xs text-gray-400">One URL per line. First image is the thumbnail.</p>
        </section>

        {/* Variants (read-only display for now — editing variants requires separate endpoints) */}
        {variants.length > 0 && (
          <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-3">
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Variants</h2>
            <p className="text-xs text-gray-400">To add or remove variants, use the API directly (variant CRUD endpoints coming soon).</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-xs text-gray-500">
                  <tr>
                    <th className="pb-2 text-left font-medium">Title</th>
                    <th className="pb-2 text-left font-medium">SKU</th>
                    <th className="pb-2 text-right font-medium">Price</th>
                    <th className="pb-2 text-right font-medium">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {variants.map((v, i) => (
                    <tr key={i}>
                      <td className="py-2 text-gray-700">{v.title || "Default"}</td>
                      <td className="py-2 font-mono text-xs text-gray-400">{v.sku || "—"}</td>
                      <td className="py-2 text-right tabular-nums">₹{Number(v.price).toLocaleString("en-IN")}</td>
                      <td className={`py-2 text-right tabular-nums font-medium ${Number(v.stock) === 0 ? "text-red-500" : "text-gray-700"}`}>
                        {v.stock}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-lg border border-gray-200 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand-600 px-6 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60 transition-colors"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
