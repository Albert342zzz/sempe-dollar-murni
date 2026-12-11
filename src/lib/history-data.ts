// Loads the month-by-month tables of "Rekap Tahunan" (server only).
import { prisma } from "@/lib/prisma";
import { toMovement, type Movement } from "@/lib/materials";
import { balances, periodFlows } from "@/lib/accounts";
import { loadAccounts, loadFlows } from "@/lib/accounts-data";
import { loadHppData } from "@/lib/hpp-data";
import { byLast, doughCostPerKg, netKg, productCost } from "@/lib/hpp";
import {
  emptySeries,
  materialMonths,
  materialsAt,
  monthEndOf,
  monthStartOf,
  monthlyTotals,
  onlyMonths,
  owedByShop,
  type DebtLine,
  type Series,
  type YearRow,
  type YearView,
} from "@/lib/history";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const NO_NAME = "(tanpa nama toko)";
const LOOSE = "(unggahan bulanan, tanpa nota)";

// Rows sorted by their year total, largest first.
function rowsFrom(totals: Map<string, number[]>, months: number[]): YearRow[] {
  return [...totals]
    .map(([label, values]) => ({ label, values: onlyMonths(values, months) }))
    .sort((a, b) => sum(b.values) - sum(a.values) || a.label.localeCompare(b.label));
}
const sum = (s: Series) => s.reduce<number>((t, v) => t + (v ?? 0), 0);

export async function salesViews(year: number, months: number[]): Promise<YearView[]> {
  const [byShop, byProduct] = await Promise.all([
    prisma.$queryRaw<{ month: number; shop: string; amount: bigint; qty: bigint }[]>`
      SELECT r."periodMonth" AS "month",
             CASE WHEN s."receiptId" IS NULL THEN ${LOOSE}
                  ELSE COALESCE(c."name", NULLIF(rc."customer", ''), ${NO_NAME}) END AS "shop",
             SUM(s."amount")::bigint AS "amount", SUM(s."qty")::bigint AS "qty"
      FROM "SalesRecord" s
      JOIN "SalesReport" r ON r."id" = s."reportId"
      LEFT JOIN "SalesReceipt" rc ON rc."id" = s."receiptId"
      LEFT JOIN "SalesCustomer" c ON c."id" = rc."customerId"
      WHERE r."periodYear" = ${year}
      GROUP BY 1, 2`,
    prisma.$queryRaw<{ month: number; flavor: string; size: string; amount: bigint; qty: bigint }[]>`
      SELECT r."periodMonth" AS "month", s."flavor", s."size",
             SUM(s."amount")::bigint AS "amount", SUM(s."qty")::bigint AS "qty"
      FROM "SalesRecord" s
      JOIN "SalesReport" r ON r."id" = s."reportId"
      WHERE r."periodYear" = ${year}
      GROUP BY 1, 2, 3`,
  ]);
  const shopRp = monthlyTotals(byShop.map((r) => ({ month: r.month, key: r.shop, value: Number(r.amount) })));
  const flavorPcs = monthlyTotals(byProduct.map((r) => ({ month: r.month, key: r.flavor, value: Number(r.qty) })));
  const flavorRp = monthlyTotals(byProduct.map((r) => ({ month: r.month, key: r.flavor, value: Number(r.amount) })));
  const sizePcs = monthlyTotals(byProduct.map((r) => ({ month: r.month, key: r.size, value: Number(r.qty) })));
  const empty = "Belum ada penjualan tahun ini.";
  return [
    { key: "toko", label: "Per toko (Rp)", rows: rowsFrom(shopRp, months), format: "rp", total: "sum", change: "up-good", footer: "Total", empty },
    { key: "rasa", label: "Per rasa (Rp)", rows: rowsFrom(flavorRp, months), format: "rp", total: "sum", change: "up-good", footer: "Total", empty },
    { key: "rasa-pcs", label: "Per rasa (pcs)", rows: rowsFrom(flavorPcs, months), format: "qty", total: "sum", change: "up-good", footer: "Total", empty },
    { key: "ukuran-pcs", label: "Per ukuran (pcs)", rows: rowsFrom(sizePcs, months), format: "qty", total: "sum", change: "up-good", footer: "Total", empty },
  ];
}

