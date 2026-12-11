"use client";

import { useEffect, useRef, useState } from "react";
import { FiDownload, FiSearch } from "react-icons/fi";
import { MONTH_NAMES } from "@/lib/months";
import { changeFromPrevious, type Series, type YearRow, type YearView } from "@/lib/history";

export type { YearRow, YearView };
import { inputClass } from "./MaterialForms";

const SHORT = MONTH_NAMES.map((m) => m.slice(0, 3));

function fmt(n: number, format: YearView["format"]): string {
  const abs = Math.abs(n);
  const s =
    format === "rp"
      ? Math.round(abs).toLocaleString("id-ID")
      : abs.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  return n < 0 ? `−${s}` : s;
}

function lastValue(values: Series, months: number[]): number | null {
  for (let i = months.length - 1; i >= 0; i--) {
    const v = values[months[i] - 1];
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

function totalOf(row: YearRow, view: YearView, months: number[]): number | null {
  if (view.total === "last") return lastValue(row.values, months);
  const vals = months.map((m) => row.values[m - 1]).filter((v): v is number => v !== null && v !== undefined);
  return vals.length ? vals.reduce((s, v) => s + v, 0) : null;
}

function csvOf(view: YearView, months: number[], year: number, rows: YearRow[]): string {
  const esc = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = ["", ...months.map((m) => `${SHORT[m - 1]} ${year}`), ...(view.total === "none" ? [] : [view.total === "sum" ? "Total" : "Terakhir"])];
  const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Math.round(v * 100) / 100));
  const lines = rows.map((r) => [esc(r.label), ...months.map((m) => num(r.values[m - 1])), ...(view.total === "none" ? [] : [num(totalOf(r, view, months))])].join(","));
  return [head.map(esc).join(","), ...lines].join("\n");
}

