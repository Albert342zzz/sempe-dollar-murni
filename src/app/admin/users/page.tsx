import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import UserManager from "@/components/Admin/UserManager";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pengguna",
};

export default async function UsersPage() {
  const [users, invites] = await Promise.all([
    prisma.userProfile.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.userInvite.findMany({ orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <AdminPage title="Pengguna" description="Kelola akun pelanggan dan hak akses admin." short="Pelanggan dan admin.">
      <UserManager users={users} invites={invites} />
    </AdminPage>
  );
}
