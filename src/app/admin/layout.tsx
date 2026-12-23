import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import AdminShell from "@/components/Admin/AdminShell";
import { isDemoMode } from "@/lib/demo/guard";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { loadReminders } from "@/lib/reminders-data";
import { assistantProvider } from "@/lib/assistant/agent";
import { ASSISTANT_SUGGESTIONS, PROVIDER_NAME } from "@/lib/assistant/suggestions";

export const metadata: Metadata = {
  title: "Admin - Sempe Dollar Murni",
  description: "Panel admin Sempe Dollar Murni.",
  // Installable to the phone's home screen as "Sempe Admin" (public/app.webmanifest).
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: "Sempe Admin", statusBarStyle: "default" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};

// The status bar takes the top bar's colour; "cover" lets the bottom bar keep
// clear of the iPhone home indicator (env(safe-area-inset-bottom)).
export const viewport: Viewport = {
  themeColor: "#3d2c1e",
  viewportFit: "cover",
};


// Who is signed in (for the account button): the session's email and, when
// they have a profile, its nickname.
async function currentAccount() {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const email = typeof session?.email === "string" ? session.email : "";
  const profile = email ? await prisma.userProfile.findFirst({ where: { email }, select: { nickname: true } }) : null;
  return { name: profile?.nickname || email.split("@")[0] || "Admin", email };
}

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [account, reminders] = await Promise.all([currentAccount(), loadReminders().catch(() => [])]);
  const provider = assistantProvider();
  return (
    <AdminShell
      demo={isDemoMode()}
      account={account}
      reminders={reminders}
      assistant={{
        enabled: provider !== null,
        providerLabel: provider ? `${PROVIDER_NAME[provider.name]} (${provider.model})` : null,
        suggestions: ASSISTANT_SUGGESTIONS,
      }}
    >
      {children}
    </AdminShell>
  );
}
