import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

// Who is signed in (account button, Akun page, the home greeting): the
// session's email and, when they have a profile, its nickname.
export async function currentAccount(): Promise<{ name: string; email: string }> {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const email = typeof session?.email === "string" ? session.email : "";
  const profile = email ? await prisma.userProfile.findFirst({ where: { email }, select: { nickname: true } }) : null;
  return { name: profile?.nickname || email.split("@")[0] || "Admin", email };
}
