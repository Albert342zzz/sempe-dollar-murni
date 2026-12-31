"use client";

// "Riwayat Harga Jual": every save that changed a price, newest first. Tap a
// save for its products; pick a flavor to follow only that one.

import { useMemo, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import { buttonClass } from "@/components/Button";
import Select from "@/components/Select";
import { formatRupiah } from "@/lib/flavors";
import { formatDay } from "@/lib/materials";
import { emptyPrice, groupSaves, saveSummary, type PriceLogRow } from "@/lib/price-history";

const PAGE = 8;

export default function PriceHistory({ rows, flavors, limit }: { rows: PriceLogRow[]; flavors: { id: string; name: string }[]; limit: number }) {
  const [flavorId, setFlavorId] = useState("");
  const [shown, setShown] = useState(PAGE);
  const saves = useMemo(() => groupSaves(flavorId ? rows.filter((r) => r.flavorId === flavorId) : rows), [rows, flavorId]);

  return (
    <section className="mb-8 admin-card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Riwayat Harga Jual</h2>
          <p className="text-base text-ink/60 md:text-sm">Tercatat sendiri tiap kali harga diubah.</p>
        </div>
        {rows.length > 0 && (
          <div className="w-full sm:w-56">
            <Select
              label="Rasa"
              value={flavorId}
              onChange={(v) => {
                setFlavorId(v);
                setShown(PAGE);
              }}
              options={[{ value: "", label: "Semua rasa" }, ...flavors.map((f) => ({ value: f.id, label: f.name }))]}
            />
          </div>
        )}
      </div>

      {saves.length === 0 ? (
        <p className="rounded-xl bg-cream-soft px-4 py-6 text-center text-base text-ink/60 md:text-sm">
          {rows.length ? "Harga rasa ini belum pernah diubah." : "Belum ada perubahan harga sejak pencatatan dimulai."}
        </p>
      ) : (
        <ul className="divide-y divide-brown/10">
          {saves.slice(0, shown).map((s) => (
            <li key={s.key}>
              {/* A few changes are readable right away */}
              <details className="group" open={s.rows.length <= 3}>
                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold text-ink md:text-sm">{formatDay(s.date)}</span>
                    <span className="block text-base text-ink/70 [overflow-wrap:anywhere] md:text-sm">
                      {s.kind === "TOKO" ? `Harga khusus ${s.listName}` : s.listName}
                    </span>
                  </span>
                  <span className="max-w-[45%] text-right text-base text-ink md:text-sm">{saveSummary(s)}</span>
                  <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
                </summary>
                <ul className="mb-3 divide-y divide-brown/10 rounded-xl bg-cream-soft px-4">
                  {s.rows.map((r) => {
                    const change = r.oldPrice && r.newPrice !== null ? Math.round((r.newPrice / r.oldPrice - 1) * 100) : null;
                    return (
                      <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-base md:text-sm">
                        <span className="text-ink">
                          {r.flavorName} {r.sizeLabel}
                        </span>
                        <span className="text-ink/60 tabular-nums">
                          {r.oldPrice === null ? emptyPrice(r.kind) : formatRupiah(r.oldPrice)} →{" "}
                          <b className="text-ink">{r.newPrice === null ? emptyPrice(r.kind) : formatRupiah(r.newPrice)}</b>
                          {change !== null && change !== 0 && ` (${change > 0 ? "+" : "−"}${Math.abs(change)}%)`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
      {saves.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className={buttonClass({ variant: "secondary", className: "mt-3 max-md:w-full" })}>
          Lihat yang lebih lama
        </button>
      )}
      {rows.length >= limit && saves.length <= shown && (
        <p className="mt-3 text-sm text-ink/60">Yang tampil {limit.toLocaleString("id-ID")} perubahan terakhir.</p>
      )}
    </section>
  );
}
