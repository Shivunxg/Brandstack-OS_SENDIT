import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { getStore, getProducts } from "@/lib/api";
import { CartBadge } from "@/components/CartBadge";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ placed?: string }>;
};

export default async function StorePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { placed } = await searchParams;
  const [store, products] = await Promise.all([
    getStore(slug),
    getProducts(slug),
  ]);

  if (!store) notFound();

  return (
    <div className="min-h-screen bg-white">
      {/* Order confirmation banner */}
      {placed && (
        <div className="bg-green-600 px-4 py-3 text-sm text-white">
          <div className="mx-auto flex max-w-5xl items-center gap-2">
            <span className="text-base">✓</span>
            <span>
              Order <strong>#{placed}</strong> confirmed! We&apos;ll send WhatsApp updates on your delivery.
            </span>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-gray-100 px-4 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href={`/s/${slug}`} className="flex items-center gap-2">
            {store.logoUrl ? (
              <Image src={store.logoUrl} alt={store.name} width={120} height={40} className="h-10 w-auto object-contain" />
            ) : (
              <span className="text-xl font-bold text-gray-900">{store.name}</span>
            )}
          </Link>
          <CartBadge slug={slug} />
        </div>
      </header>

      {/* Hero / Cover */}
      {store.coverUrl && (
        <div className="relative h-48 w-full overflow-hidden md:h-72">
          <Image src={store.coverUrl} alt={store.name} fill className="object-cover" />
        </div>
      )}

      {/* Product grid */}
      <main className="mx-auto max-w-5xl px-4 py-8">
        <h2 className="mb-6 text-lg font-semibold text-gray-900">All Products</h2>
        {products.length === 0 ? (
          <p className="text-gray-500">No products yet.</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product: Product) => (
              <ProductCard key={product.id} product={product} slug={slug} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function ProductCard({ product, slug }: { product: Product; slug: string }) {
  const image = Array.isArray(product.images) ? product.images[0] : undefined;
  const price = `₹${Number(product.price).toLocaleString("en-IN")}`;

  return (
    <Link href={`/s/${slug}/products/${product.handle}`} className="group">
      <div className="overflow-hidden rounded-lg border border-gray-100 bg-white shadow-sm transition-shadow group-hover:shadow-md">
        <div className="relative aspect-square bg-gray-50">
          {image?.url ? (
            <Image src={image.url} alt={product.title} fill className="object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-gray-300">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
          )}
        </div>
        <div className="p-3">
          <p className="line-clamp-2 text-sm font-medium text-gray-900">{product.title}</p>
          <p className="mt-1 text-sm font-semibold text-brand-600">{price}</p>
        </div>
      </div>
    </Link>
  );
}

type Product = {
  id: string;
  handle: string;
  title: string;
  price: string | number;
  images: Array<{ url: string; alt?: string }>;
};
