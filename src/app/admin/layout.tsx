import type { Metadata, Viewport } from "next";
import AdminShell from "@/components/Admin/AdminShell";
import { isDemoMode } from "@/lib/demo/guard";
import { currentAccount, sessionAccount } from "@/lib/admin-account";
import { installedApp } from "@/lib/pwa-app";
import { splashImages } from "@/lib/pwa-splash";
import { appVersion } from "@/lib/version";
import { assistantProvider } from "@/lib/assistant/agent";
import { ASSISTANT_SUGGESTIONS, PROVIDER_NAME } from "@/lib/assistant/suggestions";

const app = installedApp(isDemoMode());

export const metadata: Metadata = {
  title: "Admin - Sempe Dollar Murni",
  description: "Panel admin Sempe Dollar Murni.",
  // Installable to the phone's home screen as "Sempe Admin", or
  // "Sempe Demo" on the demo (lib/pwa-app.ts).
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: app.name, statusBarStyle: "default", startupImage: splashImages },
  icons: { apple: `${app.icons}/apple-touch-icon.png` },
};

// The status bar takes the top bar's colour; "cover" lets the bottom bar keep
// clear of the iPhone home indicator (env(safe-area-inset-bottom)).
export const viewport: Viewport = {
  themeColor: "#3d2c1e",
  viewportFit: "cover",
};

// Nothing here may wait for the database: this frame comes before every page,
// so its loading screen would only show afterwards. The nickname streams in
// and the reminders are fetched by RemindersProvider.
export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const account = await sessionAccount();
  const provider = assistantProvider();
  return (
    <AdminShell
      demo={isDemoMode()}
      version={appVersion()}
      account={account}
      profile={currentAccount().catch(() => account)}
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
