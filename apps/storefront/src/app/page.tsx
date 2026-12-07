// Root path — only reached on the apex domain (brandstack.in).
// Sellers use [slug].brandstack.in or /s/[slug].
export default function HomePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-50">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-brand-700">BrandStack</h1>
        <p className="mt-2 text-brand-500">D2C storefronts, powered by Sendit.</p>
      </div>
    </div>
  );
}
