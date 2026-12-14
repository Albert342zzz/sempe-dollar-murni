// Writes the yearly "Keuangan" and "HPP" Google Sheets books from the
// database (server only). Like the sales book, the web is the master record:
// every push rebuilds the whole file, and it runs by itself after changes.

import { prisma } from "@/lib/prisma";
import type { BookKind } from "@/generated/prisma/client";
import { batchUpdate, getSheets, isSheetsConfigured, SheetsError } from "@/lib/google-sheets";
import { todayWib } from "@/lib/materials";
import { maxEntryDate } from "@/lib/sales-month";
import { startedMonths } from "@/lib/history";
import { cashViews, debtViews, hppViews, materialViews } from "@/lib/history-data";
import { loadProfitYear } from "@/lib/profit-data";
import { loadAccounts, loadFlows } from "@/lib/accounts-data";
import { SOURCE_LABEL } from "@/lib/accounts";
import { loadHppData } from "@/lib/hpp-data";
import { byLast, convertQty, netKg, productCost, type Ingredient, type MaterialCost } from "@/lib/hpp";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import { writeTabRequests, type ExistingTab, type TabContent } from "@/lib/sheet-format";
import { financeEnsureTabs, financeTabs, type FinanceBook } from "@/lib/finance-sheet-layout";
import { hppEnsureTabs, hppTabs, type CostedItem, type HppBook } from "@/lib/hpp-sheet-layout";

export type { BookKind };

export const BOOK_LABEL: Record<BookKind, string> = { KEUANGAN: "Keuangan", HPP: "HPP" };

const stampFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const stamp = () => `${stampFormat.format(new Date())} WIB`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const yearRange = (year: number) => ({ gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) });

// ---- Keuangan ------------------------------------------------------------------

