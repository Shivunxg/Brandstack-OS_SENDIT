import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { getStore, getProduct } from "@/lib/api";
import { AddToCartButton } from "@/components/AddToCartButton";

type Props = { params: Promise<{ slug: string; handle: string }> };

export default async function ProductPage({ params }: Props) {
  const { slug, handle } = await params;
  const [store, product] = await Promise.all([
    getStore(slug),
    getProduct(slug, handle),
  ]);

  if (!store || !product) notFound();

  const images: Array<{ url: string; alt?: string }> = Array.isArray(product.images) ? product.images : [];
  const mainImage = images[0];
  const price = `₹${Number(product.price).toLocaleString("en-IN")}`;
  const compareAt = product.compareAt ? `₹${Number(product.compareAt).toLocaleString("en-IN")}` : null;
  const discount = product.compareAt
    ? Math.round((1 - Number(product.price) / Number(product.compareAt)) * 100)
    : null;

  const defaultVariant = product.variants?.[0];

  return (
    <div className="min-h-screen bg-white">
      {/* Nav */}
      <header className="border-b px-4 py-4">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <Link href={`/s/${slug}`} className="text-sm text-gray-500 hover:text-gray-900">
            ← {store.name}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="grid gap-8 md:grid-cols-2">
          {/* Images */}
          <div>
            <div className="relative aspect-square overflow-hidden rounded-xl bg-gray-50">
              {mainImage?.url ? (
                <Image src={mainImage.url} alt={product.title} fill className="object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-gray-200">
                  <svg className="h-20 w-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {images.slice(1).map((img, i) => (
                  <div key={i} className="relative h-16 w-16 flex-none overflow-hidden rounded-lg border border-gray-100">
                    <Image src={img.url} alt={img.alt ?? product.title} fill className="object-cover" />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{product.title}</h1>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-brand-600">{price}</span>
              {compareAt && (
                <span className="text-base text-gray-400 line-through">{compareAt}</span>
              )}
              {discount && (
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                  {discount}% off
                </span>
              )}
            </div>

            {product.description && (
              <div
                className="mt-4 text-sm text-gray-600 leading-relaxed"
                dangerouslySetInnerHTML={{ __html: product.description }}
              />
            )}

            {/* Variants */}
            {product.variants && product.variants.length > 1 && (
              <div className="mt-5">
                <p className="text-sm font-medium text-gray-700">Variants</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {product.variants.map((v: { id: string; title: string }) => (
                    <button
                      key={v.id}
                      className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm hover:border-brand-500 hover:text-brand-600"
                    >
                      {v.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Add to cart — client component for interactivity */}
            <div className="mt-6">
              <AddToCartButton
                variantId={defaultVariant?.id ?? ""}
                productTitle={product.title}
                price={Number(product.price)}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
