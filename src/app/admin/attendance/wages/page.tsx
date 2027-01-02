import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import { todayWib } from "@/lib/materials";
import { currentYearMonth, maxEntryDate, monthRange } from "@/lib/sales-month";
import { shortDate, wageNow, wageOn, wageSum, type WorkDay } from "@/lib/attendance";
import AdminPage from "@/components/Admin/ui/AdminPage";
import MonthNav, { parseMonthParam, ymParam } from "@/components/Admin/MonthNav";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import PayWagesButton from "@/components/Admin/PayWagesButton";
import { PILL_ROW, pillClass } from "@/components/Admin/ui/pills";
import { textLink } from "@/components/Button";

export const dynamic = "force-dynamic";

const iso = (d: Date) => d.toISOString().slice(0, 10);

// "Rekap upah": days worked × daily wage for everyone, in a month or since the
// count of days began, and what still has to be paid.
export default async function WagesPage({ searchParams }: { searchParams: Promise<{ m?: string; semua?: string }> }) {
  const params = await searchParams;
  const all = params.semua === "1";
  const ym = parseMonthParam(params.m, currentYearMonth());
  const today = todayWib();
  const max = maxEntryDate();
  const { first, last } = monthRange(ym);

  const employees = await prisma.employee.findMany({
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      active: true,
      openingDays: true,
      openingDate: true,
      wages: { select: { startDate: true, amount: true } },
      attendance: {
        where: { status: "MASUK", ...(all ? {} : { date: { gte: new Date(`${first}T00:00:00Z`), lte: new Date(`${last}T00:00:00Z`) } }) },
        select: { date: true, wagePaid: true, wageExpenseId: true },
        orderBy: { date: "asc" },
      },
    },
  });

  const rows = employees
    .map((e) => {
      const wages = e.wages.map((w) => ({ from: iso(w.startDate), amount: w.amount }));
      const opening = e.openingDate ? iso(e.openingDate) : null;
      const days: WorkDay[] = e.attendance
        .map((a) => ({ employeeId: e.id, date: iso(a.date), paid: a.wageExpenseId ? a.wagePaid : null }))
        // Days up to the opening date are already inside the opening count.
        .filter((d) => !all || !opening || d.date > opening);
      // Counted in the old book, and paid there.
      const old = all ? e.openingDays : 0;
      const oldWage = opening ? wageOn(wages, opening) : null;
      const sum = wageSum(days, wages);
      return {
        id: e.id,
        name: e.name,
        active: e.active,
        wage: wageNow(wages)?.amount ?? null,
        first: days.find((d) => d.paid === null)?.date ?? null,
        old,
        oldDate: opening,
        ...sum,
        days: sum.days + old,
        total: sum.total + old * (oldWage ?? 0),
        paid: sum.paid + old * (oldWage ?? 0),
      };
    })
    .filter((r) => r.active || r.days > 0);

  const total = rows.reduce((s, r) => s + r.total, 0);
  const paid = rows.reduce((s, r) => s + r.paid, 0);
  const unpaid = rows.reduce((s, r) => s + r.unpaid, 0);
  const owed = rows.filter((r) => r.unpaid > 0);
  const firstOwed = owed.map((r) => r.first).sort()[0];
  const until = all || (max && last > max) ? (max ?? last) : last;
  const payDate = max && today > max ? max : today;

  return (
    <AdminPage
      title="Rekap Upah"
      description="Jumlah hari masuk dikali gaji per hari tiap karyawan."
      short="Hari masuk × gaji per hari."
      nav={all ? undefined : <MonthNav basePath="/admin/attendance/wages" ym={ym} />}
    >
      <div className="space-y-5">
        <div className={PILL_ROW}>
          <Link href={`/admin/attendance/wages?m=${ymParam(ym)}`} aria-current={!all || undefined} className={pillClass(!all)}>
            Per bulan
          </Link>
          <Link href="/admin/attendance/wages?semua=1" aria-current={all || undefined} className={pillClass(all)}>
            Semua hari masuk
          </Link>
        </div>

        <StatGrid className="md:grid-cols-3">
          <StatCard label={all ? "Total upah, semua hari masuk" : "Total upah bulan ini"} value={formatRupiah(total)} sub={`${rows.reduce((s, r) => s + r.days, 0)} hari kerja, ${rows.filter((r) => r.days > 0).length} orang`} />
          <StatCard label="Sudah dibayar" value={formatRupiah(paid)} />
          <StatCard label="Belum dibayar" value={formatRupiah(unpaid)} tone={unpaid > 0 ? "down" : undefined} />
        </StatGrid>

        {owed.length > 0 && firstOwed && (
          <PayWagesButton from={firstOwed} to={until} date={payDate} employeeIds={owed.map((r) => r.id)} total={unpaid} label={`Bayar semua ${formatRupiah(unpaid)}`} big />
        )}

        <section className="admin-card">
          {rows.length === 0 ? (
            <p className="p-5 text-base text-ink/60">
              Belum ada karyawan.{" "}
              <Link href="/admin/attendance" className={textLink}>
                Tambah di Absensi
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-brown/10">
              {rows.map((r) => (
                <li key={r.id} className="px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg leading-tight font-semibold text-ink [overflow-wrap:anywhere] md:text-base">{r.name}</p>
                      <p className="mt-0.5 text-base text-ink/70 tabular-nums md:text-sm">
                        {r.days} hari{r.wage !== null ? ` × ${formatRupiah(r.wage)}` : ""}
                        {/* A raise in between: the total isn't days × today's wage. */}
                        {r.wage !== null && r.noWage === 0 && r.total !== r.days * r.wage && " (gajinya sempat berubah)"}
                      </p>
                      {r.old > 0 && r.oldDate && <p className="text-sm text-ink/55">termasuk {r.old} hari dari buku lama s/d {shortDate(r.oldDate)}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-lg leading-tight font-bold text-ink tabular-nums md:text-base">{r.noWage > 0 && r.total === 0 ? "–" : formatRupiah(r.total)}</p>
                      {r.unpaid > 0 ? (
                        <p className="text-sm font-medium text-red-600 tabular-nums">belum dibayar {formatRupiah(r.unpaid)}</p>
                      ) : (
                        r.total > 0 && <p className="text-sm font-medium text-olive">lunas</p>
                      )}
                    </div>
                  </div>
                  {r.noWage > 0 && (
                    <p className="mt-2 text-base text-terracotta md:text-sm">
                      Gaji per hari belum diisi.{" "}
                      <Link href="/admin/attendance" className={textLink}>
                        Isi di Absensi
                      </Link>
                    </p>
                  )}
                  {r.unpaid > 0 && r.first && owed.length > 1 && (
                    <PayWagesButton from={r.first} to={until} date={payDate} employeeIds={[r.id]} total={r.unpaid} label={`Bayar ${r.unpaidDays} hari`} name={r.name} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AdminPage>
  );
}
