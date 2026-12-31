import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { cookies } from "next/headers";
import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { ONLINE_ORDERS } from "@/lib/features";
import { SUPABASE_LOGIN } from "@/lib/login-provider";
import { NEXT_COOKIE, safePath } from "@/lib/safe-path";

// OAuth callback of Supabase Auth: exchange `code` for a session, then
// redirect back. Without Supabase, app/auth/google does this.
export async function GET(request: Request) {
  if (!SUPABASE_LOGIN) return new NextResponse(null, { status: 404 });
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Asked for before signing in (?next=), only ever a path on this site.
  const jar = await cookies();
  const asked = searchParams.get("next") ?? jar.get(NEXT_COOKIE)?.value;
  jar.delete(NEXT_COOKIE);
  const next = safePath(asked);

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.session) {
      const userId = data.session.user.id;
      const email = data.session.user.email ?? "";

      try {
        const profile = await prisma.userProfile.findUnique({
          where: { userId },
        });

        // Customers have no account while online ordering is off: only admins
        // and invited admins get in.
        if (!ONLINE_ORDERS && profile?.role !== "ADMIN") {
          const invite =
            !profile && email ? await prisma.userInvite.findUnique({ where: { email: email.toLowerCase() } }) : null;
          if (invite?.role !== "ADMIN") {
            await supabase.auth.signOut({ scope: "local" });
            return NextResponse.redirect(`${origin}/login?error=admin-only`);
          }
        }

        if (!profile) {
          // New user — collect nickname + phone first.
          return NextResponse.redirect(
            `${origin}/complete-profile?next=${encodeURIComponent(next)}`
          );
        }

        // Profile exists — redirect to destination, setting admin JWT if applicable.
        // Admins land in the admin unless they came for something else.
        const isAdmin = profile.role === "ADMIN";
        const destination = NextResponse.redirect(`${origin}${isAdmin ? safePath(asked, "/admin") : next}`);

        if (isAdmin) {
          const token = await createSession(profile.email || email);
          destination.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
        }

        return destination;
      } catch (e) {
        console.error("[auth/callback] profile check failed:", e);
        // Fail open: session is valid, still redirect.
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
