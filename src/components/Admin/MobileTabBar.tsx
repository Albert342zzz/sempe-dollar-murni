"use client";

// The phone's bottom bar, like a phone app: the daily menus one tap away and
// "Nota" as the big round button in the middle, which opens a new nota.
// Everything else is on the Menu page. Big icons with their names always
// shown, for older users. Hidden while a nota is being filled in and while
// the keyboard is up (see .admin-shell in globals.css).

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FiCalendar, FiCreditCard, FiHome, FiMenu, FiPlus } from "react-icons/fi";
import type { IconType } from "react-icons";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { ALL_NAV_ITEMS, matchesNav } from "@/components/Admin/admin-nav";
import { hasReminder } from "@/lib/reminders";

type Tab = { icon: IconType; label: string; href: string };

const LEFT: Tab[] = [
  { icon: FiHome, label: "Beranda", href: "/admin" },
  { icon: FiCalendar, label: "Absensi", href: "/admin/attendance" },
];
const RIGHT: Tab[] = [{ icon: FiCreditCard, label: "Piutang", href: "/admin/sales/piutang" }];
export const MENU_HREF = "/admin/menu";
// A fresh value per tap, so tapping it on the nota page opens a new one too.
export const newNotaHref = () => `/admin/sales?baru=${Date.now()}`;
const TAB_HREFS = [...LEFT, ...RIGHT].map((t) => t.href);

// The bar's own pages: the top bar shows the logo there, a back arrow elsewhere.
export const isTabRoot = (pathname: string) => [...TAB_HREFS, "/admin/sales", MENU_HREF].includes(pathname);

// Which tab lights up: its own pages, "Nota" on the nota page, and "Menu" for
// every other page (so there is always a "you are here").
export function activeTab(pathname: string): string {
  const own = TAB_HREFS.find((h) => matchesNav(pathname, h));
  if (own) return own;
  if (pathname === "/admin/sales") return "/admin/sales";
  return MENU_HREF;
}

const tabClass = "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 text-[13px] leading-tight font-medium";

function TabLink({ tab, active, due }: { tab: Tab; active: boolean; due: boolean }) {
  const Icon = tab.icon;
  return (
    <Link href={tab.href} aria-current={active ? "page" : undefined} className={`${tabClass} ${active ? "text-terracotta" : "text-ink/60"}`}>
      <span className="relative">
        <Icon className="text-[26px]" />
        {due && <ReminderDot className="absolute -top-0.5 -right-1.5" />}
      </span>
      <span className={active ? "font-semibold" : ""}>{tab.label}</span>
      {due && <span className="sr-only">(perlu diisi)</span>}
    </Link>
  );
}

export default function MobileTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { reminders } = useReminders();
  const active = activeTab(pathname);
  // The Menu tab gets a dot when a menu that has no tab of its own needs filling in.
  const menuDue = ALL_NAV_ITEMS.some((i) => !TAB_HREFS.includes(i.href) && i.href !== "/admin/sales" && hasReminder(reminders, i.href));
  const notaActive = active === "/admin/sales";
  const notaDue = hasReminder(reminders, "/admin/sales");

  return (
    <nav
      aria-label="Menu utama"
      className="admin-tabbar fixed inset-x-0 bottom-0 z-30 border-t border-brown/15 bg-cream-soft/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(61,44,30,0.08)] backdrop-blur md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch">
        {LEFT.map((t) => (
          <TabLink key={t.href} tab={t} active={active === t.href} due={hasReminder(reminders, t.href)} />
        ))}

        {/* The round "new nota" button, raised above the bar. */}
        <button type="button" onClick={() => router.push(newNotaHref())} aria-label={notaDue ? "Buat nota baru (belum ada nota hari ini)" : "Buat nota baru"} className={`${tabClass} ${notaActive ? "text-terracotta" : "text-ink/60"}`}>
          <span className="relative -mt-7 flex h-15 w-15 items-center justify-center rounded-full bg-terracotta text-white shadow-lg ring-4 ring-cream-soft transition-transform active:scale-95">
            <FiPlus className="text-[30px]" />
            {notaDue && <ReminderDot className="absolute top-0 right-0" />}
          </span>
          <span className={notaActive ? "font-semibold" : ""}>Nota</span>
        </button>

        {RIGHT.map((t) => (
          <TabLink key={t.href} tab={t} active={active === t.href} due={hasReminder(reminders, t.href)} />
        ))}
        <TabLink tab={{ icon: FiMenu, label: "Menu", href: MENU_HREF }} active={active === MENU_HREF} due={menuDue} />
      </div>
    </nav>
  );
}
