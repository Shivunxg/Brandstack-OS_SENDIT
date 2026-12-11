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
  const [collections, setCollections] = useState<Array<{ id: string; title: string; handle: string }>>([]);
  const [productCollectionIds, setProductCollectionIds] = useState<string[]>([]);
  const [variantSaving, setVariantSaving] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [compareAt, setCompareAt] = useState("");
  const [category, setCategory] = useState("");
  const [hsnCode, setHsnCode] = useState("");
  const [taxRate, setTaxRate] = useState("18");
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

    // Load collections
    fetch(`${API}/collections`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => setCollections(d.data ?? []));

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
        setTaxRate(p.taxRate != null ? String(p.taxRate) : "18");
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
        // Set which collections this product belongs to
        const collectionIds = (p.collections ?? []).map((c: { collectionId: string }) => c.collectionId);
        setProductCollectionIds(collectionIds);
        setLoading(false);
      });
  }, [id, router]);

  function updateVariant(i: number, field: keyof Variant, val: string) {
    setVariants((prev) => prev.map((v, idx) => (idx === i ? { ...v, [field]: val } : v)));
  }

  async function saveVariant(i: number) {
    const v = variants[i];
    if (!v) return;
    const token = localStorage.getItem("bs_token");
    setVariantSaving(v.id ?? `new-${i}`);
    try {
      if (v.id) {
        const res = await fetch(`${API}/products/${id}/variants/${v.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ title: v.title, sku: v.sku || null, price: parseFloat(v.price), stock: parseInt(v.stock) }),
        });
        const data = await res.json();
        if (res.ok) setVariants((prev) => prev.map((x, idx) => idx === i ? { ...x, id: data.data.id } : x));
      } else {
        const res = await fetch(`${API}/products/${id}/variants`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ title: v.title, sku: v.sku || undefined, price: parseFloat(v.price), stock: parseInt(v.stock) }),
        });
        const data = await res.json();
        if (res.ok) setVariants((prev) => prev.map((x, idx) => idx === i ? { ...x, id: data.data.id } : x));
      }
    } finally {
      setVariantSaving(null);
    }
  }

  async function deleteVariant(i: number) {
    const v = variants[i];
    if (!v) return;
    if (variants.length <= 1) { setError("Cannot delete the last variant"); return; }
    const token = localStorage.getItem("bs_token");
    if (v.id) {
      await fetch(`${API}/products/${id}/variants/${v.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    setVariants((prev) => prev.filter((_, idx) => idx !== i));
  }

  function addVariant() {
    setVariants((prev) => [...prev, { title: "", sku: "", price: price, stock: "0", option1: "", option2: "" }]);
  }

  async function toggleCollection(colId: string) {
    const token = localStorage.getItem("bs_token");
    const inCollection = productCollectionIds.includes(colId);
    if (inCollection) {
      await fetch(`${API}/collections/${colId}/products/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setProductCollectionIds((prev) => prev.filter((x) => x !== colId));
    } else {
      await fetch(`${API}/collections/${colId}/products`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ productId: id }),
      });
      setProductCollectionIds((prev) => [...prev, colId]);
    }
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
          taxRate: parseFloat(taxRate) || 18,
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
            className="ml-auto text-xs text-brand-600 hover:text-brand-700"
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

          <div className="grid grid-cols-3 gap-4">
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
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">GST Rate (%)</label>
              <select
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              >
                <option value="0">0% (Exempt)</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
                <option value="28">28%</option>
              </select>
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

        {/* Variants */}
        <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Variants</h2>
            <button
              type="button"
              onClick={addVariant}
              className="text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              + Add variant
            </button>
          </div>
          <div className="space-y-3">
            {variants.map((v, i) => (
              <div key={v.id ?? `new-${i}`} className="grid grid-cols-12 gap-2 items-center">
                <input
                  value={v.title}
                  onChange={(e) => updateVariant(i, "title", e.target.value)}
                  placeholder="Title (e.g. Red / M)"
                  className="col-span-3 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                />
                <input
                  value={v.sku}
                  onChange={(e) => updateVariant(i, "sku", e.target.value)}
                  placeholder="SKU"
                  className="col-span-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-300"
                />
                <div className="col-span-2 flex items-center gap-1 rounded-lg border border-gray-200 px-2 py-2 text-sm">
                  <span className="text-gray-400 text-xs">₹</span>
                  <input
                    type="number" value={v.price}
                    onChange={(e) => updateVariant(i, "price", e.target.value)}
                    className="w-full focus:outline-none text-sm"
                    min="0" step="0.01"
                  />
                </div>
                <div className="col-span-2 flex items-center gap-1 rounded-lg border border-gray-200 px-2 py-2 text-sm">
                  <span className="text-gray-400 text-xs">qty</span>
                  <input
                    type="number" value={v.stock}
                    onChange={(e) => updateVariant(i, "stock", e.target.value)}
                    className="w-full focus:outline-none text-sm"
                    min="0"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => saveVariant(i)}
                  disabled={variantSaving === (v.id ?? `new-${i}`)}
                  className="col-span-2 rounded-lg bg-gray-100 px-2 py-2 text-xs font-medium text-gray-600 hover:bg-gray-200 disabled:opacity-50"
                >
                  {variantSaving === (v.id ?? `new-${i}`) ? "…" : v.id ? "Save" : "Create"}
                </button>
                <button
                  type="button"
                  onClick={() => deleteVariant(i)}
                  className="col-span-1 text-xs text-red-400 hover:text-red-600 text-center"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400">Changes are saved per-variant. Use Save/Create to persist each row.</p>
        </section>

        {/* Collections */}
        {collections.length > 0 && (
          <section className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm space-y-3">
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Collections</h2>
            <div className="flex flex-wrap gap-2">
              {collections.map((col) => {
                const inCol = productCollectionIds.includes(col.id);
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => toggleCollection(col.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      inCol
                        ? "bg-brand-500 text-white border-brand-600"
                        : "bg-white text-gray-600 border-gray-200 hover:border-brand-400"
                    }`}
                  >
                    {col.title}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-gray-400">Click to add or remove this product from a collection.</p>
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
            className="rounded-lg bg-brand-500 px-6 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60 transition-colors"
          >
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
