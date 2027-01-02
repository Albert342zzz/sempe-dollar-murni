"use client";

import { Suspense, use, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FiChevronLeft } from "react-icons/fi";
import AdminSidebar from "./AdminSidebar";
import Logo from "@/components/Logo";
import MobileTabBar, { isTabRoot } from "./MobileTabBar";
import { upHref } from "./admin-nav";
import LogoutButton from "./LogoutButton";
import LiveRefresh from "./LiveRefresh";
import { eloquia } from "@/lib/fonts";
import RemindersProvider from "./reminders/RemindersProvider";
import AccountMenu, { type AccountInfo } from "./reminders/AccountMenu";
import AssistantFab, { type AssistantConfig } from "./assistant/AssistantFab";

const PAGE_TITLES: Record<string, string> = {
  "/admin": "Dashboard",
  "/admin/assistant": "Asisten AI",
  "/admin/menu": "Semua Menu",
  "/admin/dashboard": "Dashboard",
  "/admin/account": "Akun",
  "/admin/products": "Produk",
  "/admin/orders": "Pesanan",
  "/admin/sales": "Nota Penjualan",
  "/admin/sales/piutang": "Piutang",
  "/admin/sales/toko": "Daftar Toko",
  "/admin/sales/omset": "Omset per Toko",
  "/admin/reports": "Laporan",
  "/admin/analytics": "Analitik Penjualan",
  "/admin/production": "Rencana Produksi",
  "/admin/season": "Rencana Lebaran",
  "/admin/production-log": "Catat Produksi",
  "/admin/cashbook": "Buku Kas",
  "/admin/cashbook/new": "Catat Pengeluaran",
  "/admin/accounts": "Kas",
  "/admin/profit": "Laba Rugi",
  "/admin/recap": "Rekap Tahunan",
  "/admin/sheets": "Google Sheets",
  "/admin/setup": "Persiapan Buku",
  "/admin/attendance": "Absensi Karyawan",
  "/admin/attendance/wages": "Rekap Upah",
  "/admin/stock": "Stok Barang Jadi",
  "/admin/materials": "Bahan Baku",
  "/admin/recipes": "Resep & HPP",
  "/admin/shopping": "Daftar Belanja",
  "/admin/insights": "Insight Web",
  "/admin/gallery": "Galeri",
  "/admin/outlets": "Cabang & Toko",
  "/admin/faq": "FAQ",
  "/admin/users": "Pengguna",
  "/admin/ai": "Pemantauan AI",
};

function ProfileMenu({ profile }: { profile: Promise<AccountInfo> }) {
  return <AccountMenu account={use(profile)} />;
}

export default function AdminShell({
  children,
  demo = false,
  version,
  account,
  profile,
  assistant,
}: {
  children: React.ReactNode;
  demo?: boolean;
  version: string;
  account: AccountInfo; // from the session, at once
  profile: Promise<AccountInfo>; // with the nickname, once it is read
  assistant: AssistantConfig;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const title = // Detail pages (/admin/materials/12) carry their list's name.
    PAGE_TITLES[pathname] ?? PAGE_TITLES[pathname.replace(/\/\d+$/, "")] ?? "Admin";

  // Admin pages visited in this tab, so the back arrow only goes back while
  // the previous page is an admin page; otherwise it goes up (upHref) and
  // never leaves the app.
  const trail = useRef<string[]>([]);
  useEffect(() => {
    const t = trail.current;
    if (t[t.length - 1] === pathname) return;
    if (t[t.length - 2] === pathname) t.pop(); // came back
    else t.push(pathname);
  }, [pathname]);
  function goBack() {
    if (trail.current.length >= 2) router.back();
    else {
      trail.current = [];
      router.replace(upHref(pathname));
    }
  }

  return (
    <RemindersProvider>
      <div className="admin-shell flex min-h-screen bg-cream-soft">
        {/* Phone top bar: the logo (a back arrow on pages outside the bottom
            bar), the page name, the reminders bell and sign out. The menus are
            in the bottom bar (MobileTabBar) and on the home. */}
        <div className={`fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-2 bg-ink px-4 md:hidden ${pathname === "/admin" ? "" : "shadow-lg"}`}>
          {isTabRoot(pathname) ? (
            <span aria-hidden className="shrink-0">
              <Logo className="size-10 rounded-full bg-cream" priority />
            </span>
          ) : (
            <button
              type="button"
              onClick={goBack}
              aria-label="Kembali"
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-cream transition-colors hover:bg-cream/10 active:bg-cream/20"
            >
              <FiChevronLeft className="text-3xl" />
            </button>
          )}
          {pathname === "/admin" ? (
            <span className={`${eloquia.className} min-w-0 flex-1 truncate text-lg text-cream`}>Sempe Dollar Murni</span>
          ) : (
            <span className="min-w-0 flex-1 truncate text-base font-medium tracking-wide text-cream">{title}</span>
          )}
          <AccountMenu account={account} tone="dark" variant="bell" />
          <LogoutButton variant="icon" />
        </div>

        <AdminSidebar version={version} />

        {/* Page content: pt-14 clears the phone top bar; at the bottom, room for
            the phone's bottom bar, or the floating assistant button on desktop. */}
        <main className="min-w-0 flex-1 overflow-x-clip pt-14 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pt-0 md:pb-24">
          {/* Desktop top bar: the account button sits top right */}
          <div className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-brown/10 bg-cream-soft/90 px-6 backdrop-blur md:flex md:px-8">
            <span className="text-sm text-ink/50">{title}</span>
            <Suspense fallback={<AccountMenu account={account} />}>
              <ProfileMenu profile={profile} />
            </Suspense>
          </div>
          {demo && (
            <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900 sm:text-sm">
              <strong>Mode demo</strong> — semua data di sini contoh dan direset setiap malam.
            </div>
          )}
          {children}
        </main>

        <LiveRefresh />
        <AssistantFab config={assistant} />
        <MobileTabBar />
      </div>
    </RemindersProvider>
  );
}
