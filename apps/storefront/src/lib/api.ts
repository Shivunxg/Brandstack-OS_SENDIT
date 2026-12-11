// Server-side helpers for fetching store data from the API
const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function getStore(slug: string) {
  const res = await fetch(`${API_URL}/stores/${slug}`, {
    next: { revalidate: 60 },
  });
  if (!res.ok) return null;
  const { data } = await res.json();
  return data;
}

export async function getProducts(slug: string, collection?: string) {
  const params = new URLSearchParams({ store: slug });
  if (collection) params.set("collection", collection);
  const res = await fetch(`${API_URL}/products?${params}`, {
    next: { revalidate: 30 },
  });
  if (!res.ok) return [];
  const { data } = await res.json();
  return data.products ?? [];
}

export async function getProduct(slug: string, handle: string) {
  const res = await fetch(`${API_URL}/products/${handle}?store=${slug}`, {
    next: { revalidate: 30 },
  });
  if (!res.ok) return null;
  const { data } = await res.json();
  return data;
}
