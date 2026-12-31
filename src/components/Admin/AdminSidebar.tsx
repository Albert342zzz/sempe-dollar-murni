"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiArrowLeft, FiLogOut, FiChevronDown } from "react-icons/fi";
import Logo from "@/components/Logo";
import { eloquia } from "@/lib/fonts";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { hasReminder } from "@/lib/reminders";
import { NAV as nav, isGroup, isNavActive as isActive, type NavGroup, type NavItem } from "@/components/Admin/admin-nav";

const itemClass =
  "group flex w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-2.5 text-sm transition-all duration-200";
const idleClass =
  "text-cream/60 hover:translate-x-1 hover:bg-cream/15 hover:text-cream active:scale-95 active:bg-cream/20 active:text-cream";

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = item.icon;
  const active = isActive(pathname, item.href);
  const { reminders } = useReminders();
  const due = hasReminder(reminders, item.href);
  return (
    <Link
      href={item.href}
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

// Desktop and tablet only; phones use the bottom bar and the Menu page.
export default function AdminSidebar({ version }: { version: string }) {
  const pathname = usePathname();
  const { reminders } = useReminders();
  const activeGroup =
    nav.find(
      (n): n is NavGroup => isGroup(n) && n.items.some((i) => isActive(pathname, i.href))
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
        "hidden w-64 shrink-0 flex-col bg-ink",
        "md:sticky md:top-0 md:flex md:h-screen",
      ].join(" ")}
    >
      {/* Brand header */}
      <div className="relative flex items-center gap-3 px-5 py-5">
        <span aria-hidden className="shrink-0">
          <Logo className="size-12 rounded-full bg-cream" priority />
        </span>
        <div>
          <p className={`${eloquia.className} text-[15px] leading-tight text-cream`}>
            Sempe Dollar
          </p>
          <p className="text-[11px] leading-none text-cream/40">Panel Admin</p>
        </div>

      </div>

      <div className="mx-4 h-px bg-cream/10" />

      {/* Navigation */}
      <nav className="scrollbar-dark flex-1 space-y-0.5 overflow-y-auto py-4 pr-1 pl-3">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-cream/25">
          Menu
        </p>

        {nav.map((entry) => {
          if (!isGroup(entry)) {
            return (
              <NavLink
                key={entry.href}
                item={entry}
                pathname={pathname}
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
          className="group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-cream/50 transition-all duration-200 hover:translate-x-1 hover:bg-cream/15 hover:text-cream active:scale-95 active:bg-cream/20 active:text-cream"
        >
          <FiArrowLeft className="shrink-0 text-base transition-transform duration-200 group-hover:scale-110 group-active:scale-90" />
          Kembali ke Situs
        </Link>
        <a
          href="/api/admin/logout"
          className="group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm text-cream/50 transition-all duration-200 hover:translate-x-1 hover:bg-red-500/10 hover:text-red-400 active:scale-95 active:bg-red-500/15 active:text-red-400"
        >
          <FiLogOut className="shrink-0 text-base transition-transform duration-200 group-hover:scale-110 group-active:scale-90" />
          Keluar
        </a>
        <p className="px-4 pt-1 text-xs text-cream/50">Versi {version}</p>
      </div>
    </aside>
  );
}
