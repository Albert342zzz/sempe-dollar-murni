// Employee attendance and daily wages (client-safe, no prisma).

export type AttendanceStatus = "HADIR" | "SETENGAH" | "IJIN" | "SAKIT" | "ALPHA" | "LIBUR";

export const STATUS: Record<AttendanceStatus, { label: string; short: string; factor: number; className: string }> = {
  HADIR: { label: "Hadir", short: "H", factor: 1, className: "bg-olive text-white" },
  SETENGAH: { label: "Setengah hari", short: "½", factor: 0.5, className: "bg-olive/40 text-ink" },
  IJIN: { label: "Ijin", short: "I", factor: 0, className: "bg-gold/40 text-brown" },
  SAKIT: { label: "Sakit", short: "S", factor: 0, className: "bg-sky-200 text-sky-900" },
  ALPHA: { label: "Alpha", short: "A", factor: 0, className: "bg-rose-200 text-rose-900" },
  LIBUR: { label: "Libur", short: "L", factor: 0, className: "bg-ink/10 text-ink/60" },
};

export const STATUS_ORDER: AttendanceStatus[] = ["HADIR", "SETENGAH", "IJIN", "SAKIT", "ALPHA", "LIBUR"];

// Click cycle: empty → Hadir → Setengah → … → Libur → empty.
export function nextStatus(s: AttendanceStatus | null): AttendanceStatus | null {
  if (s === null) return STATUS_ORDER[0];
  const i = STATUS_ORDER.indexOf(s);
  return i === STATUS_ORDER.length - 1 ? null : STATUS_ORDER[i + 1];
}

export const WAGE_PREFIX = "UPAH:";
export const wageRef = (date: string) => `${WAGE_PREFIX}${date}`;

export type DayMark = { employeeId: number; status: AttendanceStatus };

// Wage owed for one day: Hadir = full day, Setengah = half (rounded to rupiah).
export function dayWage(marks: DayMark[], wageOf: (employeeId: number) => number) {
  let total = 0;
  let workers = 0;
  let full = 0;
  let half = 0;
  for (const m of marks) {
    const f = STATUS[m.status].factor;
    if (!f) continue;
    total += Math.round(wageOf(m.employeeId) * f);
    workers += f;
    if (f === 1) full++;
    else half++;
  }
  return { total, workers, full, half };
}

export function wageNote(full: number, half: number) {
  return [full && `${full} hadir`, half && `${half} setengah hari`].filter(Boolean).join(", ");
}
