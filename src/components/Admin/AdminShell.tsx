"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { FiMenu } from "react-icons/fi";
import AdminSidebar from "./AdminSidebar";
import RemindersProvider from "./reminders/RemindersProvider";
import AccountMenu, { type AccountInfo } from "./reminders/AccountMenu";
import AssistantFab, { type AssistantConfig } from "./assistant/AssistantFab";
import type { Reminder } from "@/lib/reminders";

const PAGE_TITLES: Record<string, string> = {
  "/admin": "Dashboard",
  "/admin/assistant": "Asisten AI",
  "/admin/products": "Produk",
  "/admin/orders": "Pesanan",
  "/admin/sales": "Nota Penjualan",
  "/admin/sales/piutang": "Piutang",
  "/admin/sales/toko": "Daftar Toko",
  "/admin/reports": "Laporan",
  "/admin/analytics": "Analitik Penjualan",
  "/admin/production": "Rencana Produksi",
  "/admin/production-log": "Catat Produksi",
  "/admin/cashbook": "Buku Kas",
  "/admin/accounts": "Kas & Bank",
  "/admin/profit": "Laba Rugi",
  "/admin/recap": "Rekap Tahunan",
  "/admin/sheets": "Google Sheets",
  "/admin/setup": "Persiapan Buku",
  "/admin/attendance": "Absensi Karyawan",
  "/admin/stock": "Stok Barang Jadi",
  "/admin/materials": "Bahan Baku",
  "/admin/recipes": "Resep & HPP",
  "/admin/shopping": "Daftar Belanja",
  "/admin/insights": "Insight Web",
  "/admin/gallery": "Galeri",
  "/admin/outlets": "Cabang & Toko",
  "/admin/faq": "FAQ",
  "/admin/users": "Pengguna",
};

export default function AdminShell({
  children,
  demo = false,
  account,
  reminders,
  assistant,
}: {
  children: React.ReactNode;
  demo?: boolean;
  account: AccountInfo;
  reminders: Reminder[];
  assistant: AssistantConfig;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const title = PAGE_TITLES[pathname] ?? "Admin";

  return (
    <RemindersProvider initial={reminders}>
      <div className="flex min-h-screen bg-cream-soft">
        {/* Mobile top bar */}
        <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 bg-ink px-4 shadow-lg md:hidden">
          <button
            onClick={() => setOpen(true)}
            aria-label="Buka menu"
            className="rounded-lg p-1.5 text-cream/70 transition-colors hover:bg-cream/10 hover:text-cream"
          >
            <FiMenu className="text-xl" />
          </button>
          <span className="min-w-0 flex-1 truncate text-sm font-medium tracking-wide text-cream">{title}</span>
          <AccountMenu account={account} tone="dark" />
        </div>

        {/* Mobile backdrop */}
        {open && (
          <div
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm md:hidden"
            onClick={() => setOpen(false)}
          />
        )}

        <AdminSidebar menuOpen={open} onClose={() => setOpen(false)} />

        {/* Page content — pt-14 clears the fixed mobile topbar, pb-24 the floating assistant button */}
        <main className="min-w-0 flex-1 overflow-x-clip pt-14 pb-24 md:pt-0">
          {/* Desktop top bar: the account button sits top right */}
          <div className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-brown/10 bg-cream-soft/90 px-6 backdrop-blur md:flex md:px-8">
            <span className="text-sm text-ink/50">{title}</span>
            <AccountMenu account={account} />
          </div>
          {demo && (
            <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900 sm:text-sm">
              <strong>Mode demo</strong> — semua data di sini contoh dan direset setiap malam.
            </div>
          )}
          {children}
        </main>

        <AssistantFab config={assistant} />
      </div>
    </RemindersProvider>
  );
}
