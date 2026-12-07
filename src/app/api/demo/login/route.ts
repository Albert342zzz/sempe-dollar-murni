import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { DEMO_ADMIN_EMAIL, isDemoDatabase } from "@/lib/demo/guard";
import { limitByIp } from "@/lib/rate-limit";

// One-click admin login for the demo deployment. Does not exist (404) unless
// DEMO_MODE=true AND the database carries the demo marker.
export async function POST(req: Request) {
  if (!(await isDemoDatabase(prisma))) {
    return new NextResponse(null, { status: 404 });
  }

  const limit = limitByIp(req, "demo-login", 20, 60_000);
  if (!limit.ok) {
    return new NextResponse("Terlalu banyak percobaan, coba lagi sebentar.", {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfter) },
    });
  }

  const token = await createSession(DEMO_ADMIN_EMAIL);
  const res = NextResponse.redirect(new URL("/admin", req.url), 303);
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60, // matches the 1h JWT
    path: "/",
  });
  return res;
}
