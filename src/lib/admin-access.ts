// May this Google account into the admin? Only for the direct Google login
// (lib/google-login.ts); on the demo app/auth/callback decides.

import { prisma } from "@/lib/prisma";
import { anyCase } from "@/lib/database-provider";
import type { GoogleAccount } from "@/lib/google-login";
import { sanitizeName } from "@/lib/validation";

// The admin's email to sign in with, or null when this isn't an admin.
//   - an admin already: yes
//   - invited as an admin on /admin/users: yes, and the invite is used up
//   - FIRST_ADMIN_EMAIL, while the database has no admin at all: yes. A new
//     production database starts empty, so nobody could invite anyone. It
//     stops working as soon as there is an admin.
export async function adminEmail(account: GoogleAccount, firstAdmin = process.env.FIRST_ADMIN_EMAIL): Promise<string | null> {
  const { email } = account;
  const admin = await prisma.userProfile.findFirst({ where: { email: anyCase(email), role: "ADMIN" }, select: { email: true } });
  if (admin) return admin.email;

  const invite = await prisma.userInvite.findUnique({ where: { email } });
  const invited = invite?.role === "ADMIN";
  const first =
    !invited &&
    firstAdmin?.trim().toLowerCase() === email &&
    (await prisma.userProfile.count({ where: { role: "ADMIN" } })) === 0;
  if (!invited && !first) return null;

  // Name and phone can be filled in on /admin/users; nothing needs them first.
  const nickname = sanitizeName(account.name).trim().slice(0, 40) || "Admin";
  const userId = `google:${account.id}`;
  await prisma.$transaction([
    prisma.userProfile.upsert({
      where: { userId },
      create: { userId, email, nickname, phone: "", role: "ADMIN" },
      update: { email, role: "ADMIN" },
    }),
    prisma.userInvite.deleteMany({ where: { email } }),
  ]);
  return email;
}
