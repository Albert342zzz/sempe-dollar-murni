import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

// Who is signed in (account button, Akun page, the home greeting): the
// session's email and, when they have a profile, its nickname.
export const currentAccount = cache(async (): Promise<{ name: string; email: string }> => {
  const { name, email } = await sessionAccount();
  const profile = email ? await prisma.userProfile.findFirst({ where: { email }, select: { nickname: true } }) : null;
  return { name: profile?.nickname || name, email };
});

// The same without the database: what the session cookie itself says.
export async function sessionAccount(): Promise<{ name: string; email: string }> {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const email = typeof session?.email === "string" ? session.email : "";
  return { name: email.split("@")[0] || "Admin", email };
}
