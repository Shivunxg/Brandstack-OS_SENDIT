"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const nav = [
  { href: "/admin/overview",   label: "Overview",   icon: "grid_view" },
  { href: "/admin/sellers",    label: "Sellers",     icon: "storefront" },
  { href: "/admin/orders",     label: "Orders",      icon: "shopping_bag" },
  { href: "/admin/ads",        label: "Meta Ads",    icon: "ads_click" },
  { href: "/admin/whatsapp",   label: "WhatsApp",    icon: "chat" },
  { href: "/admin/billing",    label: "Billing",     icon: "receipt_long" },
  { href: "/admin/users",      label: "Team",        icon: "group" },
  { href: "/admin/settings",   label: "Settings",    icon: "settings" },
];

export function Sidebar() {
  const path = usePathname();
  const router = useRouter();

  function logout() {
    document.cookie = "admin_token=; path=/; max-age=0";
    router.push("/admin/login");
  }

  return (
    <aside className="hidden md:flex flex-col w-60 h-screen bg-gray-900 text-gray-300 shrink-0 sticky top-0">
      <div className="flex items-center gap-3 px-5 py-5 border-b border-gray-700">
        <div className="w-9 h-9 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold text-sm">
          BS
        </div>
        <div>
          <div className="text-white font-semibold text-sm">BrandStack</div>
          <div className="text-xs text-amber-400 font-medium">Admin Portal</div>
        </div>
      </div>

      <nav className="flex-1 py-4 px-3 flex flex-col gap-0.5">
        {nav.map(({ href, label, icon }) => {
          const active = path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                active
                  ? "bg-amber-500/20 text-amber-400 font-semibold"
                  : "hover:bg-gray-800 hover:text-white"
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">{icon}</span>
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-gray-700">
        <button
          onClick={logout}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-gray-400 hover:bg-gray-800 hover:text-white transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]">logout</span>
          Sign out
        </button>
      </div>
    </aside>
  );
}
