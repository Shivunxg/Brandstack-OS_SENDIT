"use client";
import { useState } from "react";
import Image from "next/image";

type Variant = { id: string; title: string; price: number; stock: number };
type ProductImage = { url: string; alt?: string };

type Props = {
  images: ProductImage[];
  variants: Variant[];
  productTitle: string;
  defaultPrice: number;
  slug: string;
};

export function ProductClientSection({ images, variants, productTitle, defaultPrice, slug }: Props) {
  const [activeImg, setActiveImg]       = useState(0);
  const [activeVariant, setActiveVariant] = useState<Variant | null>(
    variants.length === 1 && variants[0]?.title === "Default" ? variants[0] : null
  );
  const [added, setAdded] = useState(false);

  const price = activeVariant ? activeVariant.price : defaultPrice;
  const inStock = !activeVariant || activeVariant.stock > 0;
  const hasVariants = variants.length > 1 || (variants.length === 1 && variants[0]?.title !== "Default");

  function addToCart() {
    const v = activeVariant ?? variants[0];
    if (!v) return;

    const raw = localStorage.getItem(`bs_cart_${slug}`) ?? localStorage.getItem("bs_cart") ?? "[]";
    const cart: Array<{ variantId: string; title: string; price: number; quantity: number; imageUrl?: string }> = JSON.parse(raw);

    const label = v.title === "Default" ? productTitle : `${productTitle} — ${v.title}`;
    const existing = cart.find((i) => i.variantId === v.id);
    if (existing) {
      existing.quantity += 1;
    } else {
      cart.push({ variantId: v.id, title: label, price: v.price, quantity: 1, imageUrl: images[0]?.url });
    }

    localStorage.setItem("bs_cart", JSON.stringify(cart));
    window.dispatchEvent(new Event("cart-updated"));
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div className="grid gap-8 md:grid-cols-2">
      {/* Image gallery */}
      <div>
        <div className="relative aspect-square overflow-hidden rounded-xl bg-gray-50">
          {images[activeImg]?.url ? (
            <Image
              src={images[activeImg].url}
              alt={images[activeImg].alt ?? productTitle}
              fill
              className="object-cover"
              priority
            />
          ) : (
            <div className="flex h-full items-center justify-center text-gray-200">
              <svg className="h-20 w-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
          )}
        </div>
        {images.length > 1 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {images.map((img, i) => (
              <button
                key={i}
                onClick={() => setActiveImg(i)}
                className={`relative h-16 w-16 flex-none overflow-hidden rounded-lg border-2 transition-colors ${
                  activeImg === i ? "border-brand-500" : "border-transparent"
                }`}
              >
                <Image src={img.url} alt={img.alt ?? productTitle} fill className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Product details */}
      <div className="flex flex-col">
        {/* Price is shown by parent server component, but we show the variant-updated price */}
        <p className="text-2xl font-semibold text-brand-600 tabular-nums">
          ₹{Number(price).toLocaleString("en-IN")}
        </p>

        {/* Variant selector */}
        {hasVariants && (
          <div className="mt-5">
            <p className="text-sm font-medium text-gray-700 mb-2">
              {activeVariant ? `Selected: ${activeVariant.title}` : "Choose a variant"}
            </p>
            <div className="flex flex-wrap gap-2">
              {variants.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setActiveVariant(v)}
                  disabled={v.stock === 0}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    activeVariant?.id === v.id
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-gray-200 text-gray-700 hover:border-brand-400"
                  }`}
                >
                  {v.title}
                  {v.stock === 0 && <span className="ml-1 text-xs text-gray-400">(sold out)</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            onClick={addToCart}
            disabled={!inStock || (hasVariants && !activeVariant)}
            className="w-full rounded-xl bg-brand-600 py-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 active:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {added
              ? "Added to cart ✓"
              : !inStock
              ? "Out of Stock"
              : hasVariants && !activeVariant
              ? "Select a variant"
              : "Add to Cart"}
          </button>
          {added && (
            <a
              href={`/s/${slug}/cart`}
              className="w-full rounded-xl border border-gray-200 py-3.5 text-center text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              View Cart →
            </a>
          )}
        </div>

        {!inStock && (
          <p className="mt-3 text-sm text-red-500">This variant is currently out of stock.</p>
        )}
      </div>
    </div>
  );
}
