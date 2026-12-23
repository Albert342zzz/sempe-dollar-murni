"use client";

// The phone's "Menu" page: every admin menu as big tiles, grouped like the
// desktop sidebar, plus the assistant, back to the site, sign out, and how to
// put the admin on the home screen.

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { FiArrowLeft, FiLogOut, FiMessageSquare, FiSmartphone } from "react-icons/fi";
import { buttonClass } from "@/components/Button";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { NAV, isGroup, type NavItem } from "@/components/Admin/admin-nav";
import { hasReminder } from "@/lib/reminders";

function Tile({ item, due }: { item: NavItem; due: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className="relative flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-brown/15 bg-cream px-2 py-3 text-center text-base leading-tight font-semibold text-ink shadow-sm transition active:scale-[0.98] active:bg-cream-soft"
    >
      <Icon className="text-3xl text-terracotta" />
      <span>{item.label}</span>
      {due && (
        <>
          <ReminderDot className="absolute top-2.5 right-2.5" ring="ring-cream" />
          <span className="sr-only">(perlu diisi)</span>
        </>
      )}
    </Link>
  );
}

// Installed to the home screen already? (Checked in the browser only; the
// server render assumes yes, so the hint never flashes for installed users.)
const standaloneQuery = "(display-mode: standalone)";
function subscribeStandalone(onChange: () => void) {
  const mq = window.matchMedia(standaloneQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const isStandalone = () =>
  window.matchMedia(standaloneQuery).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const noSubscribe = () => () => {};
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function InstallHint() {
  const installed = useSyncExternalStore(subscribeStandalone, isStandalone, () => true);
  const ios = useSyncExternalStore(noSubscribe, isIos, () => false);
  if (installed) return null;
  return (
    <section className="flex gap-3 rounded-2xl border border-olive/25 bg-olive/10 p-4">
      <FiSmartphone className="mt-0.5 shrink-0 text-2xl text-olive" />
      <div className="space-y-1 text-base text-ink">
        <p className="font-semibold">Pasang di layar HP</p>
        <p className="text-ink/80">
          {ios
            ? "Di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih “Tambahkan ke Layar Utama”."
            : "Ketuk menu browser (titik tiga ⋮ di pojok), lalu pilih “Instal aplikasi” atau “Tambahkan ke layar utama”."}{" "}
          Setelah itu admin bisa dibuka langsung dari ikon “Sempe Admin”.
        </p>
      </div>
    </section>
  );
}

export default function AdminMenu({ assistant }: { assistant: boolean }) {
  const { reminders } = useReminders();
  const singles = NAV.filter((n): n is NavItem => !isGroup(n) && n.href !== "/admin");
  const extras: NavItem[] = [...singles, ...(assistant ? [{ icon: FiMessageSquare, label: "Asisten AI", href: "/admin/assistant" }] : [])];

  return (
    <div className="mx-auto max-w-lg space-y-6 p-4">
      <h1 className="text-2xl font-semibold text-ink">Semua menu</h1>

      {NAV.filter(isGroup).map((group) => (
        <section key={group.label} aria-labelledby={`menu-${group.label}`}>
          <h2 id={`menu-${group.label}`} className="mb-2 text-lg font-semibold text-ink/70">
            {group.label}
          </h2>
          <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3">
            {group.items.map((item) => (
              <Tile key={item.href} item={item} due={hasReminder(reminders, item.href)} />
            ))}
          </div>
        </section>
      ))}

      <section aria-labelledby="menu-lainnya">
        <h2 id="menu-lainnya" className="mb-2 text-lg font-semibold text-ink/70">
          Lainnya
        </h2>
        <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3">
          {extras.map((item) => (
            <Tile key={item.href} item={item} due={hasReminder(reminders, item.href)} />
          ))}
        </div>
      </section>

      <InstallHint />

      <div className="space-y-3">
        <Link href="/" className={buttonClass({ variant: "secondary", size: "lg", full: true })}>
          <FiArrowLeft /> Kembali ke situs
        </Link>
        <a href="/api/admin/logout" className={buttonClass({ variant: "dangerOutline", size: "lg", full: true })}>
          <FiLogOut /> Keluar
        </a>
      </div>
    </div>
  );
}
