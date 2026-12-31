// Month helpers for daily sales entry. Pure (shared by server and client).

import { todayWib } from "@/lib/materials";

export type YearMonth = { year: number; month: number };

export function isValidYearMonth(year: number, month: number): boolean {
  return Number.isInteger(year) && year >= 2000 && year <= 2100 && Number.isInteger(month) && month >= 1 && month <= 12;
}

// Current month in WIB.
export function currentYearMonth(now = new Date()): YearMonth {
  const iso = todayWib(now);
  return { year: +iso.slice(0, 4), month: +iso.slice(5, 7) };
}

export function daysInMonth({ year, month }: YearMonth): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// First and last day of the month as YYYY-MM-DD (for a DatePicker's min/max).
export function monthRange(ym: YearMonth): { first: string; last: string } {
  const p = `${ym.year}-${String(ym.month).padStart(2, "0")}`;
  return { first: `${p}-01`, last: `${p}-${String(daysInMonth(ym)).padStart(2, "0")}` };
}

// The years a DatePicker offers: five back, one ahead, and always the date's own.
export function yearsAround(iso: string, today = todayWib()): { minYear: number; maxYear: number } {
  const own = +iso.slice(0, 4), now = +today.slice(0, 4);
  return { minYear: Math.min(own, now - 5), maxYear: Math.max(own, now + 1) };
}

// A day as a number, 2027-01-31 → 20270131: the databases can compare that with
// year * 10000 + month * 100 + 1 without a date function of their own.
export const dayNumber = (iso: string) => Number(iso.replaceAll("-", ""));

// A receipt without a date counts on the 1st of its month.
export const dayOrMonthStart = (r: { date?: Date | null } & YearMonth) => (r.date ? r.date.toISOString().slice(0, 10) : monthRange(r).first);

export function isDateInMonth(iso: string, ym: YearMonth): boolean {
  const { first, last } = monthRange(ym);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso >= first && iso <= last;
}

// Default date for a new entry: today if it falls in the month, else the 1st.
export function defaultEntryDate(ym: YearMonth, now = new Date()): string {
  const today = todayWib(now);
  return isDateInMonth(today, ym) ? today : monthRange(ym).first;
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

// Whether months and days after today can be used: only on the demo, so real
// entries can never be dated in the future. Set by next.config.ts.
export const ALLOW_FUTURE_ENTRY = process.env.NEXT_PUBLIC_ALLOW_FUTURE_ENTRY === "true";

export function isFutureMonth(ym: YearMonth, now = new Date()): boolean {
  const c = currentYearMonth(now);
  return ym.year * 12 + ym.month > c.year * 12 + c.month;
}

// Latest date a sale may have (YYYY-MM-DD), or null when not limited.
export function maxEntryDate(now = new Date()): string | null {
  return ALLOW_FUTURE_ENTRY ? null : todayWib(now);
}

export function monthOf(iso: string): YearMonth {
  return { year: +iso.slice(0, 4), month: +iso.slice(5, 7) };
}
