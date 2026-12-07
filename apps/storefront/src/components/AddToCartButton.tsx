"use client";
import { useState } from "react";

type Props = {
  variantId: string;
  productTitle: string;
  price: number;
};

export function AddToCartButton({ variantId, productTitle, price }: Props) {
  const [added, setAdded] = useState(false);

  function addToCart() {
    // Read existing cart from localStorage
    const raw = localStorage.getItem("bs_cart") ?? "[]";
    const cart: Array<{ variantId: string; title: string; price: number; quantity: number }> = JSON.parse(raw);

    const existing = cart.find((i) => i.variantId === variantId);
    if (existing) {
      existing.quantity += 1;
    } else {
      cart.push({ variantId, title: productTitle, price, quantity: 1 });
    }

    localStorage.setItem("bs_cart", JSON.stringify(cart));
    window.dispatchEvent(new Event("cart-updated"));
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <button
      onClick={addToCart}
      className="w-full rounded-xl bg-brand-600 py-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 active:bg-brand-800"
    >
      {added ? "Added to cart!" : "Add to Cart"}
    </button>
  );
}
