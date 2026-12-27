// The Kas month by month, for Rekap Tahunan and the Google Sheets copy.

import { IN_SOURCES, kasPeriod, OUT_SOURCES, SOURCE_LABEL, type Flow, type FlowSource, type KasOpening } from "@/lib/kas";
import { emptySeries, monthEndOf, monthStartOf, type YearRow, type YearView } from "@/lib/history";

export function kasViews(opening: KasOpening, flows: Flow[], year: number, months: number[]): YearView[] {
  const kas = emptySeries();
  const by = new Map<FlowSource, YearRow>([...IN_SOURCES, ...OUT_SOURCES].map((s) => [s, { label: SOURCE_LABEL[s], values: emptySeries() }]));
  for (const m of months) {
    const p = kasPeriod(opening, flows, monthStartOf(year, m), monthEndOf(year, m));
    if (p.end === null) continue; // before the opening balance
    kas[m - 1] = p.end;
    for (const [source, row] of by) row.values[m - 1] = p.bySource[source];
  }
  // Sources never used this year are left out.
  const rows = (sources: readonly FlowSource[]) => sources.map((s) => by.get(s)!).filter((r) => r.values.some((v) => v));
  return [
    { key: "saldo", label: "Kas akhir bulan", rows: [{ label: "Kas", values: kas }], format: "rp", total: "last", change: "up-good" },
    { key: "masuk", label: "Uang masuk", rows: rows(IN_SOURCES), format: "rp", total: "sum", footer: "Total masuk" },
    { key: "keluar", label: "Uang keluar", rows: rows(OUT_SOURCES), format: "rp", total: "sum", footer: "Total keluar" },
  ];
}
