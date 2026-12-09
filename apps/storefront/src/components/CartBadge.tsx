"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export function CartBadge({ slug }: { slug: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    function update() {
      try {
        const items: Array<{ quantity: number }> = JSON.parse(localStorage.getItem("bs_cart") ?? "[]");
        setCount(items.reduce((s, i) => s + i.quantity, 0));
      } catch { setCount(0); }
    }
    update();
    window.addEventListener("cart-updated", update);
    return () => window.removeEventListener("cart-updated", update);
  }, []);

  return (
    <Link
      href={`/s/${slug}/cart`}
      className="relative rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
    >
      Cart
      {count > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs font-bold text-brand-600">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}
