import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Ops portal (/ops/*) ─────────────────────────────────────
  if (pathname.startsWith("/ops")) {
    const token = request.cookies.get("ops_token")?.value;
    if (!token && !pathname.startsWith("/ops/login")) {
      return NextResponse.redirect(new URL("/ops/login", request.url));
    }
    if (token && pathname === "/ops/login") {
      return NextResponse.redirect(new URL("/ops/ndr", request.url));
    }
    return NextResponse.next();
  }

  // ── Admin portal (/admin/*) ──────────────────────────────────
  if (pathname.startsWith("/admin")) {
    const token = request.cookies.get("admin_token")?.value;
    if (!token && !pathname.startsWith("/admin/login")) {
      return NextResponse.redirect(new URL("/admin/login", request.url));
    }
    if (token && pathname === "/admin/login") {
      return NextResponse.redirect(new URL("/admin/overview", request.url));
    }
    return NextResponse.next();
  }

  // ── Seller portal (everything else) ─────────────────────────
  const token = request.cookies.get("bs_token")?.value;
  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/_next") ||
    pathname === "/";

  if (!token && !isPublic) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (token && pathname === "/login") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