// A year at a glance: one row per item, one column per month, like keeping a
// copy of the sheet for every month side by side. Several views share one
// table and switch with chips.
export default function YearTable({
  views,
  months: started,
  year,
  title,
  filename,
}: {
  views: YearView[];
  months: number[]; // months that have started
  year: number;
  title: string;
  filename: string;
}) {
  const [key, setKey] = useState(views[0]?.key ?? "");
  const [query, setQuery] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const view = views.find((v) => v.key === key) ?? views[0];
  // Open at the latest month: that is what gets compared most.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // As far right as it goes, but never with the latest month under the
    // sticky first column.
    const sticky = el.querySelector<HTMLElement>("thead th")?.offsetWidth ?? 0;
    const latestCol = el.querySelector<HTMLElement>("thead th[data-latest]");
    let left = el.scrollWidth - el.clientWidth;
    if (latestCol && latestCol.offsetLeft - left < sticky) left = latestCol.offsetLeft - sticky;
    el.scrollLeft = Math.max(0, left);
  }, [view?.key]);
  if (!view) return null;

  // Leading months with nothing in them (e.g. before the books started) are left out.
  const hasData = (m: number) => view.rows.some((r) => {
    const v = r.values[m - 1];
    return v !== null && v !== undefined && v !== 0;
  });
  const firstWithData = started.findIndex(hasData);
  const months = firstWithData > 0 ? started.slice(firstWithData) : started;

  const q = query.trim().toLowerCase();
  const rows = view.rows.filter((r) => !q || r.label.toLowerCase().includes(q));
  const footer: YearRow | null = view.footer
    ? {
        label: view.footer,
        values: Array.from({ length: 12 }, (_, i) => {
          const vals = rows.map((r) => r.values[i]).filter((v): v is number => v !== null && v !== undefined);
          return vals.length ? vals.reduce((s, v) => s + v, 0) : null;
        }),
      }
    : null;
  const latest = months[months.length - 1];

  function download() {
    const blob = new Blob(["﻿" + csvOf(view, months, year, footer ? [...rows, footer] : rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}-${view.key}-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const cell = (row: YearRow, m: number, strong = false) => {
    const v = row.values[m - 1];
    if (v === null || v === undefined) return <span className="text-ink/25">-</span>;
    const dash = v === 0 && view.format === "rp" && view.total === "sum";
    const change = view.change && !dash ? changeFromPrevious(row.values, m - 1) : null;
    const carried = row.carried?.[m - 1];
    const up = change !== null && change > 0;
    const good = view.change === "up-good" ? up : !up;
    return (
      <>
        <span className={carried ? "text-ink/40" : strong ? "font-semibold text-ink" : "text-ink"} title={carried ? "Tidak ada pembelian bulan ini: harga bulan sebelumnya" : undefined}>
          {dash ? <span className="text-ink/25">-</span> : fmt(v, view.format)}
        </span>
        {change !== null && Math.abs(change) >= 0.01 && !carried && (
          <span className={`block text-[11px] ${good ? "text-olive" : "text-red-600"}`}>
            {up ? "▲" : "▼"} {Math.round(Math.abs(change) * 100)}%
          </span>
        )}
      </>
    );
  };

  return (
    <section className="rounded-2xl border border-brown/15 bg-cream">
      <div className="flex flex-wrap items-center gap-2 border-b border-brown/10 px-4 py-3">
        <h2 className="mr-auto font-semibold text-ink">{title}</h2>
        {view.rows.length > 12 && (
          <label className="relative w-full sm:w-56">
            <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden />
            <input type="search" autoComplete="off" suppressHydrationWarning value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari baris" aria-label="Cari baris" className={`${inputClass} !min-h-9 !py-1.5 pl-9 text-sm`} />
          </label>
        )}
        <button type="button" onClick={download} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-brown/20 px-3 text-sm text-ink/70 transition hover:bg-cream-soft">
          <FiDownload aria-hidden /> CSV
        </button>
      </div>

      {views.length > 1 && (
        <div className="flex flex-wrap gap-2 px-4 pt-3" role="group" aria-label="Tampilan">
          {views.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => setKey(v.key)}
              aria-pressed={v.key === view.key}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                v.key === view.key ? "border-ink bg-ink text-cream" : "border-brown/20 text-ink/70 hover:bg-cream-soft"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}
      {view.note && <p className="px-4 pt-2 text-xs text-ink/60">{view.note}</p>}

      {started.length === 0 || view.rows.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-ink/50">{view.empty ?? "Belum ada data tahun ini."}</p>
      ) : (
        <div ref={scroller} className="scrollbar-dark mt-3 overflow-x-auto">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="border-y border-brown/10 text-xs uppercase tracking-wide text-ink/50">
              <tr>
                <th scope="col" className="sticky left-0 z-10 min-w-32 bg-cream px-3 py-2.5 text-left font-medium sm:min-w-40 sm:px-4">
                  <span className="sr-only">Baris</span>
                </th>
                {months.map((m) => (
                  <th key={m} scope="col" data-latest={m === latest ? "" : undefined} className={`min-w-24 px-3 py-2.5 font-medium ${m === latest ? "bg-gold/10 text-ink/70" : ""}`}>
                    {SHORT[m - 1]}
                  </th>
                ))}
                {view.total !== "none" && (
                  <th scope="col" className="min-w-28 border-l border-brown/10 px-4 py-2.5 font-medium">
                    {view.total === "sum" ? `Total ${year}` : "Terakhir"}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const total = totalOf(r, view, months);
                return (
                  <tr key={r.label} className="border-b border-brown/5 hover:bg-cream-soft/60">
                    <th scope="row" className="sticky left-0 z-10 max-w-36 bg-cream px-3 py-2 text-left font-medium text-ink sm:max-w-56 sm:px-4">
                      <span className="block [overflow-wrap:anywhere]">{r.label}</span>
                      {r.sub && <span className="block text-xs font-normal text-ink/50">{r.sub}</span>}
                    </th>
                    {months.map((m) => (
                      <td key={m} className={`whitespace-nowrap px-3 py-2 align-top ${m === latest ? "bg-gold/10" : ""}`}>
                        {cell(r, m)}
                      </td>
                    ))}
                    {view.total !== "none" && (
                      <td className="whitespace-nowrap border-l border-brown/10 px-4 py-2 align-top font-semibold text-ink">
                        {total === null ? <span className="text-ink/25">-</span> : fmt(total, view.format)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            {footer && (
              <tfoot className="border-t border-brown/15">
                <tr>
                  <th scope="row" className="sticky left-0 z-10 bg-cream px-3 py-2.5 text-left font-semibold text-ink sm:px-4">
                    {footer.label}
                  </th>
                  {months.map((m) => (
                    <td key={m} className={`whitespace-nowrap px-3 py-2.5 align-top ${m === latest ? "bg-gold/10" : ""}`}>
                      {cell(footer, m, true)}
                    </td>
                  ))}
                  {view.total !== "none" && (
                    <td className="whitespace-nowrap border-l border-brown/10 px-4 py-2.5 align-top font-semibold text-ink">
                      {(() => {
                        const t = totalOf(footer, view, months);
                        return t === null ? "-" : fmt(t, view.format);
                      })()}
                    </td>
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      <p className="px-4 py-2.5 text-xs text-ink/50">
        {view.format === "rp" ? "Dalam Rupiah. " : ""}Kolom berwarna = bulan terakhir. Geser tabel ke samping untuk bulan lain.
      </p>
    </section>
  );
}
