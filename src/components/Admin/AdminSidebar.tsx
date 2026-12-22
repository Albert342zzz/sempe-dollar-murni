"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FiGrid,
  FiBox,
  FiShoppingBag,
  FiUsers,
  FiFileText,
  FiTrendingUp,
  FiPackage,
  FiLayers,
  FiClipboard,
  FiBookOpen,
  FiShoppingCart,
  FiImage,
  FiMapPin,
  FiHelpCircle,
  FiBarChart2,
  FiArrowLeft,
  FiLogOut,
  FiX,
  FiChevronDown,
  FiGlobe,
  FiDollarSign,
  FiEdit3,
  FiActivity,
  FiBook,
  FiCreditCard,
  FiCalendar,
  FiArchive,
  FiPieChart,
  FiBriefcase,
  FiHome,
  FiColumns,
  FiShare2,
  FiCheckSquare,
} from "react-icons/fi";
import type { IconType } from "react-icons";
import { eloquia } from "@/lib/fonts";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { hasReminder } from "@/lib/reminders";

type NavItem = { icon: IconType; label: string; href: string };
type NavGroup = { icon: IconType; label: string; items: NavItem[] };

// Single links and collapsible groups, in display order.
const nav: (NavItem | NavGroup)[] = [
  { icon: FiGrid, label: "Dashboard", href: "/admin" },
  {
    icon: FiDollarSign,
    label: "Penjualan",
    items: [
      { icon: FiShoppingBag, label: "Pesanan", href: "/admin/orders" },
      { icon: FiEdit3, label: "Nota", href: "/admin/sales" },
      { icon: FiCreditCard, label: "Piutang", href: "/admin/sales/piutang" },
      { icon: FiHome, label: "Toko", href: "/admin/sales/toko" },
      { icon: FiFileText, label: "Laporan", href: "/admin/reports" },
      { icon: FiTrendingUp, label: "Analitik", href: "/admin/analytics" },
    ],
  },
  {
    icon: FiCreditCard,
    label: "Keuangan",
    items: [
      { icon: FiBook, label: "Buku Kas", href: "/admin/cashbook" },
      { icon: FiBriefcase, label: "Kas & Bank", href: "/admin/accounts" },
      { icon: FiPieChart, label: "Laba Rugi", href: "/admin/profit" },
      { icon: FiColumns, label: "Rekap Tahunan", href: "/admin/recap" },
      { icon: FiShare2, label: "Google Sheets", href: "/admin/sheets" },
      { icon: FiCheckSquare, label: "Persiapan Buku", href: "/admin/setup" },
    ],
  },
  {
    icon: FiPackage,
    label: "Produksi",
    items: [
      { icon: FiBox, label: "Produk", href: "/admin/products" },
      { icon: FiLayers, label: "Bahan Baku", href: "/admin/materials" },
      { icon: FiBookOpen, label: "Resep & HPP", href: "/admin/recipes" },
      { icon: FiActivity, label: "Catat Produksi", href: "/admin/production-log" },
      { icon: FiCalendar, label: "Absensi Karyawan", href: "/admin/attendance" },
      { icon: FiArchive, label: "Stok Barang Jadi", href: "/admin/stock" },
      { icon: FiClipboard, label: "Rencana Produksi", href: "/admin/production" },
      { icon: FiShoppingCart, label: "Daftar Belanja", href: "/admin/shopping" },
    ],
  },
  {
    icon: FiGlobe,
    label: "Website",
    items: [
      { icon: FiImage, label: "Galeri", href: "/admin/gallery" },
      { icon: FiMapPin, label: "Cabang", href: "/admin/outlets" },
      { icon: FiHelpCircle, label: "FAQ", href: "/admin/faq" },
      { icon: FiBarChart2, label: "Insight Web", href: "/admin/insights" },
    ],
  },
  { icon: FiUsers, label: "Pengguna", href: "/admin/users" },
];

