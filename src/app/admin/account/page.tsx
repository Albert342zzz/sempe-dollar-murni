import Link from "next/link";
import { FiArrowLeft } from "react-icons/fi";
import { buttonClass } from "@/components/Button";
import BackupCard from "@/components/Admin/BackupCard";
import AdminPage from "@/components/Admin/ui/AdminPage";
import InstallHint from "@/components/Admin/InstallHint";
import LogoutButton from "@/components/Admin/LogoutButton";
import { currentAccount } from "@/lib/admin-account";
import { isDemoMode } from "@/lib/demo/guard";
import { installedApp } from "@/lib/pwa-app";
import { appVersion } from "@/lib/version";

export const dynamic = "force-dynamic";

const initialsOf = (name: string) => {
  const parts = name.trim().split(/[\s._@-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "A") + (parts[1]?.[0] ?? "")).toUpperCase();
};

// The phone's "Akun" tab: who is signed in, installing the app, a backup of the
// data, back to the site, and signing out.
export default async function AccountPage() {
  const account = await currentAccount();
  return (
    <AdminPage
      title="Akun"
      hero={
        <section className="flex items-center gap-4 rounded-3xl bg-cream-soft p-5 shadow-xl">
        <span aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-terracotta text-xl font-bold text-white">
          {initialsOf(account.name || account.email)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-xl font-semibold text-ink">{account.name}</p>
          {account.email && <p className="truncate text-base text-ink/60">{account.email}</p>}
        </div>
      </section>
      }
    >
      <div className="mx-auto max-w-lg space-y-5">
      <InstallHint appName={installedApp(isDemoMode()).name} />
      <BackupCard demo={isDemoMode()} />

      <div className="space-y-3">
        <Link href="/" className={buttonClass({ variant: "secondary", size: "lg", full: true })}>
          <FiArrowLeft /> Kembali ke situs
        </Link>
        <LogoutButton />
      </div>

      <p className="text-center text-base text-ink/60">Versi {appVersion()}</p>
      </div>
    </AdminPage>
  );
}
