// The frozen sales data behind the questions, and the right answers from it.
//
// The helpers below add up the raw rows themselves instead of calling the
// app's summarize(): a mistake in the app can't hide in the answer key.

import { readFileSync } from "node:fs";
import { summarize, type SalesSummary, type SummaryPeriod } from "@/lib/assistant/sales-summary";

type Row = [flavor: string, size: string, qty: number, amount: number];
type Month = { year: number; month: number; records: Row[]; receipts: { debt: number; paid: number; hasCustomer: boolean }[] };

const data = JSON.parse(readFileSync(new URL("./data.json", import.meta.url), "utf8")) as { today: string; months: Month[] };
export const TODAY = data.today;

const within = (p: SummaryPeriod) => data.months.filter((m) => m.year === p.year && (!p.month || m.month === p.month));

// What the assistant's tool reads during an eval, in place of the database.
export async function frozenSalesSummary(period: SummaryPeriod): Promise<SalesSummary> {
  const months = within(period);
  return summarize(
    period,
    months.flatMap((m) => m.records.map(([flavor, size, qty, amount]) => ({ month: m.month, flavor, size, qty, amount }))),
    months.flatMap((m) => m.receipts.map((r) => ({ month: m.month, ...r }))),
  );
}

// ---- answer key: periods are written "2026-11", or "2026" for a year --------
const rows = (p: string) => {
  const [year, month] = p.split("-").map(Number);
  return within({ year, month });
};
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

export const sales = (p: string) => sum(rows(p).flatMap((m) => m.records.map((r) => r[3])));
export const pcs = (p: string) => sum(rows(p).flatMap((m) => m.records.map((r) => r[2])));
export const flavorSales = (p: string, flavor: string) => sum(rows(p).flatMap((m) => m.records.filter((r) => r[0] === flavor).map((r) => r[3])));
export const flavorPcs = (p: string, flavor: string) => sum(rows(p).flatMap((m) => m.records.filter((r) => r[0] === flavor).map((r) => r[2])));
export const sizeSales = (p: string, size: string) => sum(rows(p).flatMap((m) => m.records.filter((r) => r[1] === size).map((r) => r[3])));
export const sizePcs = (p: string, size: string) => sum(rows(p).flatMap((m) => m.records.filter((r) => r[1] === size).map((r) => r[2])));
export const receipts = (p: string) => sum(rows(p).map((m) => m.receipts.length));
export const unpaid = (p: string) => sum(rows(p).flatMap((m) => m.receipts.map((r) => r.debt - r.paid)));
export const unpaidReceipts = (p: string) => sum(rows(p).map((m) => m.receipts.filter((r) => r.debt > r.paid).length));
export const change = (from: string, to: string) => ((sales(to) - sales(from)) / sales(from)) * 100;
export const share = (part: number, whole: number) => (part / whole) * 100;
