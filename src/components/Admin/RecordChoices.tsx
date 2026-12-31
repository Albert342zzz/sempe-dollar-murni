"use client";

// "Penjualan" (money in) or "Pengeluaran" (money out): the two things recorded
// most, in the "Catat" popup of the bottom bar and on the phone's home. Named
// after the money on purpose: with a sale the goods go out but the money comes
// in, so "nota masuk/keluar" would be easy to mix up.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { IconType } from "react-icons";
import { FiArrowDownLeft, FiArrowUpRight } from "react-icons/fi";
import Spinner from "@/components/Spinner";
import { ReminderDot, useReminders } from "@/components/Admin/reminders/RemindersProvider";
import { hasReminder } from "@/lib/reminders";

// A fresh value per tap, so tapping it on the same page starts a new one too.
export const newNotaHref = () => `/admin/sales?baru=${Date.now()}`;
export const newExpenseHref = () => `/admin/cashbook/new?baru=${Date.now()}`;

const CHOICES: { title: string; hint: string; icon: IconType; badge: string; href: () => string; due: string }[] = [
  { title: "Penjualan", hint: "Uang masuk", icon: FiArrowDownLeft, badge: "bg-olive", href: newNotaHref, due: "/admin/sales" },
  { title: "Pengeluaran", hint: "Uang keluar", icon: FiArrowUpRight, badge: "bg-terracotta", href: newExpenseHref, due: "" },
];

// onOpened runs together with the new page, so a popup stays until it shows.
export default function RecordChoices({ side, focus, onOpened }: { side?: boolean; focus?: boolean; onOpened?: () => void }) {
  const router = useRouter();
  const { reminders } = useReminders();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className={`grid gap-3 ${side ? "grid-cols-2" : ""}`}>
      {CHOICES.map(({ title, hint, icon: Icon, badge, href, due }, i) => (
        <button
          key={title}
          type="button"
          autoFocus={focus && i === 0}
          disabled={pending}
          onClick={() => {
            setPicked(title);
            start(() => {
              router.push(href());
              onOpened?.();
            });
          }}
          className={`relative flex items-center rounded-3xl border border-brown/10 bg-white shadow-sm transition active:scale-[0.98] active:bg-cream-soft ${
            side ? "flex-col gap-2 px-2 py-3 text-center" : "min-h-20 gap-4 p-4 text-left"
          }`}
        >
          <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full text-white ${badge} ${side ? "h-12 w-12 text-2xl" : "h-13 w-13 text-3xl"}`}>
            {pending && picked === title ? <Spinner className="h-6 w-6" /> : <Icon />}
          </span>
          <span className="min-w-0">
            <span className={`block leading-tight font-semibold text-ink ${side ? "text-lg" : "text-xl"}`}>{title}</span>
            <span className="block text-base text-ink/65">{hint}</span>
          </span>
          {due && hasReminder(reminders, due) && (
            <>
              <ReminderDot className="absolute top-3 right-3" />
              <span className="sr-only">(belum ada nota hari ini)</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
