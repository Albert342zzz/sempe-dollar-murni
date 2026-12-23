"use client";

// "Semua Menu" (from the phone home): every admin menu as big tiles, grouped
// like the desktop sidebar, plus the assistant.

import Link from "next/link";
import { FiMessageSquare } from "react-icons/fi";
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

export default function AdminMenu({ assistant }: { assistant: boolean }) {
  const { reminders } = useReminders();
  const singles = NAV.filter((n): n is NavItem => !isGroup(n) && n.href !== "/admin");
  const extras: NavItem[] = [...singles, ...(assistant ? [{ icon: FiMessageSquare, label: "Asisten AI", href: "/admin/assistant" }] : [])];

  return (
    <div className="mx-auto max-w-lg space-y-6 p-4">
      <h1 className="sr-only">Semua menu</h1>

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
  );
}
