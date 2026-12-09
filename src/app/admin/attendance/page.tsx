import { prisma } from "@/lib/prisma";
import { currentYearMonth, daysInMonth, maxEntryDate } from "@/lib/sales-month";
import { WAGE_PREFIX } from "@/lib/attendance";
import AttendanceBoard, { type EmployeeRow } from "@/components/Admin/AttendanceBoard";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";

export const dynamic = "force-dynamic";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const ym = parseMonthParam((await searchParams).m, currentYearMonth());
  const from = new Date(Date.UTC(ym.year, ym.month - 1, 1));
  const to = new Date(Date.UTC(ym.year, ym.month, 1));

  const [employees, marks, wages] = await Promise.all([
    prisma.employee.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.attendance.findMany({ where: { date: { gte: from, lt: to } }, select: { employeeId: true, date: true, status: true } }),
    prisma.expense.findMany({
      where: { ref: { startsWith: `${WAGE_PREFIX}${ymParam(ym)}-` } },
      select: { ref: true, amount: true },
    }),
  ]);

  const marked = new Set(marks.map((m) => m.employeeId));
  // Inactive employees still show in months where they worked.
  const rows: EmployeeRow[] = employees
    .filter((e) => e.active || marked.has(e.id))
    .map((e) => ({ id: e.id, name: e.name, dailyWage: e.dailyWage, active: e.active, note: e.note }));
  const inactive = employees.filter((e) => !e.active && !marked.has(e.id)).map((e) => ({ id: e.id, name: e.name, dailyWage: e.dailyWage, active: e.active, note: e.note }));

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Absensi</h1>
          <p className="text-sm text-ink/60">Klik kotak untuk mengganti status. Upah harian bisa langsung dicatat ke Buku Kas.</p>
        </div>
        <MonthNav basePath="/admin/attendance" ym={ym} />
      </div>
      <AttendanceBoard
        key={ymParam(ym)}
        ym={ym}
        days={daysInMonth(ym)}
        maxDate={maxEntryDate()}
        employees={rows}
        inactive={inactive}
        marks={marks.map((m) => ({ employeeId: m.employeeId, date: iso(m.date), status: m.status }))}
        recorded={Object.fromEntries(wages.map((w) => [w.ref!.slice(WAGE_PREFIX.length), w.amount]))}
      />
    </div>
  );
}
