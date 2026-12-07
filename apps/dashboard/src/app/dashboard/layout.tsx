import Link from "next/link";

const NAV = [
  { href: "/dashboard",          label: "Overview" },
  { href: "/dashboard/orders",   label: "Orders" },
  { href: "/dashboard/products", label: "Products" },
  { href: "/dashboard/ads",      label: "Ads" },
  { href: "/dashboard/whatsapp", label: "WhatsApp" },
  { href: "/dashboard/settings", label: "Settings" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="w-56 shrink-0 border-r border-gray-100 bg-white">
        <div className="border-b px-6 py-5">
          <span className="text-lg font-bold text-brand-700">BrandStack</span>
        </div>
        <nav className="mt-2 px-3">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-brand-50 hover:text-brand-700"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