export async function buildFinanceBook(year: number): Promise<FinanceBook> {
  const months = startedMonths(year, maxEntryDate());
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const [profit, cash, debt, accounts, flows, expenses] = await Promise.all([
    loadProfitYear(year),
    cashViews(year, months),
    debtViews(year, months),
    loadAccounts(),
    loadFlows(first),
    prisma.expense.findMany({
      where: { date: yearRange(year) },
      include: { category: { select: { name: true, group: true } }, account: { select: { name: true } } },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
  ]);
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const fallback = accounts.find((a) => a.isDefault)?.name ?? "Akun utama";
  const accountName = (id: number | null) => (id === null ? fallback : names.get(id) ?? fallback);

  return {
    year,
    stamp: stamp(),
    profit: profit.results,
    unvalued: profit.unvalued,
    goodsUnvalued: profit.goodsUnvalued,
    cash,
    debt,
    flows: flows
      .filter((f) => f.date <= last && f.amount !== 0)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((f) => ({ date: f.date, account: accountName(f.accountId), source: SOURCE_LABEL[f.source], label: f.label, amount: f.amount })),
    expenses: expenses.map((e) => ({
      date: iso(e.date),
      group: e.category.group === "USAHA" ? "Usaha" : "Rumah tangga",
      category: e.category.name,
      name: e.name,
      qty: e.qty === null ? null : Number(e.qty),
      unitPrice: e.unitPrice,
      amount: e.amount,
      account: e.account?.name ?? fallback,
      note: e.note,
    })),
  };
}

// ---- HPP -----------------------------------------------------------------------

function costItems(items: Ingredient[], materials: Map<number, MaterialCost>): CostedItem[] {
  return items.map((it) => {
    const m = materials.get(it.materialId);
    const price = m ? byLast(m) : null;
    const qty = m ? convertQty(it.qty, it.unit, m.unit) : null;
    return {
      material: m?.name ?? "(bahan dihapus)",
      qty: it.qty,
      unit: it.unit,
      price,
      priceUnit: m?.unit ?? "",
      cost: price !== null && qty !== null ? qty * price : null,
    };
  });
}

export async function buildHppBook(year: number): Promise<HppBook> {
  const months = startedMonths(year, maxEntryDate());
  const [data, monthly, materials, purchases] = await Promise.all([
    loadHppData(),
    hppViews(year, months),
    materialViews(year, months),
    prisma.materialMovement.findMany({
      where: { type: "BELI", totalPrice: { not: null }, date: yearRange(year) },
      include: { material: { select: { name: true, unit: true, category: true } } },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
  ]);
  const mats = new Map(data.materials.map((m) => [m.id, m]));
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const flavors = data.flavors.filter((f) => recipes.has(f.id));
  const tiers = data.tiers ?? [];
  const priceIn = (list: { flavorId: string; sizeId: number; price: number }[], flavorId: string, sizeId: number) =>
    list.find((p) => p.flavorId === flavorId && p.sizeId === sizeId)?.price ?? null;

  return {
    year,
    stamp: stamp(),
    monthly,
    materials,
    priceLists: [GENERAL_TIER_LABEL, ...tiers.map((t) => t.name)],
    priceRows: flavors.flatMap((f) =>
      data.sizes.map((s) => {
        const kg = netKg(s);
        const c = productCost(recipes.get(f.id), packaging.get(s.id) ?? [], kg, mats, byLast);
        return {
          flavor: f.name,
          size: s.label,
          netGrams: kg === null ? null : Math.round(kg * 1000),
          hpp: c.ok ? c.hpp : null,
          prices: [priceIn(data.prices, f.id, s.id), ...tiers.map((t) => priceIn(t.prices, f.id, s.id))],
        };
      })
    ),
    recipes: flavors.map((f) => {
      const r = recipes.get(f.id)!;
      return { flavor: f.name, yieldKg: r.yieldKg, otherCost: r.otherCost, items: costItems(r.items, mats) };
    }),
    packaging: data.sizes
      .filter((s) => (packaging.get(s.id) ?? []).length > 0)
      .map((s) => ({ size: s.label, items: costItems(packaging.get(s.id)!, mats) })),
    purchases: purchases.map((p) => ({
      date: iso(p.date),
      material: p.material.name,
      kind: p.material.category === "KEMASAN" ? "Kemasan" : "Bahan",
      brand: p.brand ?? "",
      supplier: p.supplier ?? "",
      qty: Number(p.qty),
      unit: p.material.unit,
      total: p.totalPrice ?? 0,
    })),
  };
}

// ---- push ------------------------------------------------------------------------

type Layout = { tabs: Map<string, TabContent>; ensure: (existing: ExistingTab[]) => { requests: object[]; ids: Map<string, number> } };

async function layoutOf(kind: BookKind, year: number): Promise<Layout> {
  if (kind === "KEUANGAN") return { tabs: financeTabs(await buildFinanceBook(year)), ensure: financeEnsureTabs };
  return { tabs: hppTabs(await buildHppBook(year)), ensure: hppEnsureTabs };
}

export async function pushBook(kind: BookKind, year: number): Promise<void> {
  const link = await prisma.bookSpreadsheet.findUnique({ where: { kind_year: { kind, year } } });
  if (!link) throw new SheetsError(`Belum ada Google Sheets ${BOOK_LABEL[kind]} untuk tahun ${year}.`);
  const [{ sheets }, layout] = await Promise.all([getSheets(link.spreadsheetId), layoutOf(kind, year)]);
  const { requests, ids } = layout.ensure(sheets);
  for (const [title, tab] of layout.tabs) requests.push(...writeTabRequests(ids.get(title)!, tab));
  await batchUpdate(link.spreadsheetId, requests);
  await prisma.bookSpreadsheet.update({ where: { kind_year: { kind, year } }, data: { lastPushedAt: new Date(), lastPushError: null } });
}

// One push per book and year at a time. Changes that arrive while a push is
// running share a single follow-up push instead of queueing one each.
const running = new Map<string, Promise<void>>();
const waiting = new Map<string, Promise<void>>();

function schedule(kind: BookKind, year: number): Promise<void> {
  const key = `${kind}:${year}`;
  const queued = waiting.get(key);
  if (queued) return queued;
  const run: Promise<void> = (running.get(key) ?? Promise.resolve())
    .then(async () => {
      waiting.delete(key);
      running.set(key, run);
      try {
        await pushBook(kind, year);
      } catch (e) {
        console.error(`Automatic Google Sheets push (${kind} ${year}) failed`, e);
        const message = e instanceof SheetsError ? e.message : "Gagal terhubung ke Google Sheets.";
        await prisma.bookSpreadsheet
          .update({ where: { kind_year: { kind, year } }, data: { lastPushError: message.slice(0, 300) } })
          .catch(() => {});
      }
    })
    .finally(() => {
      if (running.get(key) === run) running.delete(key);
    });
  waiting.set(key, run);
  return run;
}

// Automatic push after data changed. Rewrites the linked files of this year
// and last year (late entries around New Year); older files only change when
// pushed by hand. Never throws; a failure is stored and shown in the app.
export async function autoPushBooks(...kinds: BookKind[]): Promise<void> {
  if (!isSheetsConfigured() || kinds.length === 0) return;
  try {
    const thisYear = Number(todayWib().slice(0, 4));
    const links = await prisma.bookSpreadsheet.findMany({
      where: { kind: { in: [...new Set(kinds)] }, year: { gte: thisYear - 1 } },
      select: { kind: true, year: true },
    });
    await Promise.all(links.map((l) => schedule(l.kind, l.year)));
  } catch (e) {
    console.error("Automatic Google Sheets push failed", e);
  }
}
