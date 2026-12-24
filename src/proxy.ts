import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySession, SESSION_COOKIE } from "@/lib/auth";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(req: NextRequest) {
  // Protect /admin pages with the separate admin JWT cookie. They don't use the
  // customer's Supabase session, so they skip its (network) refresh below.
  if (req.nextUrl.pathname.startsWith("/admin")) {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    if (!(await verifySession(token))) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.next();
  }

  // Refresh the customer Supabase session on every other page.
  return updateSession(req);
}

export const config = {
  matcher: [
    // All pages except API routes, auth callback, and static assets.
    "/((?!api|auth|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};
