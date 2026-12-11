import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { getStore, getProduct } from "@/lib/api";
import { ProductClientSection } from "@/components/ProductClientSection";

type Props = { params: Promise<{ slug: string; handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, handle } = await params;
  const [store, product] = await Promise.all([getStore(slug), getProduct(slug, handle)]);
  if (!store || !product) return {};
  return {
    title: `${product.title} — ${store.name}`,
    description: product.description?.replace(/<[^>]+>/g, "").slice(0, 160),
    openGraph: {
      title: `${product.title} — ${store.name}`,
      images: product.images?.[0]?.url ? [product.images[0].url] : [],
    },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug, handle } = await params;
  const [store, product] = await Promise.all([
    getStore(slug),
    getProduct(slug, handle),
  ]);

  if (!store || !product) notFound();

  const images: Array<{ url: string; alt?: string }> = Array.isArray(product.images) ? product.images : [];
  const compareAt = product.compareAt ? Number(product.compareAt) : null;
  const discount = compareAt && compareAt > Number(product.price)
    ? Math.round((1 - Number(product.price) / compareAt) * 100)
    : null;

  const variants = (product.variants ?? []) as Array<{ id: string; title: string; price: number; stock: number }>;

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b px-4 py-4 sticky top-0 bg-white z-10">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href={`/s/${slug}`} className="text-sm text-gray-500 hover:text-gray-900 transition-colors">
            ← {store.name}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        {/* Title + price header above the grid for mobile clarity */}
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-gray-900 leading-tight">{product.title}</h1>
          <div className="mt-2 flex items-baseline gap-3">
            {compareAt && (
              <span className="text-base text-gray-400 line-through tabular-nums">
                ₹{compareAt.toLocaleString("en-IN")}
              </span>
            )}
            {discount && (
              <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                {discount}% off
              </span>
            )}
          </div>
        </div>

        {/* Client section: image gallery + variant picker + add to cart */}
        <ProductClientSection
          images={images}
          variants={variants}
          productTitle={product.title}
          defaultPrice={Number(product.price)}
          slug={slug}
        />

        {/* Description */}
        {product.description && (
          <div className="mt-10 border-t pt-8">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">About this product</h2>
            <div
              className="prose prose-sm max-w-none text-gray-600 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: product.description }}
            />
          </div>
        )}
      </main>
    </div>
  );
}
