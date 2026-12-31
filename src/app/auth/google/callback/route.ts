import { NextResponse, type NextRequest } from "next/server";
import { adminEmail } from "@/lib/admin-access";
import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { ATTEMPT_COOKIE, googleAccount, googleClient, readAttempt } from "@/lib/google-login";
import { SUPABASE_LOGIN } from "@/lib/login-provider";
import { limitByIp } from "@/lib/rate-limit";
import { safePath } from "@/lib/safe-path";
import { SITE_URL } from "@/lib/site";

// GET /auth/google/callback?code=…&state=… — Google sends the browser back
// here. An admin gets the admin session; everyone else goes to the login page.
export async function GET(request: NextRequest) {
  if (SUPABASE_LOGIN) return new NextResponse(null, { status: 404 });

  // One attempt, one answer: the cookie goes away whatever happens.
  const go = (path: string) => {
    const res = NextResponse.redirect(new URL(path, SITE_URL));
    res.cookies.set(ATTEMPT_COOKIE, "", { path: "/auth/google", maxAge: 0 });
    return res;
  };

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const attempt = readAttempt(request.cookies.get(ATTEMPT_COOKIE)?.value);
  const client = googleClient();
  // Also "Cancel" on Google's page (?error=access_denied), or a page left open too long.
  if (!code || !client || !attempt || searchParams.get("state") !== attempt.state) return go("/login?error=auth");
  if (!limitByIp(request, "google-login", 20, 60_000).ok) return go("/login?error=auth");

  try {
    const account = await googleAccount(code, attempt, client, new URL("/auth/google/callback", SITE_URL).toString());
    const email = await adminEmail(account);
    if (!email) return go("/login?error=admin-only");
    const res = go(safePath(attempt.next, "/admin"));
    res.cookies.set(SESSION_COOKIE, await createSession(email), sessionCookieOptions());
    return res;
  } catch (e) {
    console.error("[auth/google] sign-in failed:", e instanceof Error ? e.message : e);
    return go("/login?error=auth");
  }
}