export async function debtViews(year: number, months: number[]): Promise<YearView[]> {
  const until = new Date(`${monthEndOf(year, 12)}T00:00:00Z`);
  const [receipts, openings] = await Promise.all([
    prisma.salesReceipt.findMany({
      where: { debt: { gt: 0 } },
      select: {
        date: true,
        customer: true,
        debt: true,
        customerRef: { select: { name: true } },
        report: { select: { periodYear: true, periodMonth: true } },
        payments: { where: { date: { lte: until } }, select: { date: true, amount: true } },
      },
    }),
    prisma.salesOpeningDebt.findMany({
      where: { year: { lte: year } },
      select: { year: true, amount: true, customer: { select: { name: true } }, payments: { where: { date: { lte: until } }, select: { date: true, amount: true } } },
    }),
  ]);
  const pays = (list: { date: Date; amount: number }[]) => list.map((p) => ({ date: iso(p.date), amount: p.amount }));
  const lines: DebtLine[] = [
    ...receipts.map((r) => ({
      shop: r.customerRef?.name ?? (r.customer || NO_NAME),
      from: r.date ? iso(r.date) : monthStartOf(r.report.periodYear, r.report.periodMonth),
      amount: r.debt,
      payments: pays(r.payments),
    })),
    // An opening balance is what was owed when its book year began.
    ...openings.map((o) => ({ shop: o.customer.name, from: `${o.year}-01-01`, amount: o.amount, payments: pays(o.payments) })),
  ];
  const byShop = new Map<string, Series>();
  for (const m of months) {
    for (const [shop, owed] of owedByShop(lines, monthEndOf(year, m))) {
      const s = byShop.get(shop) ?? emptySeries();
      s[m - 1] = owed;
      byShop.set(shop, s);
    }
  }
  const latest = (s: Series) => [...s].reverse().find((v) => v !== null) ?? 0;
  const rows = [...byShop]
    .map(([label, values]) => ({ label, values }))
    .sort((a, b) => latest(b.values) - latest(a.values) || a.label.localeCompare(b.label));
  return [
    {
      key: "sisa",
      label: "Sisa piutang",
      rows,
      format: "rp",
      total: "last",
      change: "up-bad",
      footer: "Total piutang",
      note: "Sisa utang tiap toko di akhir bulan (nota yang belum lunas + saldo awal piutang), seperti tab Piutang yang disalin tiap bulan.",
      empty: "Tidak ada piutang tahun ini.",
    },
  ];
}

export async function cashViews(year: number, months: number[]): Promise<YearView[]> {
  const accounts = await loadAccounts();
  if (accounts.length === 0) return [];
  const since = accounts.reduce((min, a) => (a.openingDate < min ? a.openingDate : min), monthStartOf(year, 1));
  const flows = await loadFlows(since);
  const saldo = new Map(accounts.map((a) => [a.id, emptySeries()]));
  const masuk = new Map(accounts.map((a) => [a.id, emptySeries()]));
  const keluar = new Map(accounts.map((a) => [a.id, emptySeries()]));
  for (const m of months) {
    const first = monthStartOf(year, m);
    const last = monthEndOf(year, m);
    const end = balances(accounts, flows, last);
    const period = periodFlows(accounts, flows, first, last);
    for (const a of accounts) {
      const open = a.openingDate <= last;
      saldo.get(a.id)![m - 1] = open ? end.get(a.id) ?? 0 : null;
      masuk.get(a.id)![m - 1] = open ? period.get(a.id)?.in ?? 0 : null;
      keluar.get(a.id)![m - 1] = open ? period.get(a.id)?.out ?? 0 : null;
    }
  }
  // Archived accounts only when they held money this year.
  const shown = accounts.filter((a) => !a.archived || saldo.get(a.id)!.some((v) => v));
  const rows = (map: Map<number, Series>) => shown.map((a) => ({ label: a.name, values: map.get(a.id)! }));
  return [
    { key: "saldo", label: "Saldo akhir bulan", rows: rows(saldo), format: "rp", total: "last", change: "up-good", footer: "Total semua akun" },
    { key: "masuk", label: "Uang masuk", rows: rows(masuk), format: "rp", total: "sum", footer: "Total masuk" },
    { key: "keluar", label: "Uang keluar", rows: rows(keluar), format: "rp", total: "sum", footer: "Total keluar" },
  ];
}

