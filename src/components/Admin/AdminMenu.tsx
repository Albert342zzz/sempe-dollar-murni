"use client";

// "Semua Menu" (from the phone home): every admin menu as big tiles, grouped
// like the desktop sidebar, plus the assistant.

import Link from "next/link";
import { FiMessageSquare } from "react-icons/fi";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { NAV, isGroup, type NavItem } from "@/components/Admin/admin-nav";
import LinkSpinner from "@/components/LinkSpinner";
import AdminPage from "@/components/Admin/ui/AdminPage";
import { hasReminder } from "@/lib/reminders";

function Tile({ item, due }: { item: NavItem; due: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className="relative flex min-h-24 flex-col items-center justify-center gap-2 admin-card px-2 py-3 text-center text-base leading-tight font-semibold text-ink shadow-sm transition active:scale-[0.98] active:bg-cream-soft"
    >
      <span className="flex h-8 items-center text-3xl text-terracotta">
        <LinkSpinner className="h-7 w-7">
          <Icon />
        </LinkSpinner>
      </span>
      <span>{item.label}</span>
      {due && (
        <>
          <ReminderDot className="absolute top-2.5 right-2.5" ring="ring-white" />
          <span className="sr-only">(perlu diisi)</span>
        </>
      )}
    </Link>
  );
}

export default function AdminMenu({ assistant }: { assistant: boolean }) {
  const { reminders } = useReminders();
  const singles = NAV.filter((n): n is NavItem => !isGroup(n) && n.href !== "/admin");
  const extras: NavItem[] = [...singles, ...(assistant ? [{ icon: FiMessageSquare, label: "Asisten AI", href: "/admin/assistant" }] : [])];

  return (
    <AdminPage title="Semua menu" short="Pilih yang mau dibuka.">
    <div className="mx-auto max-w-lg space-y-6">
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
    </div>
    </AdminPage>
  );
}
