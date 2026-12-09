import Link from "next/link";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import { MONTH_NAMES } from "@/lib/months";
import { maxEntryDate, monthRange, shiftMonth } from "@/lib/sales-month";
import { todayWib, toMovement, type Movement } from "@/lib/materials";
import { loadHppData } from "@/lib/hpp-data";
import { hppTable } from "@/lib/hpp";
import { stockValue } from "@/lib/product-stock";
import { loadStockLedger } from "@/lib/product-stock-data";
import { materialValueAt, monthResult, type CostLine, type MonthResult } from "@/lib/profit";
import StatCard from "@/components/Admin/StatCard";

export const dynamic = "force-dynamic";

const ADJUSTMENT = "Penyesuaian saldo";
const first = (year: number, month: number) => monthRange({ year, month }).first;

export default async function ProfitPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  // null while future entry is allowed (testing): then every month shows.
  const limit = maxEntryDate();
  const thisYear = Number(todayWib().slice(0, 4));
  const asked = Number((await searchParams).y);
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= 2100 ? asked : thisYear;
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year + 1, 0, 1));
  const months = Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => !limit || first(year, m) <= limit);

  const [reports, categories, spent, purchases, txs, movements, hppData, ledger] = await Promise.all([
    prisma.salesReport.findMany({ where: { periodYear: year }, select: { periodMonth: true, totalAmount: true } }),
    prisma.expenseCategory.findMany({ select: { id: true, name: true, group: true, sortOrder: true } }),
    prisma.$queryRaw<{ month: number; categoryId: number; amount: bigint }[]>`
      SELECT EXTRACT(MONTH FROM "date")::int AS "month", "categoryId", SUM("amount")::bigint AS "amount"
      FROM "Expense" WHERE "date" >= ${from} AND "date" < ${to} GROUP BY 1, 2`,
    prisma.$queryRaw<{ month: number; amount: bigint }[]>`
      SELECT EXTRACT(MONTH FROM "date")::int AS "month", SUM("totalPrice")::bigint AS "amount"
      FROM "MaterialMovement"
      WHERE "type" = 'BELI' AND "totalPrice" IS NOT NULL AND "date" >= ${from} AND "date" < ${to}
      GROUP BY 1`,
    prisma.$queryRaw<{ month: number; type: "MASUK" | "KELUAR"; amount: bigint }[]>`
      SELECT EXTRACT(MONTH FROM "date")::int AS "month", "type", SUM("amount")::bigint AS "amount"
      FROM "CashTransaction"
      WHERE "type" IN ('MASUK', 'KELUAR') AND "label" <> ${ADJUSTMENT} AND "date" >= ${from} AND "date" < ${to}
      GROUP BY 1, 2`,
    prisma.materialMovement.findMany({
      where: { date: { lte: to } },
      select: { id: true, materialId: true, type: true, date: true, qty: true, totalPrice: true, brand: true, supplier: true, note: true },
    }),
    loadHppData(),
    loadStockLedger(first(year + 1, 1)),
  ]);

  // Valuations at each month boundary.
  const byMaterial = new Map<number, Movement[]>();
  for (const m of movements) byMaterial.set(m.materialId, [...(byMaterial.get(m.materialId) ?? []), toMovement(m)]);
  const materialLists = [...byMaterial.values()];
  const hpp = hppTable(hppData);
  // Start of each month, then the start of the month after the last one.
  const boundaries = months.length
    ? [...months.map((m) => first(year, m)), monthRange(shiftMonth({ year, month: months[months.length - 1] }, 1)).first]
    : [];
  const material = new Map(boundaries.map((d) => [d, materialValueAt(materialLists, d)]));
  const goods = new Map(boundaries.map((d) => [d, stockValue(ledger.moves, ledger.sales, d, (k) => hpp.get(k))]));

  const sortedCats = [...categories].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const lines = (month: number, group: "USAHA" | "RUMAH"): CostLine[] =>
    sortedCats
      .filter((c) => c.group === group)
      .map((c) => ({
        label: c.name,
        amount: spent.filter((s) => s.month === month && s.categoryId === c.id).reduce((t, s) => t + Number(s.amount), 0),
      }));

  const results: MonthResult[] = months.map((m, i) =>
    monthResult({
      month: m,
      sales: reports.filter((r) => r.periodMonth === m).reduce((s, r) => s + r.totalAmount, 0),
      business: [
        { label: "Belanja bahan (stok)", amount: purchases.filter((p) => p.month === m).reduce((s, p) => s + Number(p.amount), 0) },
        ...lines(m, "USAHA"),
      ],
      household: lines(m, "RUMAH"),
      otherIn: txs.filter((t) => t.month === m && t.type === "MASUK").reduce((s, t) => s + Number(t.amount), 0),
      otherOut: txs.filter((t) => t.month === m && t.type === "KELUAR").reduce((s, t) => s + Number(t.amount), 0),
      materialOpen: material.get(boundaries[i])!.value,
      materialClose: material.get(boundaries[i + 1])!.value,
      goodsOpen: Math.round(goods.get(boundaries[i])!.value),
      goodsClose: Math.round(goods.get(boundaries[i + 1])!.value),
    }),
  );

  const total = (pick: (r: MonthResult) => number) => results.reduce((s, r) => s + pick(r), 0);
  const sales = total((r) => r.sales);
  const operating = total((r) => r.operating);
  const net = total((r) => r.net);
  const lastBoundary = boundaries[boundaries.length - 1];
  const unvalued = (lastBoundary && material.get(lastBoundary)?.unvalued) || 0;
  const goodsUnvalued = (lastBoundary && goods.get(lastBoundary)?.unvalued) || 0;

  type Row = { label: string; pick: (r: MonthResult) => number; tone?: "head" | "sub" | "total"; hideZero?: boolean };
  const businessLabels = results[0]?.business.map((l) => l.label) ?? [];
  const householdLabels = results[0]?.household.map((l) => l.label) ?? [];
  const lineOf = (key: "business" | "household", label: string) => (r: MonthResult) => r[key].find((l) => l.label === label)?.amount ?? 0;
  const allRows: Row[] = [
    { label: "Penjualan", pick: (r) => r.sales, tone: "head" },
    { label: "Biaya usaha", pick: (r) => -r.businessTotal, tone: "head" },
    ...businessLabels.map((l) => ({ label: l, pick: (r: MonthResult) => -lineOf("business", l)(r), tone: "sub" as const, hideZero: true })),
    { label: "Perubahan stok bahan", pick: (r) => r.materialClose - r.materialOpen, tone: "sub" },
    { label: "Perubahan stok barang jadi", pick: (r) => r.goodsClose - r.goodsOpen, tone: "sub" },
    { label: "Laba usaha", pick: (r) => r.operating, tone: "total" },
    { label: "Pemasukan lain", pick: (r) => r.otherIn, tone: "sub", hideZero: true },
    { label: "Pengeluaran lain", pick: (r) => -r.otherOut, tone: "sub", hideZero: true },
    { label: "Rumah tangga", pick: (r) => -r.householdTotal, tone: "head" },
    ...householdLabels.map((l) => ({ label: l, pick: (r: MonthResult) => -lineOf("household", l)(r), tone: "sub" as const, hideZero: true })),
    { label: "Sisa", pick: (r) => r.net, tone: "total" },
  ];
  const rows = allRows.filter((row) => !row.hideZero || results.some((r) => row.pick(r) !== 0));

  const cell = (n: number) => (n === 0 ? "-" : `${n < 0 ? "−" : ""}${formatRupiah(Math.abs(n)).replace("Rp", "").trim()}`);
  const yearLink = "rounded-lg p-2 text-ink/60 transition hover:bg-cream hover:text-ink";

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Laba Rugi</h1>
          <p className="text-sm text-ink/60">
            Laba usaha = penjualan − biaya usaha + perubahan nilai stok. Sisa = laba usaha + pemasukan lain − pengeluaran lain − rumah tangga.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Link href={`/admin/profit?y=${year - 1}`} aria-label="Tahun sebelumnya" className={yearLink}>
            <FiChevronLeft />
          </Link>
          <span className="min-w-20 text-center font-medium text-ink">{year}</span>
          {!limit || year < thisYear ? (
            <Link href={`/admin/profit?y=${year + 1}`} aria-label="Tahun berikutnya" className={yearLink}>
              <FiChevronRight />
            </Link>
          ) : (
            <span className="p-2 text-ink/20" aria-hidden>
              <FiChevronRight />
            </span>
          )}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Penjualan ${year}`} value={formatRupiah(sales)} />
        <StatCard label="Laba usaha" value={formatRupiah(operating)} sub={sales ? `${Math.round((operating / sales) * 100)}% dari penjualan` : undefined} tone={operating < 0 ? "down" : "up"} />
        <StatCard label="Rumah tangga" value={formatRupiah(total((r) => r.householdTotal))} />
        <StatCard label="Sisa" value={formatRupiah(net)} tone={net < 0 ? "down" : "up"} />
      </div>

      {results.length === 0 ? (
        <div className="rounded-2xl border border-brown/15 bg-cream p-8 text-center text-sm text-ink/60">Belum ada bulan yang berjalan di {year}.</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-brown/15 bg-cream">
          <table className="w-max min-w-full text-sm">
            <thead>
              <tr className="text-xs text-ink/60">
                <th className="sticky left-0 z-10 bg-cream px-4 py-2.5 text-left font-medium">Rp</th>
                {results.map((r) => (
                  <th key={r.month} className="px-3 py-2.5 text-right font-medium">
                    {MONTH_NAMES[r.month - 1].slice(0, 3)}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const values = results.map(row.pick);
                const sum = values.reduce((s, v) => s + v, 0);
                const strong = row.tone === "total" || row.tone === "head";
                return (
                  <tr key={row.label} className={`border-t border-brown/10 ${row.tone === "total" ? "bg-cream-soft/70" : ""}`}>
                    <th
                      className={`sticky left-0 z-10 px-4 py-2 text-left ${row.tone === "total" ? "bg-cream-soft" : "bg-cream"} ${
                        row.tone === "sub" ? "pl-8 font-normal text-ink/70" : "font-semibold text-ink"
                      }`}
                    >
                      {row.label}
                    </th>
                    {values.map((v, i) => (
                      <td
                        key={i}
                        className={`px-3 py-2 text-right tabular-nums ${strong ? "font-semibold" : "text-ink/80"} ${row.tone === "total" && v < 0 ? "text-red-600" : ""}`}
                      >
                        {cell(v)}
                      </td>
                    ))}
                    <td className={`px-4 py-2 text-right tabular-nums ${strong ? "font-semibold" : "text-ink/80"} ${row.tone === "total" && sum < 0 ? "text-red-600" : ""}`}>
                      {cell(sum)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 space-y-1 text-xs text-ink/60">
        <p>
          Nilai stok bahan pakai harga rata-rata saat itu; stok barang jadi pakai HPP sekarang. Supaya bulan pertama tidak terdistorsi, opname bahan dan
          barang jadi pada tanggal 1.
        </p>
        {(unvalued > 0 || goodsUnvalued > 0) && (
          <p className="text-brown">
            {unvalued > 0 && `${unvalued} bahan belum punya harga. `}
            {goodsUnvalued > 0 && `${goodsUnvalued.toLocaleString("id-ID")} pcs barang jadi belum punya HPP (resep/kemasan belum lengkap). `}
            Nilainya belum ikut dihitung.
          </p>
        )}
        <p>&quot;Penyesuaian saldo&quot; dan transfer di Kas &amp; Bank tidak masuk laba rugi.</p>
      </div>
    </div>
  );
}
