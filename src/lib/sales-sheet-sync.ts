// Two-way sync between a month's sales in the web and its tab in the year's
// Google Sheets file. The web is the main record: "push" rewrites the month tab
// (and the summary) from the database; "pull" reads the tab back so edits made
// in Sheets can replace the month in the web.

import { prisma } from "@/lib/prisma";
import { batchUpdate, getSheets, getTabValues, isSheetsConfigured, SheetsError } from "@/lib/google-sheets";
import { parseSalesRows, type ParseResult } from "@/lib/sales-parser";
import { monthReports } from "@/lib/sales-entries";
import type { YearMonth } from "@/lib/sales-month";
import {
  ensureTabsRequests,
  monthRows,
  monthTab,
  MONTH_WIDTHS,
  summaryRows,
  SUMMARY_TAB,
  SUMMARY_WIDTHS,
  writeTabRequests,
  YEAR_TABS,
  type SheetReceipt,
} from "@/lib/sales-sheet-layout";

async function spreadsheetFor(year: number): Promise<string> {
  const link = await prisma.salesSpreadsheet.findUnique({ where: { year } });
  if (!link) throw new SheetsError(`Belum ada Google Sheets untuk tahun ${year}.`);
  return link.spreadsheetId;
}

// The month's receipts in sheet order (by date, then entry order). Lines from
// older uploads without receipts are grouped into one final "Tanpa nota" block.
async function monthReceipts(ym: YearMonth): Promise<SheetReceipt[]> {
  const reportIds = (await monthReports(ym)).map((r) => r.id);
  if (reportIds.length === 0) return [];
  const [receipts, loose] = await Promise.all([
    prisma.salesReceipt.findMany({
      where: { reportId: { in: reportIds } },
      include: { records: { orderBy: { id: "asc" } } },
      orderBy: [{ date: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    }),
    prisma.salesRecord.findMany({
      where: { reportId: { in: reportIds }, receiptId: null },
      orderBy: { id: "asc" },
    }),
  ]);
  const line = (r: { flavor: string; size: string; qty: number; unitPrice: number }) => ({
    flavor: r.flavor,
    size: r.size,
    qty: r.qty,
    unitPrice: r.unitPrice,
  });
  const out: SheetReceipt[] = receipts.map((r) => ({
    date: r.date ? r.date.toISOString().slice(0, 10) : null,
    customer: r.customer,
    lines: r.records.map(line),
  }));
  if (loose.length) out.push({ date: null, customer: "Tanpa nota", lines: loose.map(line) });
  return out;
}

const stampFormat = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

// Write the month tab and refresh the summary. Missing tabs are created first,
// so the first push builds the whole yearly file.
export async function pushMonth(ym: YearMonth): Promise<{ tab: string; receipts: number }> {
  const spreadsheetId = await spreadsheetFor(ym.year);
  const [{ sheets }, receipts, flavors] = await Promise.all([
    getSheets(spreadsheetId),
    monthReceipts(ym),
    prisma.flavor.findMany({ select: { name: true }, orderBy: { createdAt: "asc" } }),
  ]);

  const flavorNames = flavors.map((f) => f.name);
  for (const r of receipts) for (const l of r.lines) if (!flavorNames.includes(l.flavor)) flavorNames.push(l.flavor);

  const stamp = `${stampFormat.format(new Date())} WIB`;
  const tab = monthTab(ym.month);
  const { requests, ids, created } = ensureTabsRequests(sheets);

  // New, untouched month tabs get the empty layout so the file looks complete.
  for (const t of YEAR_TABS) {
    if (t.title === SUMMARY_TAB || t.title === tab || !created.has(t.title)) continue;
    const month = YEAR_TABS.indexOf(t);
    requests.push(...writeTabRequests(ids.get(t.title)!, monthRows(ym.year, month, [], stamp), MONTH_WIDTHS));
  }
  requests.push(...writeTabRequests(ids.get(tab)!, monthRows(ym.year, ym.month, receipts, stamp), MONTH_WIDTHS));
  requests.push(...writeTabRequests(ids.get(SUMMARY_TAB)!, summaryRows(ym.year, flavorNames), SUMMARY_WIDTHS));

  await batchUpdate(spreadsheetId, requests);
  await prisma.salesSpreadsheet.update({ where: { year: ym.year }, data: { lastPushedAt: new Date(), lastPushError: null } });
  return { tab, receipts: receipts.length };
}

// Read the month tab back into receipts and records.
export async function pullMonth(ym: YearMonth): Promise<ParseResult & { tab: string }> {
  const spreadsheetId = await spreadsheetFor(ym.year);
  const tab = monthTab(ym.month);
  const { sheets } = await getSheets(spreadsheetId);
  if (!sheets.some((s) => s.title === tab)) {
    throw new SheetsError(`Tab "${tab}" belum ada di Google Sheets. Kirim bulan ini dulu supaya tabnya dibuat.`);
  }
  const rows = await getTabValues(spreadsheetId, tab);
  let parsed: ParseResult;
  try {
    parsed = parseSalesRows(rows, ym);
  } catch (e) {
    throw new SheetsError(e instanceof Error ? e.message : "Isi tab tidak bisa dibaca.");
  }
  if (parsed.records.length === 0) throw new SheetsError(`Tab "${tab}" belum berisi penjualan.`);
  return { ...parsed, tab };
}

// Pushes per month run one after another, so two quick saves can't finish out
// of order and leave the older version in the sheet.
const queue = new Map<string, Promise<void>>();

// Automatic push after the month's sales changed (receipt saved/edited/deleted,
// Excel upload). Does nothing when Sheets isn't set up or the year has no file.
// Never throws: a failure is stored so the admin sees it on the sales page.
export function autoPushMonth(ym: YearMonth): Promise<void> {
  const key = `${ym.year}-${ym.month}`;
  const run = (queue.get(key) ?? Promise.resolve()).then(async () => {
    if (!isSheetsConfigured()) return;
    const linked = await prisma.salesSpreadsheet.findUnique({ where: { year: ym.year }, select: { year: true } });
    if (!linked) return;
    try {
      await pushMonth(ym);
    } catch (e) {
      console.error("Automatic Google Sheets push failed", e);
      const message = e instanceof SheetsError ? e.message : "Gagal terhubung ke Google Sheets.";
      await prisma.salesSpreadsheet
        .update({ where: { year: ym.year }, data: { lastPushError: message.slice(0, 300) } })
        .catch(() => {});
    }
  });
  const settled = run.catch(() => {});
  queue.set(key, settled);
  void settled.then(() => {
    if (queue.get(key) === settled) queue.delete(key);
  });
  return settled;
}
