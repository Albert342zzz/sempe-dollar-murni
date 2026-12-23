"use client";

// The admin's round account button (top right) with a red dot when something
// still needs doing. Opens a list of those reminders, each with a link to its
// menu and, for daily work, "Hari ini memang tidak ada".
// On phones the same list opens from a bell (variant "bell"); the account and
// sign out are on the Akun tab there.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FiBell, FiCheckCircle, FiChevronRight, FiLogOut } from "react-icons/fi";
import Button, { buttonClass } from "@/components/Button";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";

export type AccountInfo = { name: string; email: string };

function initialsOf(name: string) {
  const parts = name.trim().split(/[\s._@-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "A") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export default function AccountMenu({
  account,
  tone = "light",
  variant = "account",
}: {
  account: AccountInfo;
  tone?: "light" | "dark";
  variant?: "account" | "bell";
}) {
  const bell = variant === "bell";
  const { reminders, skip } = useReminders();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const count = reminders.length;

  // Close on a tap outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      {bell ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={count ? `Pengingat, ${count} perlu dikerjakan` : "Pengingat"}
          className="relative flex h-11 w-11 items-center justify-center rounded-xl text-2xl text-cream transition-colors hover:bg-cream/10 active:bg-cream/20"
        >
          <FiBell />
          {count > 0 && <ReminderDot className="absolute top-1.5 right-1.5" ring="ring-ink" />}
        </button>
      ) : (
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={count ? `Akun, ${count} pengingat` : "Akun"}
        className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-terracotta text-sm font-semibold text-white shadow-sm ring-2 transition hover:brightness-110 ${
          tone === "dark" ? "ring-cream/20" : "ring-white"
        }`}
      >
        {initialsOf(account.name || account.email)}
        {count > 0 && <ReminderDot className="absolute -top-0.5 -left-0.5" ring={tone === "dark" ? "ring-ink" : "ring-cream-soft"} />}
      </button>
      )}

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[calc(100dvh-10rem)] overflow-y-auto sm:max-h-[calc(100dvh-5rem)] rounded-2xl border border-brown/15 bg-cream p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96">
          {!bell && (
            <div className="mb-3 border-b border-brown/10 pb-3">
              <p className="truncate font-semibold text-ink">{account.name || "Admin"}</p>
              {account.email && <p className="truncate text-sm text-ink/60">{account.email}</p>}
            </div>
          )}

          <p className={`font-semibold text-ink ${bell ? "text-base" : "text-sm"}`}>{count ? `Perlu dikerjakan (${count})` : "Pengingat"}</p>
          {count === 0 ? (
            <p className="mt-2 flex items-center gap-2 rounded-xl bg-olive/10 p-3 text-base text-olive">
              <FiCheckCircle className="shrink-0" /> Semua sudah beres.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {reminders.map((r) => (
                <li key={`${r.key}-${r.date ?? ""}`} className="rounded-xl border border-brown/10 bg-cream-soft p-3">
                  <div className="flex items-start gap-2">
                    <ReminderDot className="mt-1.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-medium text-ink">{r.title}</p>
                      {r.detail && <p className="text-sm text-ink/60">{r.detail}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <Link href={r.href} onClick={() => setOpen(false)} className={buttonClass({ size: "sm", className: "flex-1" })}>
                      Buka <FiChevronRight />
                    </Link>
                    {r.skippable && (
                      <Button size="sm" variant="secondary" onClick={() => void skip(r)} className="flex-1">
                        Memang tidak ada
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!bell && (
            <a
              href="/api/admin/logout"
              className={buttonClass({ variant: "secondary", size: "sm", full: true, className: "mt-4" })}
            >
              <FiLogOut /> Keluar
            </a>
          )}
        </div>
      )}
    </div>
  );
}
