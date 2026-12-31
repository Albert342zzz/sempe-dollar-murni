// Counts the records the reminder rules look at (server only).

import { prisma } from "@/lib/prisma";
import { daysBefore, materialStatus, replayMovements, todayWib, toMovement } from "@/lib/materials";
import { paidSum } from "@/lib/sales-ledger";
import { buildReminders, DEBT_OVERDUE_DAYS, hourWib, type Reminder } from "@/lib/reminders";
import { missingRequired, setupReminderActive, setupYear } from "@/lib/book-setup";
import { loadSetupSteps } from "@/lib/book-setup-data";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

// Per day: how many records there are of each daily kind. One round of queries
// for both days together.
async function dailyCounts(days: Date[]) {
  const date = { in: days };
  const by = { by: ["date" as const], _count: { _all: true as const }, where: { date } };
  const [marked, nota, produksi, expenses, purchases] = await Promise.all([
    prisma.attendance.groupBy({ ...by, where: { date, employee: { active: true } } }),
    prisma.salesReceipt.groupBy(by),
    prisma.production.groupBy(by),
    prisma.expense.groupBy(by),
    // Stock purchases are part of the cash book too.
    prisma.materialMovement.groupBy({ ...by, where: { date, type: "BELI" } }),
  ]);
  return (iso: string, activeEmployees: number) => {
    const of = (rows: { date: Date | null; _count: { _all: number } }[]) => rows.find((r) => r.date?.toISOString().slice(0, 10) === iso)?._count._all ?? 0;
    return {
      absensiActive: activeEmployees,
      absensiMissing: activeEmployees - of(marked),
      nota: of(nota),
      produksi: of(produksi),
      kas: of(expenses) + of(purchases),
    };
  };
}

export async function loadReminders(now = new Date()): Promise<Reminder[]> {
  const today = todayWib(now);
  const yesterday = daysBefore(today, 1);
  const overdueBefore = day(daysBefore(today, DEBT_OVERDUE_DAYS));

  // Around the turn of the year: the coming book year's set-up steps.
  const setupFor = setupReminderActive(today) ? setupYear(today) : null;

  const [employees, skips, receipts, openings, materials, sales, books, countsOf, setup] = await Promise.all([
    prisma.employee.count({ where: { active: true } }),
    prisma.reminderSkip.findMany({ where: { date: { in: [day(yesterday), day(today)] } } }),
    prisma.salesReceipt.findMany({
      where: { debt: { gt: 0 }, date: { lt: overdueBefore } },
      select: { debt: true, payments: { select: { amount: true } } },
    }),
    prisma.salesOpeningDebt.findMany({ select: { amount: true, payments: { select: { amount: true } } } }),
    prisma.material.findMany({
      where: { archived: false, minStock: { gt: 0 } },
      select: { minStock: true, movements: true },
    }),
    prisma.salesSpreadsheet.count({ where: { lastPushError: { not: null } } }),
    prisma.bookSpreadsheet.count({ where: { lastPushError: { not: null } } }),
    dailyCounts([day(yesterday), day(today)]),
    setupFor ? loadSetupSteps(setupFor) : Promise.resolve(null),
  ]);

  return buildReminders({
    today,
    yesterday,
    hourWib: hourWib(now),
    days: { [yesterday]: countsOf(yesterday, employees), [today]: countsOf(today, employees) },
    skipped: new Set(skips.map((s) => `${s.key}:${s.date.toISOString().slice(0, 10)}`)),
    // Opening balances are debts carried over from an earlier book: always old.
    overdueDebts: [...receipts.map((r) => r.debt - paidSum(r.payments)), ...openings.map((o) => o.amount - paidSum(o.payments))].filter((left) => left > 0)
      .length,
    lowStock: materials.filter((m) => {
      const { stock } = replayMovements(m.movements.map(toMovement));
      return materialStatus(stock, Number(m.minStock.toString())) !== "AMAN";
    }).length,
    sheetErrors: sales + books,
    setup: setupFor && setup ? { year: setupFor, missing: missingRequired(setup).map((s) => s.title) } : undefined,
  });
}
