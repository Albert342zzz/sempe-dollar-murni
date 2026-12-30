import { NextResponse } from "next/server";
import { ATTEMPT_COOKIE, ATTEMPT_SECONDS, authorizeUrl, googleClient, newAttempt } from "@/lib/google-login";
import { SUPABASE_LOGIN } from "@/lib/login-provider";
import { safePath } from "@/lib/safe-path";
import { SITE_URL } from "@/lib/site";

// GET /auth/google?next=/admin/sales — start signing in with Google (only on a
// site without Supabase).
export async function GET(request: Request) {
  if (SUPABASE_LOGIN) return new NextResponse(null, { status: 404 });
  const client = googleClient();
  if (!client) return NextResponse.redirect(new URL("/login?error=not-set", SITE_URL));

  const attempt = newAttempt(safePath(new URL(request.url).searchParams.get("next"), ""));
  const res = NextResponse.redirect(authorizeUrl(attempt, client.id, new URL("/auth/google/callback", SITE_URL).toString()));
  res.cookies.set(ATTEMPT_COOKIE, JSON.stringify(attempt), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // sent along when Google sends the browser back
    maxAge: ATTEMPT_SECONDS,
    path: "/auth/google",
  });
  return res;
}
