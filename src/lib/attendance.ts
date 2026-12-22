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

export const isIsoDate = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export function shiftDay(iso: string, delta: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

export const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
