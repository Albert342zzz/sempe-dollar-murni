"use client";

// "< Jum, 25 Des 2026 >" on the phone's brown band: arrows for the day before
// and after, and tapping the date itself opens the phone's date picker.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { FiCalendar, FiChevronLeft, FiChevronRight } from "react-icons/fi";
import LinkSpinner from "@/components/LinkSpinner";
import Spinner from "@/components/Spinner";

const DAY = 86_400_000;
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const label = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const href = (iso: string) => `/admin/attendance?d=${iso}`;
const ARROW = "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl text-cream active:bg-cream/20";

export default function DayNav({ date, today, maxDate }: { date: string; today: string; maxDate: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const next = shift(date, 1);
  return (
    <>
      <nav aria-label="Pilih hari" className="flex items-center justify-between gap-1 rounded-2xl bg-cream/10 ring-1 ring-cream/15">
        <Link href={href(shift(date, -1))} aria-label="Hari sebelumnya" className={ARROW}>
          <LinkSpinner>
            <FiChevronLeft />
          </LinkSpinner>
        </Link>
        <label className="relative flex min-h-12 flex-1 items-center justify-center gap-2 text-lg font-semibold text-cream">
          {pending ? <Spinner className="h-5 w-5" /> : <FiCalendar aria-hidden />}
          {label(date)}
          <input
            type="date"
            aria-label="Pilih tanggal"
            value={date}
            max={maxDate ?? undefined}
            onChange={(e) => {
              const picked = e.target.value;
              if (picked) start(() => router.push(href(picked)));
            }}
            onClick={(e) => e.currentTarget.showPicker?.()}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        {!maxDate || next <= maxDate ? (
          <Link href={href(next)} aria-label="Hari berikutnya" className={ARROW}>
            <LinkSpinner>
              <FiChevronRight />
            </LinkSpinner>
          </Link>
        ) : (
          <span className={`${ARROW} opacity-30`} aria-hidden>
            <FiChevronRight />
          </span>
        )}
      </nav>
      {date !== today && (
        <Link href={href(today)} className="mt-2 flex min-h-11 items-center justify-center gap-2 text-base font-semibold text-cream underline underline-offset-4">
          Kembali ke hari ini <LinkSpinner />
        </Link>
      )}
    </>
  );
}
