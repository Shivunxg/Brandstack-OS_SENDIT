"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

type CartItem = {
  variantId: string;
  title: string;
  price: number;
  quantity: number;
  imageUrl?: string;
};

export default function CartPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [items, setItems] = useState<CartItem[]>([]);

  useEffect(() => {
    function load() {
      try {
        setItems(JSON.parse(localStorage.getItem("bs_cart") ?? "[]"));
      } catch { setItems([]); }
    }
    load();
    window.addEventListener("cart-updated", load);
    return () => window.removeEventListener("cart-updated", load);
  }, []);

  function updateQty(variantId: string, delta: number) {
    setItems((prev) => {
      const next = prev
        .map((i) => i.variantId === variantId ? { ...i, quantity: i.quantity + delta } : i)
        .filter((i) => i.quantity > 0);
      localStorage.setItem("bs_cart", JSON.stringify(next));
      window.dispatchEvent(new Event("cart-updated"));
      return next;
    });
  }

  function remove(variantId: string) {
    setItems((prev) => {
      const next = prev.filter((i) => i.variantId !== variantId);
      localStorage.setItem("bs_cart", JSON.stringify(next));
      window.dispatchEvent(new Event("cart-updated"));
      return next;
    });
  }

  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b bg-white px-4 py-4 sticky top-0 z-10">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link href={`/s/${slug}`} className="text-sm text-brand-600 hover:underline">
            ← Continue shopping
          </Link>
          <h1 className="text-lg font-bold text-gray-900">Your Cart</h1>
          <span className="text-sm text-gray-400">{items.length} item{items.length !== 1 ? "s" : ""}</span>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-8">
        {items.length === 0 ? (
          <div className="rounded-2xl bg-white p-12 text-center shadow-sm">
            <p className="mb-4 text-4xl">🛒</p>
            <p className="mb-2 text-lg font-semibold text-gray-900">Your cart is empty</p>
            <p className="mb-6 text-sm text-gray-500">Add some products to get started</p>
            <Link
              href={`/s/${slug}`}
              className="inline-block rounded-xl bg-brand-600 px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Browse Products
            </Link>
          </div>
        ) : (
          <>
            <div className="rounded-2xl bg-white shadow-sm overflow-hidden mb-4">
              {items.map((item, idx) => (
                <div
                  key={item.variantId}
                  className={`flex items-center gap-4 px-5 py-4 ${idx < items.length - 1 ? "border-b border-gray-100" : ""}`}
                >
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt={item.title} className="h-16 w-16 rounded-lg object-cover shrink-0" />
                  ) : (
                    <div className="h-16 w-16 rounded-lg bg-gray-100 flex items-center justify-center text-2xl shrink-0">📦</div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{item.title}</p>
                    <p className="text-sm text-brand-600 font-semibold mt-0.5">₹{item.price.toLocaleString("en-IN")}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => updateQty(item.variantId, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 text-sm font-medium text-gray-600 hover:border-brand-400 hover:text-brand-600"
                    >
                      −
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{item.quantity}</span>
                    <button
                      onClick={() => updateQty(item.variantId, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 text-sm font-medium text-gray-600 hover:border-brand-400 hover:text-brand-600"
                    >
                      +
                    </button>
                  </div>
                  <div className="w-20 text-right shrink-0">
                    <p className="text-sm font-semibold tabular-nums">₹{(item.price * item.quantity).toLocaleString("en-IN")}</p>
                    <button
                      onClick={() => remove(item.variantId)}
                      className="mt-1 text-xs text-red-400 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-white px-5 py-4 shadow-sm mb-6">
              <div className="flex justify-between text-sm text-gray-500">
                <span>Subtotal ({items.reduce((s, i) => s + i.quantity, 0)} items)</span>
                <span className="font-semibold text-gray-900 tabular-nums">₹{subtotal.toLocaleString("en-IN")}</span>
              </div>
              <div className="mt-1 flex justify-between text-xs text-gray-400">
                <span>Shipping</span>
                <span>Calculated at checkout</span>
              </div>
            </div>

            <button
              onClick={() => router.push(`/s/${slug}/checkout`)}
              className="w-full rounded-xl bg-brand-600 py-4 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 transition-colors"
            >
              Proceed to Checkout →
            </button>
          </>
        )}
      </div>
    </div>
  );
}
