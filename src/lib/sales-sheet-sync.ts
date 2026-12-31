// Sync between the web and the year's Google Sheets book. The web is the main
// record: "push" rebuilds every tab of the book from the database (it runs by
// itself after each change). "Pull" reads one month back, meant for importing
// sales that were typed into a sheet, not for day-to-day editing.

import { prisma } from "@/lib/prisma";
import { undatedLast } from "@/lib/database-provider";
import { batchUpdate, getSheets, getTabValues, isSheetsConfigured, SheetsError } from "@/lib/google-sheets";
import { parseSalesRows, type ParseResult } from "@/lib/sales-parser";
import { isBook, parseBookRows } from "@/lib/sales-book-reader";
import { asDate } from "@/lib/sales-entries";
import { todayWib } from "@/lib/materials";
import { MONTH_NAMES } from "@/lib/months";
import { customerKey } from "@/lib/sales-customers";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { openingCode, paidOffOn, paidSum } from "@/lib/sales-ledger";
import type { YearMonth } from "@/lib/sales-month";
import {
  bookTabs,
  ensureTabsRequests,
  TAB,
  writeTabRequests,
  type BookCustomer,
  type BookDebt,
  type YearBook,
} from "@/lib/sales-sheet-layout";

async function spreadsheetFor(year: number): Promise<string> {
  const link = await prisma.salesSpreadsheet.findUnique({ where: { year } });
  if (!link) throw new SheetsError(`Belum ada Google Sheets untuk tahun ${year}.`);
  return link.spreadsheetId;
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const stampFormat = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

// Everything the book shows for a year, read from the database.
export async function buildYearBook(year: number): Promise<YearBook> {
  const today = todayWib();
  const [receiptRows, loose, payments, openings, owing, flavors] = await Promise.all([
    prisma.salesReceipt.findMany({
      where: { report: { periodYear: year } },
      include: {
        records: { orderBy: { id: "asc" } },
        payments: { select: { date: true, amount: true } },
        report: { select: { periodMonth: true } },
        customerRef: { select: { id: true, name: true } },
      },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
    prisma.salesRecord.findMany({
      where: { report: { periodYear: year }, receiptId: null },
      include: { report: { select: { periodMonth: true } } },
      orderBy: [{ report: { periodMonth: "asc" } }, { id: "asc" }],
    }),
    prisma.salesPayment.findMany({
      where: { date: { gte: asDate(`${year}-01-01`), lte: asDate(`${year}-12-31`) } },
      include: {
        receipt: { select: { code: true, customer: true } },
        openingDebt: { select: { id: true, customer: { select: { name: true } } } },
      },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
    prisma.salesOpeningDebt.findMany({
      where: { year: { lte: year } },
      include: { customer: { select: { id: true, name: true } }, payments: { select: { amount: true } } },
      orderBy: { id: "asc" },
    }),
    // Receipts of this year and earlier that were left (partly) unpaid.
    prisma.salesReceipt.findMany({
      where: { debt: { gt: 0 }, report: { periodYear: { lte: year } } },
      include: { payments: { select: { amount: true } }, customerRef: { select: { id: true, name: true } } },
      orderBy: { id: "asc" },
    }),
    prisma.flavor.findMany({ select: { name: true }, orderBy: { createdAt: "asc" } }),
  ]);

  // Per month by date, receipts without a date last.
  const receipts = undatedLast(receiptRows).sort((a, b) => a.report.periodMonth - b.report.periodMonth);

  const debts: (BookDebt & { key: string })[] = [
    ...owing
      .filter((r) => r.debt > paidSum(r.payments))
      .map((r) => ({
        key: r.customerRef ? `c${r.customerRef.id}` : `n${customerKey(r.customer)}`,
        code: r.code,
        date: iso(r.date),
        customer: r.customerRef?.name ?? r.customer,
        source: "Nota" as const,
        debt: r.debt,
        paid: paidSum(r.payments),
        note: r.note,
      })),
    ...openings
      .filter((o) => o.amount > paidSum(o.payments))
      .map((o) => ({
        key: `c${o.customer.id}`,
        code: openingCode(o.id),
        date: iso(o.date),
        customer: o.customer.name,
        source: "Saldo awal" as const,
        debt: o.amount,
        paid: paidSum(o.payments),
        note: o.note,
      })),
  ];

  // Per shop: this year's sales plus what it still owes.
  const shops = new Map<string, BookCustomer>();
  const shop = (key: string, name: string) => {
    let c = shops.get(key);
    if (!c) shops.set(key, (c = { name, receipts: 0, qty: 0, amount: 0, remaining: 0, lastDate: null }));
    return c;
  };
  for (const r of receipts) {
    if (!r.customer && !r.customerRef) continue;
    const c = shop(r.customerRef ? `c${r.customerRef.id}` : `n${customerKey(r.customer)}`, r.customerRef?.name ?? r.customer);
    c.receipts += 1;
    for (const l of r.records) {
      c.qty += l.qty;
      c.amount += l.amount;
    }
    const d = iso(r.date);
    if (d && (!c.lastDate || d > c.lastDate)) c.lastDate = d;
  }
  for (const d of debts) shop(d.key, d.customer).remaining += d.debt - d.paid;

  const flavorNames = flavors.map((f) => f.name);
  for (const r of receipts) for (const l of r.records) if (!flavorNames.includes(l.flavor)) flavorNames.push(l.flavor);

  return {
    year,
    receipts: receipts.map((r) => {
      const date = iso(r.date);
      const paid = r.payments.map((p) => ({ date: iso(p.date)!, amount: p.amount }));
      return {
        code: r.code,
        date,
        month: r.report.periodMonth,
        customer: r.customerRef?.name ?? r.customer,
        note: r.note,
        debt: r.debt,
        paid: paidSum(paid),
        paidOffOn: paidOffOn(r.debt, paid, date),
        lines: r.records.map((l) => ({ flavor: l.flavor, size: l.size, qty: l.qty, unitPrice: l.unitPrice })),
      };
    }),
    looseLines: loose.map((l) => ({ month: l.report.periodMonth, flavor: l.flavor, size: l.size, qty: l.qty, unitPrice: l.unitPrice })),
    payments: payments.map((p) => ({
      date: iso(p.date)!,
      code: p.receipt?.code ?? (p.openingDebt ? openingCode(p.openingDebt.id) : ""),
      customer: p.receipt?.customer ?? p.openingDebt?.customer.name ?? "",
      amount: p.amount,
      method: p.method,
      note: p.note,
    })),
    debts: debts.map((d) => ({
      code: d.code,
      date: d.date,
      customer: d.customer,
      source: d.source,
      debt: d.debt,
      paid: d.paid,
      note: d.note,
    })),
    customers: [...shops.values()].sort((a, b) => b.amount - a.amount || b.remaining - a.remaining || a.name.localeCompare(b.name)),
    openingTotal: openings.filter((o) => o.year === year).reduce((s, o) => s + o.amount, 0),
    flavors: flavorNames,
    today,
    stamp: `${stampFormat.format(new Date())} WIB`,
  };
}

// Rebuild the whole book. Missing tabs are created, so the first push sets up
// a new file; month tabs from the old monthly layout are removed.
export async function pushYear(year: number): Promise<{ receipts: number }> {
  const spreadsheetId = await spreadsheetFor(year);
  const [{ sheets }, book] = await Promise.all([getSheets(spreadsheetId), buildYearBook(year)]);
  const { requests, ids } = ensureTabsRequests(sheets);
  for (const [title, content] of bookTabs(book)) requests.push(...writeTabRequests(ids.get(title)!, content));
  await batchUpdate(spreadsheetId, requests);
  await prisma.salesSpreadsheet.update({ where: { year }, data: { lastPushedAt: new Date(), lastPushError: null } });
  return { receipts: book.receipts.length };
}

// Read one month back: from the book's "Rincian" tab, or from a month tab
// in a sheet that still uses the old monthly layout.
export async function pullMonth(ym: YearMonth): Promise<ParseResult & { tab: string }> {
  const spreadsheetId = await spreadsheetFor(ym.year);
  const titles = (await getSheets(spreadsheetId)).sheets.map((s) => s.title);
  let parsed: ParseResult;
  let tab: string;
  try {
    if (isBook(titles)) {
      tab = TAB.lines;
      const [lines, receipts] = await Promise.all([
        getTabValues(spreadsheetId, TAB.lines),
        titles.includes(TAB.receipts) ? getTabValues(spreadsheetId, TAB.receipts) : Promise.resolve(null),
      ]);
      parsed = parseBookRows(lines, receipts, ym);
    } else {
      tab = MONTH_NAMES[ym.month - 1];
      if (!titles.includes(tab)) {
        throw new SheetsError(`Tab "${TAB.lines}" atau "${tab}" tidak ada di Google Sheets.`);
      }
      parsed = parseSalesRows(await getTabValues(spreadsheetId, tab), ym);
    }
  } catch (e) {
    if (e instanceof SheetsError) throw e;
    throw new SheetsError(e instanceof Error ? e.message : "Isi tab tidak bisa dibaca.");
  }
  if (parsed.records.length === 0) {
    throw new SheetsError(`Belum ada penjualan ${MONTH_NAMES[ym.month - 1]} di tab "${tab}".`);
  }
  return { ...parsed, tab };
}

// Pushes per year run one after another, so two quick saves can't finish out
// of order and leave the older version in the sheet.
const queue = new Map<number, Promise<void>>();

function autoPushYear(year: number): Promise<void> {
  const run = (queue.get(year) ?? Promise.resolve()).then(async () => {
    if (!isSheetsConfigured()) return;
    const linked = await prisma.salesSpreadsheet.findUnique({ where: { year }, select: { year: true } });
    if (!linked) return;
    try {
      await pushYear(year);
    } catch (e) {
      console.error("Automatic Google Sheets push failed", e);
      const message = e instanceof SheetsError ? e.message : "Gagal terhubung ke Google Sheets.";
      await prisma.salesSpreadsheet.update({ where: { year }, data: { lastPushError: message.slice(0, 300) } }).catch(() => {});
    }
  });
  const settled = run.catch(() => {});
  queue.set(year, settled);
  void settled.then(() => {
    if (queue.get(year) === settled) queue.delete(year);
  });
  return settled;
}

// Years after `year` up to the current one: their "Piutang" tab lists
// receipts from earlier years that are still owed.
export function laterYears(year: number): number[] {
  const now = new Date().getUTCFullYear() + 1;
  return Array.from({ length: Math.max(0, Math.min(now, year + 5) - year) }, (_, i) => year + 1 + i);
}

// Automatic push after sales or payments changed. A payment touches both the
// receipt's year and the payment's year, so callers pass every year involved.
// Does nothing when Sheets isn't set up or a year has no file; never throws
// (a failure is stored and shown on the sales page).
// Sales also feed the Keuangan book (laba rugi, kas, piutang), so it follows.
export async function autoPushYears(...years: number[]): Promise<void> {
  await Promise.all([...[...new Set(years.filter(Number.isInteger))].map(autoPushYear), autoPushBooks("KEUANGAN")]);
}
