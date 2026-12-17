// The archive as "Rekap Tahunan" tables (one value per month). Pure.

import { emptySeries, onlyMonths, type Series, type YearRow, type YearView } from "@/lib/history";
import { COST_KEYS, COST_LABELS, type ArchiveRow } from "@/lib/archive/types";

const NOTE = "Dari arsip pembukuan lama: total per bulan seperti dicatat di spreadsheet, tanpa rincian nota, toko, atau rasa.";

const sum = (s: Series) => s.reduce<number>((t, v) => t + (v ?? 0), 0);
const anyValue = (s: Series) => s.some((v) => v !== null && v !== 0);

// One series per key: value(row) for each month of the year that has a row.
function seriesOf(rows: ArchiveRow[], value: (r: ArchiveRow) => number | undefined): Series {
  const s = emptySeries();
  for (const r of rows) {
    const v = value(r);
    if (v !== undefined) s[r.month - 1] = (s[r.month - 1] ?? 0) + v;
  }
  return s;
}

function keyedRows(rows: ArchiveRow[], months: number[], map: (r: ArchiveRow) => Record<string, number> | undefined): YearRow[] {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(map(r) ?? {})))];
  return keys
    .map((k) => ({ label: k, values: onlyMonths(seriesOf(rows, (r) => map(r)?.[k]), months) }))
    .filter((r) => anyValue(r.values))
    .sort((a, b) => sum(b.values) - sum(a.values) || a.label.localeCompare(b.label));
}

// Penjualan, biaya per kategori, total biaya, selisih.
export function archiveMoneyView(rows: ArchiveRow[], months: number[]): YearView {
  const sales = onlyMonths(seriesOf(rows, (r) => r.sales), months);
  const costRows: YearRow[] = COST_KEYS.map((k) => ({
    label: COST_LABELS[k],
    values: onlyMonths(seriesOf(rows, (r) => r.costs?.[k]), months),
  })).filter((r) => anyValue(r.values));
  const costs = onlyMonths(seriesOf(rows, (r) => (r.costs ? COST_KEYS.reduce((t, k) => t + (r.costs?.[k] ?? 0), 0) : undefined)), months);
  const diff = sales.map((v, i) => (v === null && costs[i] === null ? null : (v ?? 0) - (costs[i] ?? 0)));
  return {
    key: "arsip-uang",
    label: "Penjualan & biaya (Rp)",
    rows: [
      { label: "Penjualan", values: sales },
      ...costRows,
      { label: "Total biaya", values: costs },
      { label: "Selisih", sub: "penjualan − biaya, bukan laba bersih", values: diff },
    ],
    format: "rp",
    total: "sum",
    note: NOTE,
    empty: "Arsip tahun ini tidak punya angka penjualan atau biaya.",
  };
}

export function archiveSizesView(rows: ArchiveRow[], months: number[]): YearView {
  return {
    key: "arsip-ukuran",
    label: "Terjual per ukuran (pcs)",
    rows: keyedRows(rows, months, (r) => r.sizeQty),
    format: "qty",
    total: "sum",
    change: "up-good",
    footer: "Total",
    note: NOTE,
    empty: "Arsip tahun ini tidak punya jumlah terjual per ukuran.",
  };
}

export function archiveProductionView(rows: ArchiveRow[], months: number[]): YearView {
  const field = (label: string, sub: string, get: (r: ArchiveRow) => number | undefined): YearRow => ({
    label,
    sub,
    values: onlyMonths(seriesOf(rows, get), months),
  });
  const base = [
    field("Bahan baku", "kg", (r) => r.production?.materialKg),
    field("Resep", "kali", (r) => r.production?.batches),
    field("Hasil", "kg", (r) => r.production?.weightKg),
  ].filter((r) => anyValue(r.values));
  const bySize = keyedRows(rows, months, (r) => r.production?.bySize).map((r) => ({ ...r, sub: "hasil kemasan" }));
  return {
    key: "arsip-produksi",
    label: "Produksi",
    rows: [...base, ...bySize],
    format: "qty",
    total: "sum",
    note: NOTE,
    empty: "Arsip tahun ini tidak punya catatan produksi.",
  };
}

export function archiveViews(rows: ArchiveRow[], months: number[]): YearView[] {
  return [archiveMoneyView(rows, months), archiveSizesView(rows, months), archiveProductionView(rows, months)].filter(
    (v) => v.rows.some((r) => anyValue(r.values)),
  );
}
