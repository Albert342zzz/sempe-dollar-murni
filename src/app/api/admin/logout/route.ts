import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { SUPABASE_LOGIN } from "@/lib/login-provider";
import { createClient } from "@/lib/supabase/server";

// GET /api/admin/logout — clear admin JWT cookie + Supabase session, redirect to login.
export async function GET() {
  try {
    if (SUPABASE_LOGIN) await (await createClient()).auth.signOut();
  } catch {
    // ignore
  }

  // A path without the domain: behind a proxy (a normal server) the address
  // this route sees can be an internal one, like localhost.
  const res = new NextResponse(null, { status: 307, headers: { Location: "/login" } });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
