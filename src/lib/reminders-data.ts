// Counts the records the reminder rules look at (server only).

import { prisma } from "@/lib/prisma";
import { daysBefore, materialStatus, replayMovements, todayWib, toMovement } from "@/lib/materials";
import { paidSum } from "@/lib/sales-ledger";
import { buildReminders, DEBT_OVERDUE_DAYS, hourWib, type Reminder } from "@/lib/reminders";
import { missingRequired, setupReminderActive, setupYear } from "@/lib/book-setup";
import { loadSetupSteps } from "@/lib/book-setup-data";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

async function countsFor(iso: string, activeIds: number[]) {
  const d = day(iso);
  const [marked, nota, produksi, expenses, purchases] = await Promise.all([
    activeIds.length ? prisma.attendance.count({ where: { date: d, employeeId: { in: activeIds } } }) : Promise.resolve(0),
    prisma.salesReceipt.count({ where: { date: d } }),
    prisma.production.count({ where: { date: d } }),
    prisma.expense.count({ where: { date: d } }),
    // Stock purchases are part of the cash book too.
    prisma.materialMovement.count({ where: { date: d, type: "BELI" } }),
  ]);
  return { absensiActive: activeIds.length, absensiMissing: activeIds.length - marked, nota, produksi, kas: expenses + purchases };
}

export async function loadReminders(now = new Date()): Promise<Reminder[]> {
  const today = todayWib(now);
  const yesterday = daysBefore(today, 1);
  const overdueBefore = day(daysBefore(today, DEBT_OVERDUE_DAYS));

  const [employees, skips, receipts, openings, materials, sales, books] = await Promise.all([
    prisma.employee.findMany({ where: { active: true }, select: { id: true } }),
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
  ]);
  const activeIds = employees.map((e) => e.id);
  // Around the turn of the year: the coming book year's set-up steps.
  const setupFor = setupReminderActive(today) ? setupYear(today) : null;
  const [y, t, setup] = await Promise.all([
    countsFor(yesterday, activeIds),
    countsFor(today, activeIds),
    setupFor ? loadSetupSteps(setupFor) : Promise.resolve(null),
  ]);

  return buildReminders({
    today,
    yesterday,
    hourWib: hourWib(now),
    days: { [yesterday]: y, [today]: t },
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
