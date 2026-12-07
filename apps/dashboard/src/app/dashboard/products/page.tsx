"use client";
import { useEffect, useState } from "react";
import Image from "next/image";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

type Product = {
  id: string; handle: string; title: string;
  price: string | number; status: string;
  images: Array<{ url: string }>; variants: Array<{ stock: number }>;
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [storeSlug, setStoreSlug] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) return;

    // Get seller's store slug first
    fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then(({ data }) => {
        if (data.store?.slug) {
          setStoreSlug(data.store.slug);
          return fetch(`${API}/products?store=${data.store.slug}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      })
      .then((r) => r?.json())
      .then((d) => setProducts(d?.data?.products ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-900">Products</h1>
        <a
          href="/dashboard/products/new"
          className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          + Add Product
        </a>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : products.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-gray-200 py-16 text-center">
          <p className="text-sm text-gray-400">No products yet.</p>
          <a href="/dashboard/products/new" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:text-brand-700">
            Add your first product →
          </a>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3 text-left">Product</th>
                <th className="px-6 py-3 text-left">Status</th>
                <th className="px-6 py-3 text-right">Price</th>
                <th className="px-6 py-3 text-right">Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {products.map((p) => {
                const img = p.images?.[0]?.url;
                const totalStock = p.variants?.reduce((s, v) => s + (v.stock ?? 0), 0) ?? 0;
                return (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-3">
                        <div className="relative h-10 w-10 overflow-hidden rounded-lg bg-gray-100">
                          {img ? (
                            <Image src={img} alt={p.title} fill className="object-cover" />
                          ) : (
                            <div className="h-full w-full" />
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{p.title}</p>
                          <p className="text-xs text-gray-400">/s/{storeSlug}/products/{p.handle}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${p.status === "ACTIVE" ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right font-medium tabular-nums">
                      ₹{Number(p.price).toLocaleString("en-IN")}
                    </td>
                    <td className="px-6 py-3 text-right tabular-nums text-gray-600">
                      {totalStock}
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
