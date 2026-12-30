// Decides whether an admin session may go on, for the proxy: valid signature,
// and at most once an hour a look in the database whether the account is still
// an admin. A session that passes that look is renewed for another 30 days.

import { RECHECK_SECONDS, createSession, sessionAge, verifySession } from "@/lib/auth";
import { anyCase } from "@/lib/database-provider";

export type SessionCheck = { ok: false } | { ok: true; renewed?: string };

export async function stillAdmin(email: string): Promise<boolean> {
  // Loaded only when needed: most requests never touch the database here.
  const { prisma } = await import("@/lib/prisma");
  const admin = await prisma.userProfile.findFirst({
    where: { email: anyCase(email), role: "ADMIN" },
    select: { id: true },
  });
  return admin !== null;
}

export async function checkSession(
  token: string | undefined,
  isStillAdmin: (email: string) => Promise<boolean> = stillAdmin,
): Promise<SessionCheck> {
  const session = await verifySession(token);
  if (!session || typeof session.email !== "string") return { ok: false };
  if (sessionAge(session) < RECHECK_SECONDS) return { ok: true };
  try {
    if (!(await isStillAdmin(session.email))) return { ok: false };
  } catch (e) {
    // Database unreachable: don't sign anyone out for it. Nothing can be read
    // or changed meanwhile, and isAdmin() still refuses a stale session.
    console.error("[session] role check failed:", e);
    return { ok: true };
  }
  return { ok: true, renewed: await createSession(session.email) };
}
