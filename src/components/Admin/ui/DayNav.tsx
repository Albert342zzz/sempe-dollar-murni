"use client";

// "< Jumat, 25 Des 2026 >", a light card on the phone's brown band: arrows for
// the day before and after, and tapping the date itself opens the day, month and year wheels.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { FiCalendar, FiChevronLeft, FiChevronRight, FiRotateCcw } from "react-icons/fi";
import DatePicker from "@/components/DatePicker";
import LinkSpinner from "@/components/LinkSpinner";
import Spinner from "@/components/Spinner";
import { yearsAround } from "@/lib/sales-month";

const DAY = 86_400_000;
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const label = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const href = (iso: string) => `/admin/attendance?d=${iso}`;
const ARROW = "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl text-terracotta active:bg-brown/10";

export default function DayNav({ date, today, maxDate }: { date: string; today: string; maxDate: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const next = shift(date, 1);
  return (
    <>
      <nav aria-label="Pilih hari" className="flex items-center justify-between gap-1 rounded-2xl bg-cream-soft p-1 shadow-lg shadow-ink/20">
        <Link href={href(shift(date, -1))} aria-label="Hari sebelumnya" className={ARROW}>
          <LinkSpinner>
            <FiChevronLeft />
          </LinkSpinner>
        </Link>
        <DatePicker
          label="Pilih tanggal"
          value={date}
          max={maxDate ?? undefined}
          {...yearsAround(date, today)}
          onChange={(iso) => start(() => router.push(href(iso)))}
          className="flex-1"
          buttonClassName="flex min-h-14 w-full flex-col items-center justify-center rounded-2xl text-ink active:bg-brown/10"
        >
          <span className="flex items-center gap-1.5 text-base leading-tight font-semibold text-terracotta">
            {pending ? <Spinner className="h-4 w-4" /> : <FiCalendar aria-hidden />}
            {date === today ? "Hari ini" : date === shift(today, -1) ? "Kemarin" : "Tanggal"}
          </span>
          <span className="text-lg leading-snug font-bold">{label(date)}</span>
        </DatePicker>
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
        <Link href={href(today)} className="mx-auto mt-3 flex min-h-11 w-fit items-center gap-2 rounded-full bg-cream/15 px-5 text-base font-semibold text-cream ring-1 ring-cream/25 transition active:bg-cream/25">
          <LinkSpinner className="h-4 w-4">
            <FiRotateCcw aria-hidden />
          </LinkSpinner>
          Kembali ke hari ini
        </Link>
      )}
    </>
  );
}