async function movementsUpTo(year: number): Promise<Map<number, Movement[]>> {
  const rows = await prisma.materialMovement.findMany({
    where: { date: { lte: new Date(`${monthEndOf(year, 12)}T00:00:00Z`) } },
    select: { id: true, materialId: true, type: true, date: true, qty: true, totalPrice: true, brand: true, supplier: true, note: true },
  });
  const out = new Map<number, Movement[]>();
  for (const r of rows) out.set(r.materialId, [...(out.get(r.materialId) ?? []), toMovement(r)]);
  return out;
}

export async function materialViews(year: number, months: number[]): Promise<YearView[]> {
  const [materials, moves] = await Promise.all([
    prisma.material.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, name: true, unit: true, archived: true, category: true } }),
    movementsUpTo(year),
  ]);
  const used = materials.filter((m) => moves.has(m.id) && (!m.archived || moves.get(m.id)!.some((mv) => mv.date.startsWith(String(year)))));
  const data = used.map((m) => ({ m, months: materialMonths(moves.get(m.id)!, year, months) }));
  const empty = "Belum ada pembelian atau opname bahan.";
  return [
    {
      key: "harga",
      label: "Harga beli",
      rows: data.map(({ m, months: r }) => ({ label: m.name, sub: `per ${m.unit}`, values: r.price, carried: r.carried })),
      format: "rp",
      total: "last",
      change: "up-bad",
      note: "Harga rata-rata pembelian tiap bulan. Angka pudar = bulan itu tidak beli, jadi memakai harga bulan sebelumnya.",
      empty,
    },
    {
      key: "stok",
      label: "Stok akhir bulan",
      rows: data.map(({ m, months: r }) => ({ label: m.name, sub: m.unit, values: r.stock })),
      format: "qty",
      total: "last",
      empty,
    },
  ];
}

export async function hppViews(year: number, months: number[]): Promise<YearView[]> {
  const [data, moves] = await Promise.all([loadHppData(), movementsUpTo(year)]);
  const recipes = new Map(data.recipes.map((r) => [r.flavorId, r]));
  const packaging = new Map(data.packaging.map((p) => [p.sizeId, p.items]));
  const flavors = data.flavors.filter((f) => recipes.has(f.id));
  const dough = new Map(flavors.map((f) => [f.id, emptySeries()]));
  const bySize = new Map(data.sizes.map((s) => [s.id, new Map(flavors.map((f) => [f.id, emptySeries()]))]));

  for (const m of months) {
    const mats = new Map(materialsAt(data.materials, moves, monthEndOf(year, m)).map((x) => [x.id, x]));
    for (const f of flavors) {
      const recipe = recipes.get(f.id)!;
      const d = doughCostPerKg(recipe, mats, byLast);
      if (d.missing.length === 0) dough.get(f.id)![m - 1] = d.cost;
      for (const s of data.sizes) {
        const c = productCost(recipe, packaging.get(s.id) ?? [], netKg(s), mats, byLast);
        if (c.ok) bySize.get(s.id)!.get(f.id)![m - 1] = c.hpp;
      }
    }
  }

  const note =
    "Resep yang sekarang dihitung dengan harga bahan terakhir di akhir tiap bulan, seperti menyalin sheet HPP tiap bulan. Kosong = harga bahan atau kemasan belum lengkap.";
  const empty = "Belum ada resep. Isi dulu di Resep & HPP.";
  const views: YearView[] = [
    {
      key: "adonan",
      label: "Adonan per kg",
      rows: flavors.map((f) => ({ label: f.name, values: dough.get(f.id)! })),
      format: "rp",
      total: "last",
      change: "up-bad",
      note,
      empty,
    },
  ];
  for (const s of data.sizes) {
    const rows = flavors
      .map((f) => ({ label: f.name, values: bySize.get(s.id)!.get(f.id)! }))
      .filter((r) => r.values.some((v) => v !== null));
    if (rows.length) views.push({ key: `ukuran-${s.id}`, label: s.label, rows, format: "rp", total: "last", change: "up-bad", note, empty });
  }
  return views;
}
