// Every admin page and every calculation, on a year of made-up data. What they
// show is written down, to compare one database with another.
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { seedDemo } from "@/lib/demo/seed";
import { buildFinanceBook, buildHppBook } from "@/lib/book-sheets-sync";
import { buildYearBook } from "@/lib/sales-sheet-sync";
import { cashViews, debtViews, hppViews, materialViews, salesViews } from "@/lib/history-data";
import { getSalesAnalytics } from "@/lib/sales-analytics";
import { getSalesSummary } from "@/lib/assistant/sales-summary";
import { leftoverNow, loadLeftovers } from "@/lib/packing-data";
import { loadCostHistory } from "@/lib/archive/costs-data";
import { loadFlows, loadKasOpening } from "@/lib/kas-data";
import { loadHomeSummary } from "@/lib/home-data";
import { loadHppData, loadProductionCosts } from "@/lib/hpp-data";
import { loadInvoice } from "@/lib/invoice-data";
import { loadProfitYear } from "@/lib/profit-data";
import { loadReminders } from "@/lib/reminders-data";
import { loadSeason } from "@/lib/season-data";
import { loadSetupSteps } from "@/lib/book-setup-data";
import { loadStockLedger } from "@/lib/product-stock-data";
import { salesByMonthAndYear } from "@/lib/archive/data";
import { record } from "./record";

const TODAY = "2026-11-18";
const YEARS = [2025, 2026, 2027];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

beforeAll(async () => {
  await seedDemo(prisma);
  // What the demo data doesn't have: sales without a date, and a month that
  // was uploaded without receipts.
  const report = await prisma.salesReport.findFirstOrThrow({ where: { periodYear: 2026, periodMonth: 9 } });
  const line = { flavor: "Wijen", size: "250gr", qty: 7, unitPrice: 15_000, amount: 105_000 };
  await prisma.salesReceipt.create({
    data: { reportId: report.id, code: "2026-09-900", customer: "Toko Tanpa Tanggal", debt: 5_000, records: { create: { ...line, reportId: report.id } } },
  });
  await prisma.salesReport.create({
    data: {
      filename: "lama.xlsx", periodMonth: 2, periodYear: 2026, totalAmount: 210_000, totalQty: 14, validRows: 2, skippedRows: 2,
      skippedRowNums: [4, 9], records: { create: [line, { ...line, flavor: "Keju" }] },
    },
  });
});

describe("calculations", () => {
  const LOADERS: Record<string, () => Promise<unknown>> = {
    "kas-opening": loadKasOpening,
    "kas-flows": () => loadFlows("2026-01-01"),
    "kas-flows-mid-month": () => loadFlows("2026-09-02"),
    "stock-ledger": async () => {
      const { moves, sales } = await loadStockLedger("2026-11-19");
      const sorted = <T extends { date: string; key: string; qty: number }>(rows: T[]) => [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key) || a.qty - b.qty);
      return { moves: sorted(moves), sales: sorted(sales) };
    },
    "hpp-data": loadHppData,
    "production-costs": () => loadProductionCosts("2026-01-01"),
    "home-summary": loadHomeSummary,
    "leftovers": () => loadLeftovers(TODAY),
    "leftover-now": leftoverNow,
    "season": () => loadSeason(TODAY),
    "reminders": () => loadReminders(),
    "cost-history": loadCostHistory,
    "sales-by-month": salesByMonthAndYear,
    "analytics": getSalesAnalytics,
    "summary-year": () => getSalesSummary({ year: 2026 }),
    "summary-month": () => getSalesSummary({ year: 2026, month: 9 }),
    "invoice": async () => {
      const r = await prisma.salesReceipt.findFirstOrThrow({ where: { debt: { gt: 0 }, payments: { some: {} } }, orderBy: { id: "desc" } });
      return loadInvoice(r.id);
    },
  };
  for (const [name, load] of Object.entries(LOADERS)) {
    it(name, async () => {
      const result = await load();
      expect(result).toBeTruthy();
      record(`data-${name}`, result);
    });
  }

  for (const year of YEARS) {
    it(`books of ${year}`, async () => {
      record(`year-${year}-profit`, await loadProfitYear(year));
      record(`year-${year}-setup`, await loadSetupSteps(year));
      for (const [name, views] of Object.entries({ salesViews, debtViews, cashViews, materialViews, hppViews })) {
        record(`year-${year}-${name}`, await views(year, MONTHS));
      }
      const { ...sales } = await buildYearBook(year);
      record(`year-${year}-book-sales`, sales);
      record(`year-${year}-book-finance`, await buildFinanceBook(year));
      record(`year-${year}-book-hpp`, await buildHppBook(year));
    });
  }
});

describe("pages", () => {
  type Page = (props: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => unknown;
  const pages = import.meta.glob<{ default: Page }>("../../app/admin/**/page.tsx");
  const SEARCH: Record<string, Record<string, string>[]> = {
    attendance: [{ d: "2026-11-17" }],
    "attendance/wages": [{ m: "2026-10" }, { semua: "1" }],
    "sales/omset": [{ m: "2026-09" }, { y: "2026" }],
    "sales/omset/[id]": [{ y: "2026" }],
    cashbook: [{ m: "2026-10" }],
    profit: [{ y: "2026" }],
    recap: [{ y: "2026" }, { y: "2025" }],
    sales: [{ y: "2026", m: "9" }, { y: "2026", m: "2" }],
    season: [],
  };
  const idFor: Record<string, () => Promise<number>> = {
    "sales/omset/[id]": async () => (await prisma.salesCustomer.findFirstOrThrow({ orderBy: { id: "asc" } })).id,
    "materials/[id]": async () => (await prisma.material.findFirstOrThrow({ orderBy: { id: "asc" } })).id,
    "reports/[id]": async () => (await prisma.salesReport.findFirstOrThrow({ where: { periodYear: 2026, periodMonth: 2 } })).id,
  };

  for (const [file, load] of Object.entries(pages)) {
    const name = file.replace("../../app/admin/", "").replace(/\/?page\.tsx$/, "") || "home";
    for (const search of [{}, ...(SEARCH[name] ?? [])]) {
      it(`${name} ${Object.values(search).join("-")}`, async () => {
        const params: Record<string, string> = idFor[name] ? { id: String(await idFor[name]()) } : {};
        const page = await (await load()).default({ params: Promise.resolve(params), searchParams: Promise.resolve(search) });
        record(["page", ...name.replace(/[[\]]/g, "").split("/"), ...Object.values(search)].join("-"), page);
      }, 60_000);
    }
  }
});
