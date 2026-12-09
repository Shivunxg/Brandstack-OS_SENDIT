"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase, signOut } from "@/lib/supabase";

const NAV = [
  { href: "/dashboard",             label: "Overview",    icon: "◎" },
  { href: "/dashboard/orders",      label: "Orders",      icon: "📦" },
  { href: "/dashboard/products",    label: "Products",    icon: "🏷" },
  { href: "/dashboard/ads",         label: "Ads",         icon: "📣" },
  { href: "/dashboard/whatsapp",    label: "WhatsApp",    icon: "💬" },
  { href: "/dashboard/collections",  label: "Collections", icon: "🗂" },
  { href: "/dashboard/coupons",      label: "Coupons",     icon: "🏷" },
  { href: "/dashboard/billing",      label: "Billing",     icon: "🧾" },
  { href: "/dashboard/connections",  label: "Connections", icon: "🔗" },
  { href: "/dashboard/settings",    label: "Settings",    icon: "⚙" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router   = useRouter();
  const [sellerName, setSellerName] = useState("");
  const [checking, setChecking]     = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace("/login");
      } else {
        setChecking(false);
      }
    });

    // Keep bs_token in sync when Supabase refreshes the session
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) { router.replace("/login"); return; }
      localStorage.setItem("bs_token", session.access_token);
      localStorage.setItem("bs_refresh", session.refresh_token ?? "");
    });

    // Load seller name from localStorage (set at login)
    try {
      const cached = localStorage.getItem("bs_seller");
      if (cached) setSellerName(JSON.parse(cached).name ?? "");
    } catch {}

    return () => subscription.unsubscribe();
  }, [router]);

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  function isActive(href: string) {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname.startsWith(href);
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-sm text-gray-400">Loading…</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* Sidebar */}
      <aside className="w-56 shrink-0 border-r border-gray-100 bg-white flex flex-col">
        <div className="border-b px-6 py-5">
          <span className="text-lg font-bold text-brand-700">BrandStack</span>
        </div>
        <nav className="mt-2 flex-1 px-3">
          {NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand-50 text-brand-700"
                    : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                <span className="text-base leading-none">{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t px-4 py-4 space-y-1">
          {sellerName && (
            <p className="text-xs font-medium text-gray-700 truncate px-1">{sellerName}</p>
          )}
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
            </svg>
            Sign out
          </button>
          <p className="text-xs text-gray-400 px-1">BrandStack v0.1</p>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
