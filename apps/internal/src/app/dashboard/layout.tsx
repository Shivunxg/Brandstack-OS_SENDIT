"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "@/lib/supabase";

const NAV_MAIN = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>,
  },
  {
    href: "/dashboard/orders",
    label: "Orders",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>,
  },
  {
    href: "/dashboard/products",
    label: "Products",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>,
  },
];

const NAV_GROWTH = [
  {
    href: "/dashboard/ads",
    label: "Ads",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>,
  },
  {
    href: "/dashboard/whatsapp",
    label: "WhatsApp",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  },
  {
    href: "/dashboard/collections",
    label: "Collections",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M19 11H5m14 0a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2m14 0V9a2 2 0 0 0-2-2M5 11V9a2 2 0 0 1 2-2m0 0V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2M7 7h10"/></svg>,
  },
  {
    href: "/dashboard/coupons",
    label: "Coupons",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M20 12v10H4V12"/><path d="M22 7H2v5h20V7z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>,
  },
];

const NAV_ACCOUNT = [
  {
    href: "/dashboard/billing",
    label: "Billing",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>,
  },
  {
    href: "/dashboard/connections",
    label: "Connections",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>,
  },
  {
    href: "/dashboard/onboarding",
    label: "Setup",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  },
  {
    href: "/dashboard/settings",
    label: "Settings",
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  },
];

type SellerInfo = { name: string; storeName?: string; storeSlug?: string; plan?: string; initials?: string };

const planLabel: Record<string, string> = {
  GROWTH: "Growth",
  SCALE: "Scale",
  SELF_SERVE: "Self-Serve",
};

function NavSection({ label, items, isActive }: {
  label: string;
  items: { href: string; label: string; icon: React.ReactNode }[];
  isActive: (href: string) => boolean;
}) {
  return (
    <div className="mb-4">
      <p className="px-3 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-widest text-gray-300">
        {label}
      </p>
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`relative flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm mb-0.5 transition-colors border-l-2 ${
              active
                ? "border-amber-400 bg-amber-50 font-medium text-gray-900"
                : "border-transparent font-normal text-gray-500 hover:bg-gray-50 hover:text-gray-800"
            }`}
          >
            <span className={`shrink-0 ${active ? "text-amber-500" : "text-gray-400"}`}>
              {item.icon}
            </span>
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router   = useRouter();
  const [seller, setSeller]     = useState<SellerInfo | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("bs_token");
    if (!token) {
      router.replace("/login");
      return;
    }
    setChecking(false);

    try {
      const cached = localStorage.getItem("bs_seller");
      if (cached) {
        const s = JSON.parse(cached);
        const name      = s.name ?? "";
        const storeName  = s.storeName ?? s.store?.name ?? "";
        const storeSlug  = s.storeSlug ?? s.store?.slug ?? "";
        const plan       = s.plan ?? "";
        const initials   = name.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase() || "BS";
        setSeller({ name, storeName, storeSlug, plan, initials });
      }
    } catch {}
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
    <div className="flex min-h-screen bg-[#FAFAFA]">
      {/* Sidebar */}
      <aside className="w-52 shrink-0 border-r border-gray-100 bg-white flex flex-col">

        {/* Brand header */}
        <div className="px-4 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg border-2 border-brand-400 flex items-center justify-center shrink-0">
              <span className="text-brand-500 text-xs font-bold leading-none">
                {seller?.initials ?? "BS"}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate leading-tight">
                {seller?.storeName || "BrandStack"}
              </p>
              {seller?.plan && (
                <p className="text-xs text-gray-400 mt-0.5">
                  {planLabel[seller.plan] ?? seller.plan}
                </p>
              )}
              {seller?.storeSlug && (
                <a
                  href={`${process.env.NEXT_PUBLIC_STOREFRONT_URL ?? ""}/s/${seller.storeSlug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[10px] text-brand-500 hover:text-brand-700 mt-1 transition-colors"
                >
                  View store
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-2.5 w-2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-2 pt-3 pb-2">
          <NavSection label="Main"    items={NAV_MAIN}    isActive={isActive} />
          <NavSection label="Growth"  items={NAV_GROWTH}  isActive={isActive} />
          <NavSection label="Account" items={NAV_ACCOUNT} isActive={isActive} />
        </nav>

        {/* User footer */}
        <div className="border-t border-gray-100 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
              <span className="text-amber-700 text-[10px] font-bold">
                {seller?.initials ?? "BS"}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-gray-800 truncate leading-tight">
                {seller?.name || "Seller"}
              </p>
              <button
                onClick={handleSignOut}
                className="text-[10px] text-gray-400 hover:text-brand-600 transition-colors mt-0.5"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