// Detail pages (e.g. /admin/materials/3) keep their parent link highlighted.
function matches(pathname: string, href: string) {
  if (href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

const allItems = nav.flatMap((n) => ("items" in n ? n.items : [n]));

// Only the most specific match is active, so /admin/sales/piutang lights up
// "Piutang" and not "Nota" (/admin/sales) as well.
function isActive(pathname: string, href: string) {
  if (!matches(pathname, href)) return false;
  return !allItems.some((i) => i.href.length > href.length && matches(pathname, i.href));
}

const itemClass =
  "group flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-sm transition-all duration-200";
const idleClass =
  "text-cream/60 hover:translate-x-1 hover:bg-cream/15 hover:text-cream active:scale-95 active:bg-cream/20 active:text-cream";

function NavLink({
  item,
  pathname,
  onClick,
}: {
  item: NavItem;
  pathname: string;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const active = isActive(pathname, item.href);
  const { reminders } = useReminders();
  const due = hasReminder(reminders, item.href);
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`${itemClass} ${
        active ? "bg-terracotta text-white shadow-sm" : idleClass
      }`}
    >
      <Icon
        className={`shrink-0 text-base transition-transform duration-200 ${
          active ? "" : "group-hover:scale-110 group-active:scale-90"
        }`}
      />
      <span>{item.label}</span>
      {due ? (
        <ReminderDot className="ml-auto" ring={active ? "ring-terracotta" : "ring-ink"} />
      ) : (
        active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/50" />
      )}
      {due && <span className="sr-only">(perlu diisi)</span>}
    </Link>
  );
}

type Props = {
  menuOpen?: boolean;
  onClose?: () => void;
};

export default function AdminSidebar({ menuOpen = false, onClose }: Props) {
  const pathname = usePathname();
  const { reminders } = useReminders();
  const activeGroup =
    nav.find(
      (n): n is NavGroup =>
        "items" in n && n.items.some((i) => isActive(pathname, i.href))
    )?.label ?? null;

  // A manual toggle only lasts until navigation; then the group containing the
  // current page opens again.
  const [toggled, setToggled] = useState<{
    path: string;
    group: string | null;
  } | null>(null);
  const openGroup = toggled?.path === pathname ? toggled.group : activeGroup;

  return (
    <aside
      className={[
        "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-ink shadow-2xl",
        "transition-transform duration-300 ease-in-out",
        menuOpen ? "translate-x-0" : "-translate-x-full",
        "md:sticky md:top-0 md:h-screen md:translate-x-0 md:shadow-none",
      ].join(" ")}
    >
      {/* Brand header */}
      <div className="relative flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-terracotta text-sm font-bold text-white shadow-sm">
          SD
        </div>
        <div>
          <p className={`${eloquia.className} text-[15px] leading-tight text-cream`}>
            Sempe Dollar
          </p>
          <p className="text-[11px] leading-none text-cream/40">Panel Admin</p>
        </div>

        {/* Close button — mobile only */}
        <button
          onClick={onClose}
          aria-label="Tutup menu"
          className="absolute right-3 top-3 rounded-lg p-1.5 text-cream/30 transition-colors hover:bg-cream/10 hover:text-cream md:hidden"
        >
          <FiX className="text-base" />
        </button>
      </div>

      <div className="mx-4 h-px bg-cream/10" />

      {/* Navigation */}
      <nav className="scrollbar-dark flex-1 space-y-0.5 overflow-y-auto py-4 pr-1 pl-3">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-cream/25">
          Menu
        </p>

        {nav.map((entry) => {
          if (!("items" in entry)) {
            return (
              <NavLink
                key={entry.href}
                item={entry}
                pathname={pathname}
                onClick={onClose}
              />
            );
          }

          const Icon = entry.icon;
          const open = openGroup === entry.label;
          const panelId = `admin-nav-${entry.label.toLowerCase()}`;
          return (
            <div key={entry.label}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() =>
                  setToggled({ path: pathname, group: open ? null : entry.label })
                }
                className={`${itemClass} ${
                  activeGroup === entry.label
                    ? "font-medium text-cream hover:bg-cream/15"
                    : idleClass
                }`}
              >
                <Icon className="shrink-0 text-base" />
                <span>{entry.label}</span>
                {/* A closed group shows a dot when one of its menus needs filling in. */}
                {!open && entry.items.some((i) => hasReminder(reminders, i.href)) && <ReminderDot className="ml-1" ring="ring-ink" />}
                <FiChevronDown
                  className={`ml-auto shrink-0 transition-transform duration-200 ${
                    open ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Collapsed links are inert, so keyboard focus skips them. */}
              <div
                id={panelId}
                inert={!open}
                className={`grid transition-[grid-template-rows] duration-200 ${
                  open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                }`}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="ml-6 space-y-0.5 border-l border-cream/10 py-1 pl-2 pr-1">
                    {entry.items.map((item) => (
                      <NavLink
                        key={item.href}
                        item={item}
                        pathname={pathname}
                        onClick={onClose}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer actions */}
      <div className="space-y-0.5 border-t border-cream/10 p-3">
        <Link
          href="/"
          onClick={onClose}
          className="group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-cream/50 transition-all duration-200 hover:translate-x-1 hover:bg-cream/15 hover:text-cream active:scale-95 active:bg-cream/20 active:text-cream"
        >
          <FiArrowLeft className="shrink-0 text-base transition-transform duration-200 group-hover:scale-110 group-active:scale-90" />
          Kembali ke Situs
        </Link>
        <a
          href="/api/admin/logout"
          onClick={onClose}
          className="group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-cream/50 transition-all duration-200 hover:translate-x-1 hover:bg-red-500/10 hover:text-red-400 active:scale-95 active:bg-red-500/15 active:text-red-400"
        >
          <FiLogOut className="shrink-0 text-base transition-transform duration-200 group-hover:scale-110 group-active:scale-90" />
          Keluar
        </a>
      </div>
    </aside>
  );
}
