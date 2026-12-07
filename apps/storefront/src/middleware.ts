import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Subdomain → path rewrite for multi-tenant storefronts.
// In dev: access stores at /s/[slug]
// In prod: [slug].brandstack.in → /s/[slug]
export function middleware(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const url  = request.nextUrl.clone();

  // Extract subdomain from host (strip port in dev)
  const hostname = host.replace(/:\d+$/, "");
  const baseDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "brandstack.in";

  // If this is a subdomain (not www, not the root domain)
  if (
    hostname !== baseDomain &&
    hostname !== `www.${baseDomain}` &&
    hostname.endsWith(`.${baseDomain}`)
  ) {
    const slug = hostname.replace(`.${baseDomain}`, "");
    url.pathname = `/s/${slug}${url.pathname}`;
    return NextResponse.rewrite(url);
  }

  // Also handle custom domains (seller's own domain)
  // If host doesn't match any known pattern, check DB via API
  // (handled at the page level via store.domain lookup)

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Skip internal Next.js paths and static files
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
