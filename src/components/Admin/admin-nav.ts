// Every admin menu in one list, shared by the desktop sidebar, the phone's
// "Menu" page and the bottom bar, so a new menu shows up everywhere at once.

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
  FiTarget,
  FiCpu,
  FiAward,
} from "react-icons/fi";
import type { IconType } from "react-icons";
import { ONLINE_ORDERS } from "@/lib/features";

export type NavItem = { icon: IconType; label: string; href: string };
export type NavGroup = { icon: IconType; label: string; items: NavItem[] };

// Single links and collapsible groups, in display order.
export const NAV: (NavItem | NavGroup)[] = [
  { icon: FiGrid, label: "Dashboard", href: "/admin" },
  {
    icon: FiDollarSign,
    label: "Penjualan",
    items: [
      ...(ONLINE_ORDERS ? [{ icon: FiShoppingBag, label: "Pesanan", href: "/admin/orders" }] : []),
      { icon: FiEdit3, label: "Nota", href: "/admin/sales" },
      { icon: FiCreditCard, label: "Piutang", href: "/admin/sales/piutang" },
      { icon: FiHome, label: "Toko", href: "/admin/sales/toko" },
      { icon: FiAward, label: "Omset per Toko", href: "/admin/sales/omset" },
      { icon: FiFileText, label: "Laporan", href: "/admin/reports" },
      { icon: FiTrendingUp, label: "Analitik", href: "/admin/analytics" },
    ],
  },
  {
    icon: FiBook,
    label: "Keuangan",
    items: [
      { icon: FiBook, label: "Buku Kas", href: "/admin/cashbook" },
      { icon: FiBriefcase, label: "Kas", href: "/admin/accounts" },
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
      { icon: FiTarget, label: "Rencana Lebaran", href: "/admin/season" },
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
  { icon: FiCpu, label: "Pemantauan AI", href: "/admin/ai" },
];

export const isGroup = (n: NavItem | NavGroup): n is NavGroup => "items" in n;

export const ALL_NAV_ITEMS: NavItem[] = NAV.flatMap((n) => (isGroup(n) ? n.items : [n]));

// Detail pages (e.g. /admin/materials/3) keep their parent link highlighted.
export function matchesNav(pathname: string, href: string) {
  if (href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Only the most specific match is active, so /admin/sales/piutang lights up
// "Piutang" and not "Nota" (/admin/sales) as well.
export function isNavActive(pathname: string, href: string, items: { href: string }[] = ALL_NAV_ITEMS) {
  if (!matchesNav(pathname, href)) return false;
  return !items.some((i) => i.href.length > href.length && matchesNav(pathname, i.href));
}

// Where the phone's back arrow goes when there is no admin page to go back
// to (e.g. opened straight from a home-screen shortcut): a detail page's own
// menu (/admin/materials/3 -> /admin/materials), otherwise "Semua Menu";
// the pages opened from the home go back to it.
export function upHref(pathname: string): string {
  if (pathname === "/admin/menu" || pathname === "/admin/dashboard") return "/admin";
  if (ALL_NAV_ITEMS.some((i) => i.href === pathname)) return "/admin/menu"; // a menu of its own
  const parent = ALL_NAV_ITEMS.filter((i) => i.href !== pathname && matchesNav(pathname, i.href)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];
  return parent?.href ?? "/admin/menu";
}
