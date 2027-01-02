import { prisma } from "@/lib/prisma";
import { type SqlNumber } from "@/lib/database-provider";
import { todayWib } from "@/lib/materials";
import { maxEntryDate } from "@/lib/sales-month";
import { isIsoDate, type AttendanceStatus, type Tally } from "@/lib/attendance";
import AttendanceBoard from "@/components/Admin/AttendanceBoard";
import AdminPage from "@/components/Admin/ui/AdminPage";
import DayNav from "@/components/Admin/ui/DayNav";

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
  const [employees, dayMarks, counted, leaves, otherWages] = await Promise.all([
    prisma.employee.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, active: true, openingDays: true, openingDate: true, wages: { select: { startDate: true, amount: true }, orderBy: { startDate: "asc" } } },
    }),
    prisma.attendance.findMany({ where: { date: day }, select: { employeeId: true, status: true, note: true, wagePaid: true, wageExpenseId: true }, orderBy: { id: "asc" } }),
    prisma.$queryRaw<{ employeeId: number; status: AttendanceStatus; n: SqlNumber }[]>`
      SELECT a."employeeId", a."status", COUNT(*) AS n
      FROM "Attendance" a JOIN "Employee" e ON e."id" = a."employeeId"
      WHERE a."date" < ${day} AND (e."openingDate" IS NULL OR a."date" > e."openingDate")
      GROUP BY a."employeeId", a."status"`,
    prisma.$queryRaw<{ employeeId: number; date: Date; note: string }[]>`
      SELECT a."employeeId", a."date", a."note"
      FROM "Attendance" a JOIN "Employee" e ON e."id" = a."employeeId"
      WHERE a."status" = 'IJIN' AND a."date" < ${day} AND (e."openingDate" IS NULL OR a."date" > e."openingDate")
      ORDER BY a."date", a."id"`,
    // Wages typed in the cash book by hand, so they aren't paid twice.
    prisma.expense.aggregate({ where: { date: day, category: { key: "UPAH" }, wages: { none: {} } }, _sum: { amount: true } }),
  ]);

  const before: Record<number, Tally> = {};
  for (const c of counted) {
    const t = (before[c.employeeId] ??= { masuk: 0, ijin: 0 });
    if (c.status === "MASUK") t.masuk = Number(c.n);
    else t.ijin = Number(c.n);
  }

  return (
    <AdminPage
      title="Absensi Karyawan"
      description={<>Isi tiap hari: Masuk atau Ijin. Upah yang dibayar di sini langsung masuk Buku Kas.</>}
      short={date === today ? "Tandai siapa yang masuk hari ini." : "Tandai siapa yang masuk di tanggal ini."}
      nav={<div className="md:hidden"><DayNav date={date} today={today} maxDate={max} /></div>}
    >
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
          wages: e.wages.map((w) => ({ from: iso(w.startDate), amount: w.amount })),
        }))}
        dayMarks={dayMarks.map(({ wagePaid, wageExpenseId, ...m }) => ({ ...m, paid: wageExpenseId ? { expenseId: wageExpenseId, amount: wagePaid ?? 0 } : null }))}
        otherWages={otherWages._sum.amount ?? 0}
        before={before}
        leaves={leaves.map((l) => ({ employeeId: l.employeeId, date: iso(l.date), note: l.note }))}
      />
    </AdminPage>
  );
}
