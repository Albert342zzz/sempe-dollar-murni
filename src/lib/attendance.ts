// Employee attendance (client-safe, no prisma).
//
// Each day an employee is marked Masuk, or Ijin with a reason. The running
// number of days worked (the old hand-counted 20, 21, 22, … column, used for
// THR) is an opening count plus every Masuk after the opening date. The
// opening count carries days over from the old book, or restarts at 0 after
// THR is paid.

export type AttendanceStatus = "MASUK" | "IJIN";
export const STATUSES: AttendanceStatus[] = ["MASUK", "IJIN"];
export const NOTE_MAX = 100;
export const OPENING_MAX = 20_000;

export type Mark = { employeeId: number; date: string; status: AttendanceStatus; note: string };
export type Tally = { masuk: number; ijin: number };
// `days` worked up to and including `date`; date null means no opening count.
export type Opening = { days: number; date: string | null };

// The count shown for `day`: `before` holds the marks after the opening date
// and before `day`; `mark` is the day's own mark. Days on or before the
// opening date are already inside the opening count.
export function runningCount(opening: Opening, before: Tally, day: string, mark: AttendanceStatus | null): Tally {
  if (opening.date && day < opening.date) return { masuk: 0, ijin: 0 };
  const own = !opening.date || day > opening.date;
  return {
    masuk: opening.days + before.masuk + (own && mark === "MASUK" ? 1 : 0),
    ijin: before.ijin + (own && mark === "IJIN" ? 1 : 0),
  };
}

// ---- wages ("upah") ----------------------------------------------------------
// Paid per day worked. A raise gets its own start date, so the days before it
// keep their old wage; days before the first wage count at the first one.

export type Wage = { from: string; amount: number };
export const WAGE_MAX = 10_000_000; // per day
export const WAGE_PAID = "Upah hari ini sudah dibayar. Batalkan dulu pembayarannya kalau ternyata tidak masuk.";

export function wageOn(wages: Wage[], date: string): number | null {
  const sorted = [...wages].sort((a, b) => a.from.localeCompare(b.from));
  return (sorted.filter((w) => w.from <= date).at(-1) ?? sorted[0])?.amount ?? null;
}

export const wageNow = (wages: Wage[]): Wage | null => [...wages].sort((a, b) => a.from.localeCompare(b.from)).at(-1) ?? null;

// A day marked Masuk. `paid`: what was paid for it, null when it still has to be.
export type WorkDay = { employeeId: number; date: string; paid: number | null };

export type WageSum = {
  days: number;
  total: number; // paid days at what was paid, the others at their wage
  paid: number;
  unpaidDays: number; // with a known wage
  unpaid: number;
  noWage: number; // unpaid days of someone without a wage
};

export function wageSum(days: WorkDay[], wages: Wage[]): WageSum {
  const sum: WageSum = { days: days.length, total: 0, paid: 0, unpaidDays: 0, unpaid: 0, noWage: 0 };
  for (const d of days) {
    const wage = d.paid ?? wageOn(wages, d.date);
    if (wage === null) sum.noWage++;
    else {
      sum.total += wage;
      if (d.paid !== null) sum.paid += wage;
      else {
        sum.unpaid += wage;
        sum.unpaidDays++;
      }
    }
  }
  return sum;
}

// What the cash book entry says, e.g. "Ani, Budi" or "Ani 6 hari, Budi 5 hari".
export function wageNote(people: { name: string; days: number }[]): string {
  const single = people.every((p) => p.days === 1);
  const text = people.map((p) => (single ? p.name : `${p.name} ${p.days} hari`)).join(", ");
  return text.length > 200 ? `${text.slice(0, 199)}…` : text;
}

export const isIsoDate = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export function shiftDay(iso: string, delta: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

export const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
