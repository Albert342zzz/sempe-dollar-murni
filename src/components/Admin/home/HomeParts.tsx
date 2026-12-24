"use client";

// Interactive pieces of the phone home (MobileHome): the balance card with its
// eye button, the "needs doing" banner and the round shortcuts.

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { IconType } from "react-icons";
import {
  FiAlertCircle,
  FiBook,
  FiBookOpen,
  FiCalendar,
  FiChevronRight,
  FiCreditCard,
  FiEye,
  FiEyeOff,
  FiGrid,
  FiPieChart,
} from "react-icons/fi";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import LinkSpinner from "@/components/LinkSpinner";
import { rupiahText } from "@/lib/nota";
import { hasReminder } from "@/lib/reminders";

// ---- Balance card --------------------------------------------------------

// Hidden (●●●) until the eye is tapped, like a bank app; the choice is kept on
// this phone.
const SHOW_KEY = "sempe-home-show-balance";
const SHOW_EVENT = "sempe-home-show-balance";
function subscribeShow(onChange: () => void) {
  window.addEventListener(SHOW_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SHOW_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
const readShow = () => localStorage.getItem(SHOW_KEY) === "1";
function setShow(show: boolean) {
  localStorage.setItem(SHOW_KEY, show ? "1" : "0");
  window.dispatchEvent(new Event(SHOW_EVENT));
}

export function BalanceCard({
  cash,
  accountCount,
  salesToday,
  notaToday,
}: {
  cash: number;
  accountCount: number;
  salesToday: number;
  notaToday: number;
}) {
  const show = useSyncExternalStore(subscribeShow, readShow, () => false);
  const noAccounts = accountCount === 0;
  return (
    <section className="overflow-hidden rounded-3xl bg-cream-soft shadow-xl">
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base text-ink/70">Total Kas &amp; Bank</p>
          <Link href="/admin/accounts" className="flex min-h-11 items-center gap-1 text-base font-semibold text-terracotta">
            {noAccounts ? "Atur akun" : `Lihat ${accountCount} akun`} <FiChevronRight />
          </Link>
        </div>
        {noAccounts ? (
          <p className="mt-1 text-lg text-ink/70">Belum ada akun kas. Isi saldo awal di Kas &amp; Bank dulu.</p>
        ) : (
        <div className="mt-1 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-[clamp(1.5rem,8vw,2rem)] leading-tight font-bold text-ink tabular-nums [overflow-wrap:anywhere]">
            {show ? rupiahText(cash) : "Rp ●●●●●●"}
          </p>
          <button
            type="button"
            onClick={() => setShow(!show)}
            aria-label={show ? "Sembunyikan saldo" : "Tampilkan saldo"}
            aria-pressed={show}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl text-ink/70 transition active:bg-ink/10"
          >
            {show ? <FiEyeOff /> : <FiEye />}
          </button>
        </div>
        )}
      </div>
      <div className="border-t border-brown/10 bg-cream/60 px-5 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-base text-ink/70">Penjualan hari ini</p>
          <p className="text-lg font-semibold text-ink tabular-nums">{rupiahText(salesToday)}</p>
        </div>
        <p className="text-right text-sm text-ink/60">{notaToday} nota</p>
      </div>
      <Link href="/admin/cashbook" className="flex min-h-14 items-center gap-3 border-t border-brown/10 px-5 text-base font-semibold text-terracotta">
        <LinkSpinner className="h-5 w-5">
          <FiBook className="text-xl" />
        </LinkSpinner>
        <span className="flex-1">Buku Kas</span>
        <FiChevronRight className="text-xl" />
      </Link>
    </section>
  );
}

// ---- What needs doing ----------------------------------------------------

// The first reminder as a notice under the card (the full list is behind the
// bell, top right).
export function ReminderBanner() {
  const { reminders } = useReminders();
  const first = reminders[0];
  if (!first) return null;
  const more = reminders.length - 1;
  return (
    <Link href={first.href} className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm">
      <FiAlertCircle className="mt-0.5 shrink-0 text-2xl text-amber-600" />
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold">{first.title}</p>
        <p className="text-sm text-amber-900/80">
          {first.detail ? `${first.detail} ` : ""}
          {more > 0 ? `Ada ${more} hal lain, lihat di lonceng.` : ""}
        </p>
      </div>
      <FiChevronRight className="mt-1 shrink-0 text-xl" />
    </Link>
  );
}

// ---- Round shortcuts -----------------------------------------------------

type Shortcut = { icon: IconType; label: string; href: string };

export const HOME_SHORTCUTS: Shortcut[] = [
  { icon: FiPieChart, label: "Dashboard", href: "/admin/dashboard" },
  { icon: FiBook, label: "Buku Kas", href: "/admin/cashbook" },
  { icon: FiCalendar, label: "Absensi", href: "/admin/attendance" },
  { icon: FiCreditCard, label: "Piutang", href: "/admin/sales/piutang" },
  { icon: FiBookOpen, label: "HPP", href: "/admin/recipes" },
];
const ALL_MENUS: Shortcut = { icon: FiGrid, label: "Semua Menu", href: "/admin/menu" };

function Round({ item, due }: { item: Shortcut; due: boolean }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} className="flex flex-col items-center gap-2 rounded-2xl py-2 text-center active:bg-cream">
      <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-terracotta/10 text-3xl text-terracotta ring-1 ring-terracotta/15">
        <LinkSpinner className="h-8 w-8">
          <Icon />
        </LinkSpinner>
        {due && <ReminderDot className="absolute top-0 right-0" />}
      </span>
      <span className="text-base leading-tight font-medium text-ink">{item.label}</span>
      {due && <span className="sr-only">(perlu diisi)</span>}
    </Link>
  );
}

export function HomeShortcuts() {
  const { reminders } = useReminders();
  const shown = HOME_SHORTCUTS.map((s) => s.href);
  // "Semua Menu" gets the dot for reminders of menus that have no round button
  // here (the nota's dot is on the bottom bar's round button).
  const othersDue = reminders.some((r) => !shown.includes(r.href) && r.href !== "/admin/sales");
  return (
    <div className="grid grid-cols-3 gap-x-2 gap-y-3">
      {HOME_SHORTCUTS.map((s) => (
        <Round key={s.href} item={s} due={hasReminder(reminders, s.href)} />
      ))}
      <Round item={ALL_MENUS} due={othersDue} />
    </div>
  );
}
