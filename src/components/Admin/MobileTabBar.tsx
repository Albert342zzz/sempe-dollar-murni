"use client";

// The phone's bottom bar, like a phone app: Beranda, Stok, "Catat" as the
// big round button in the middle (a popup: sale or expense), Laporan and Akun. Every
// other menu is on the home (round shortcuts and "Semua Menu"). Big icons with
// their names always shown, for older users. Hidden while a nota is being
// filled in and while the keyboard is up (see .admin-shell in globals.css).

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { FiArchive, FiFileText, FiHome, FiPlus, FiShoppingBag, FiUser, FiX } from "react-icons/fi";
import type { IconType } from "react-icons";
import LinkSpinner from "@/components/LinkSpinner";
import RecordChoices from "@/components/Admin/RecordChoices";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { matchesNav } from "@/components/Admin/admin-nav";
import { ONLINE_ORDERS } from "@/lib/features";
import { hasReminder } from "@/lib/reminders";

type Tab = { icon: IconType; label: string; href: string };

const HOME_HREF = "/admin";
const NOTA_HREF = "/admin/sales";
const LEFT: Tab[] = [
  { icon: FiHome, label: "Beranda", href: HOME_HREF },
  // "Pesanan" takes this place back once there are orders to follow up.
  ONLINE_ORDERS
    ? { icon: FiShoppingBag, label: "Pesanan", href: "/admin/orders" }
    : { icon: FiArchive, label: "Stok", href: "/admin/stock" },
];
const RIGHT: Tab[] = [
  { icon: FiFileText, label: "Laporan", href: "/admin/reports" },
  { icon: FiUser, label: "Akun", href: "/admin/account" },
];
const TAB_HREFS = [...LEFT, ...RIGHT].map((t) => t.href);

// The bar's own pages: the top bar shows the logo there, a back arrow elsewhere.
export const isTabRoot = (pathname: string) => [...TAB_HREFS, NOTA_HREF].includes(pathname);

// Which tab lights up: its own pages, "Catat" on the nota page, and "Beranda"
// for every other page, since they are all reached from the home.
export function activeTab(pathname: string): string {
  const own = TAB_HREFS.find((h) => matchesNav(pathname, h));
  if (own) return own;
  if (pathname === NOTA_HREF) return NOTA_HREF;
  return HOME_HREF;
}

const tabClass = "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 pt-2 pb-1.5 text-[13px] leading-tight font-medium";

function TabLink({ tab, active, due }: { tab: Tab; active: boolean; due: boolean }) {
  const Icon = tab.icon;
  return (
    <Link href={tab.href} aria-current={active ? "page" : undefined} className={`${tabClass} ${active ? "text-terracotta" : "text-ink/60"}`}>
      <span className="relative">
        <span className="flex h-[26px] w-[26px] items-center justify-center text-[26px]">
          <LinkSpinner className="h-6 w-6">
            <Icon />
          </LinkSpinner>
        </span>
        {due && <ReminderDot className="absolute -top-0.5 -right-1.5" />}
      </span>
      <span className={active ? "font-semibold" : ""}>{tab.label}</span>
      {due && <span className="sr-only">(perlu diisi)</span>}
    </Link>
  );
}

export default function MobileTabBar() {
  const pathname = usePathname();
  const [choosing, setChoosing] = useState(false);
  const catatRef = useRef<HTMLButtonElement>(null);
  const { reminders } = useReminders();
  const active = activeTab(pathname);
  const notaActive = active === NOTA_HREF;
  const notaDue = hasReminder(reminders, NOTA_HREF);
  // Beranda gets a dot for anything to do that has no tab of its own (the
  // home lists those).
  const dueOf = (href: string) =>
    href === HOME_HREF ? reminders.some((r) => !TAB_HREFS.includes(r.href) && r.href !== NOTA_HREF) : hasReminder(reminders, href);

  function close() {
    setChoosing(false);
    catatRef.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!choosing) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choosing]);

  return (
    <>
    <nav
      aria-label="Menu utama"
      className="admin-tabbar fixed inset-x-0 bottom-0 z-30 border-t border-brown/15 bg-cream-soft/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(61,44,30,0.08)] backdrop-blur md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch">
        {LEFT.map((t) => (
          <TabLink key={t.href} tab={t} active={active === t.href} due={dueOf(t.href)} />
        ))}

        {/* The round "Catat" button, raised above the bar. */}
        <button
          ref={catatRef}
          type="button"
          onClick={() => setChoosing(true)}
          aria-haspopup="dialog"
          aria-expanded={choosing}
          aria-label={notaDue ? "Catat (belum ada nota hari ini)" : "Catat"}
          className={`${tabClass} ${notaActive ? "text-terracotta" : "text-ink/60"}`}
        >
          <span className="relative -mt-7 flex h-15 w-15 items-center justify-center rounded-full bg-terracotta text-white shadow-lg ring-4 ring-cream-soft transition-transform active:scale-95">
            <FiPlus className="text-[30px]" />
            {notaDue && <ReminderDot className="absolute top-0 right-0" />}
          </span>
          <span className={notaActive ? "font-semibold" : ""}>Catat</span>
        </button>

        {RIGHT.map((t) => (
          <TabLink key={t.href} tab={t} active={active === t.href} due={dueOf(t.href)} />
        ))}
      </div>
    </nav>

    {/* Over everything, right above the button: the choices stay near the thumb,
        and the + turns into the way out. */}
    {choosing && (
      <div role="dialog" aria-modal="true" aria-labelledby="catat-title" className="fixed inset-0 z-50 md:hidden">
        <button type="button" tabIndex={-1} aria-label="Tutup" onClick={close} className="absolute inset-0 bg-ink/60" />
        <div className="absolute inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] mx-auto max-w-md rounded-3xl bg-cream p-4 shadow-2xl">
          <h2 id="catat-title" className="mb-3 px-1 text-xl font-semibold text-ink">
            Mau catat apa?
          </h2>
          <RecordChoices focus onOpened={() => setChoosing(false)} />
        </div>
        <button
          type="button"
          aria-label="Tutup"
          onClick={close}
          className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 flex h-15 w-15 -translate-x-1/2 items-center justify-center rounded-full bg-cream text-3xl text-ink shadow-lg active:scale-95"
        >
          <FiX />
        </button>
      </div>
    )}
    </>
  );
}
