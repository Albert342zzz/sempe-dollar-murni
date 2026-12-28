import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { heldRedirect } from "@/lib/features";
import { checkSession } from "@/lib/session-check";
import { updateSession } from "@/lib/supabase/middleware";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const api = under(pathname, "/api/admin");
  if (pathname === "/api/admin/logout") return NextResponse.next();

  // Pages of a feature that is switched off (lib/features.ts).
  const held = heldRedirect(pathname);
  if (held) return NextResponse.redirect(new URL(held, req.url));

  // Everything of the admin is behind the separate admin cookie. It doesn't
  // use the customer's Supabase session, so it skips its (network) refresh.
  if (api || under(pathname, "/admin")) {
    const check = await checkSession(req.cookies.get(SESSION_COOKIE)?.value);
    if (!check.ok) {
      const login = new URL("/login", req.url);
      login.searchParams.set("next", pathname + search);
      const res = api ? NextResponse.json({ error: "Sesi berakhir. Masuk lagi." }, { status: 401 }) : NextResponse.redirect(login);
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    if (!check.renewed) return NextResponse.next();
    // Renewed: the page behind this request sees the new session already.
    req.cookies.set(SESSION_COOKIE, check.renewed);
    const res = NextResponse.next({ request: req });
    res.cookies.set(SESSION_COOKIE, check.renewed, sessionCookieOptions());
    return res;
  }

  // An admin who is still signed in doesn't need the login page.
  if (pathname === "/login" && req.cookies.has(SESSION_COOKIE)) {
    const check = await checkSession(req.cookies.get(SESSION_COOKIE)?.value);
    if (check.ok) return NextResponse.redirect(new URL("/admin", req.url));
  }

  // Refresh the customer Supabase session on every other page.
  return updateSession(req);
}

export const config = {
  matcher: [
    // All pages except API routes, auth callback, and static assets.
    "/((?!api|auth|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
    "/api/admin/:path*",
  ],
};
