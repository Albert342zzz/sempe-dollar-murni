"use client";

// The parts of a phone screen where something is typed in (new nota, new
// expense): the title with its way out on the brown band, the date as one big
// row, and the bar at the bottom that keeps the main button near the thumb.
// The card that follows the header sits half over the band (ENTRY_CARD).

import { FiCalendar, FiChevronDown, FiChevronLeft, FiX } from "react-icons/fi";
import DatePicker from "@/components/DatePicker";
import { yearsAround } from "@/lib/sales-month";
import SempeRings from "./SempeRings";

export const ENTRY_CARD = "admin-card relative z-10 p-4 max-md:-mt-12";

export const ENTRY_BAR =
  "space-y-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:bg-linear-to-t max-md:from-cream-soft max-md:via-cream-soft max-md:to-cream-soft/0 max-md:px-4 max-md:pt-5 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:mt-4";

export function EntryHeader({ title, back, onLeave }: { title: string; back?: boolean; onLeave: () => void }) {
  return (
    <header className="max-md:relative max-md:-mx-4 max-md:-mt-4 max-md:overflow-hidden max-md:bg-linear-to-b max-md:from-ink max-md:via-[#6b3a22] max-md:to-terracotta max-md:px-4 max-md:pt-3 max-md:pb-16 md:mb-3">
      <SempeRings className="md:hidden" />
      <div className="relative flex items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold text-cream md:text-ink">{title}</h2>
        <button
          type="button"
          onClick={onLeave}
          className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-cream/15 pr-5 pl-4 text-lg font-semibold text-cream ring-1 ring-cream/25 transition active:bg-cream/25 md:bg-cream md:text-ink md:ring-brown/20"
        >
          {back ? <FiChevronLeft aria-hidden /> : <FiX aria-hidden />}
          {back ? "Kembali" : "Batal"}
        </button>
      </div>
    </header>
  );
}

// "Jumat, 1 Jan 2027": fits on one line of a small phone.
const rowDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Tapping the row opens the day, month and year wheels.
export function DateRow({ label, value, min, max, onChange }: { label: string; value: string; min?: string; max?: string; onChange: (iso: string) => void }) {
  return (
    <DatePicker
      label={label}
      value={value}
      min={min}
      max={max}
      {...yearsAround(value)}
      onChange={onChange}
      buttonClassName="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-brown/15 bg-cream-soft px-3 py-2 text-left transition active:bg-cream focus-visible:border-terracotta"
    >
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-terracotta/10 text-xl text-terracotta">
        <FiCalendar />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-tight text-ink/65">Tanggal</span>
        <span className="block text-lg leading-snug font-semibold text-ink">{rowDate(value)}</span>
      </span>
      <FiChevronDown aria-hidden className="shrink-0 text-xl text-ink/50" />
    </DatePicker>
  );
}
