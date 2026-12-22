import { prisma } from "@/lib/prisma";
import { todayWib } from "@/lib/materials";
import { maxEntryDate } from "@/lib/sales-month";
import { isIsoDate, type AttendanceStatus, type Tally } from "@/lib/attendance";
import AttendanceBoard from "@/components/Admin/AttendanceBoard";

export const dynamic = "force-dynamic";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const params = await searchParams;
  const today = todayWib();
  const max = maxEntryDate();
  let date = isIsoDate(params.d) ? params.d : today;
  if (max && date > max) date = max;
  const day = new Date(`${date}T00:00:00Z`);

  // Counted marks are the ones after each employee's opening date; the chosen
  // day itself is added on the client, so it can change without a reload.
  const [employees, dayMarks, counted, leaves] = await Promise.all([
    prisma.employee.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, active: true, openingDays: true, openingDate: true },
    }),
    prisma.attendance.findMany({ where: { date: day }, select: { employeeId: true, status: true, note: true } }),
    prisma.$queryRaw<{ employeeId: number; status: AttendanceStatus; n: number }[]>`
      SELECT a."employeeId", a."status", count(*)::int AS n
      FROM "Attendance" a JOIN "Employee" e ON e."id" = a."employeeId"
      WHERE a."date" < ${day} AND (e."openingDate" IS NULL OR a."date" > e."openingDate")
      GROUP BY a."employeeId", a."status"`,
    prisma.$queryRaw<{ employeeId: number; date: Date; note: string }[]>`
      SELECT a."employeeId", a."date", a."note"
      FROM "Attendance" a JOIN "Employee" e ON e."id" = a."employeeId"
      WHERE a."status" = 'IJIN' AND a."date" < ${day} AND (e."openingDate" IS NULL OR a."date" > e."openingDate")
      ORDER BY a."date"`,
  ]);

  const before: Record<number, Tally> = {};
  for (const c of counted) {
    const t = (before[c.employeeId] ??= { masuk: 0, ijin: 0 });
    if (c.status === "MASUK") t.masuk = c.n;
    else t.ijin = c.n;
  }

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-ink">Absensi Karyawan</h1>
        <p className="text-sm text-ink/60">Isi tiap hari: Masuk atau Ijin. Jumlah hari masuk dipakai untuk menghitung THR.</p>
      </div>
      <AttendanceBoard
        key={date}
        date={date}
        today={today}
        maxDate={max}
        employees={employees.map((e) => ({
          id: e.id,
          name: e.name,
          active: e.active,
          opening: { days: e.openingDays, date: e.openingDate ? iso(e.openingDate) : null },
        }))}
        dayMarks={dayMarks}
        before={before}
        leaves={leaves.map((l) => ({ employeeId: l.employeeId, date: iso(l.date), note: l.note }))}
      />
    </div>
  );
}
