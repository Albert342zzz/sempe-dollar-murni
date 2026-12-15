"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiPlus, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import type { StockMoveType, StockRow } from "@/lib/product-stock";
import { deleteStockMovement, saveStockEntry } from "@/app/admin/stock/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import StatCard from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import Spinner from "@/components/Spinner";

export type StockLine = {
  key: string;
  flavorId: string;
  sizeId: number;
  name: string;
  price: number;
  hpp: number | null;
  row: StockRow | null; // null: not tracked yet
};
export type StockHistory = { id: number; date: string; type: StockMoveType; qty: number; note: string; name: string };

const TYPE: Record<StockMoveType, { label: string; verb: string; hint: string }> = {
  MASUK: { label: "Barang masuk", verb: "masuk", hint: "Hasil produksi yang sudah dikemas dan siap jual." },
  RUSAK: { label: "Rusak / dipakai", verb: "rusak", hint: "Barang rusak, kedaluwarsa, sampel, atau dipakai sendiri." },
  OPNAME: {
    label: "Stok opname",
    verb: "opname",
    hint: "Hitungan stok di gudang pada awal hari itu. Kosongkan produk yang tidak dihitung. Untuk mulai mencatat, opname dulu semua produk.",
  },
};
const ORDER: StockMoveType[] = ["MASUK", "RUSAK", "OPNAME"];

const rp = (n: number) => formatRupiah(Math.round(n));
const num = (n: number) => n.toLocaleString("id-ID");
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

export default function StockBoard({
  flavors,
  sizes,
  lines,
  history,
  defaultDate,
  maxDate,
  year,
}: {
  flavors: { id: string; name: string }[];
  sizes: { id: number; label: string }[];
  lines: StockLine[];
  history: StockHistory[];
  defaultDate: string;
  maxDate: string | null;
  year: number;
}) {
  const router = useRouter();
  const [entry, setEntry] = useState<StockMoveType | null>(null);
  const [pending, start] = useTransition();

  const tracked = lines.filter((l) => l.row);
  const untracked = lines.length - tracked.length;
  const closing = (l: StockLine) => Math.max(0, l.row?.closing ?? 0);
  const totalQty = tracked.reduce((s, l) => s + closing(l), 0);
  const sellValue = tracked.reduce((s, l) => s + closing(l) * l.price, 0);
  const hppValue = tracked.reduce((s, l) => s + closing(l) * (l.hpp ?? 0), 0);
  const noHpp = tracked.filter((l) => l.hpp === null && closing(l) > 0).length;
  const negative = tracked.filter((l) => (l.row?.closing ?? 0) < 0);

  function remove(h: StockHistory) {
    if (!window.confirm(`Hapus ${TYPE[h.type].verb} ${h.name} (${num(h.qty)})?`)) return;
    start(async () => {
      try {
        const res = await deleteStockMovement(h.id);
        if (!res.ok) window.alert(res.error ?? "Gagal.");
        else router.refresh();
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Stok akhir bulan" value={`${num(totalQty)} pcs`} sub={`${tracked.length} produk dicatat`} />
        <StatCard label="Nilai (harga jual)" value={rp(sellValue)} />
        <StatCard label="Nilai (HPP)" value={rp(hppValue)} sub={noHpp ? `${noHpp} produk belum ada HPP` : "harga bahan rata-rata"} />
        <StatCard
          label="Stok minus"
          value={`${negative.length} produk`}
          sub={negative.length ? "terjual lebih banyak dari stok, cek opname" : "aman"}
          tone={negative.length ? "down" : undefined}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {ORDER.map((t) => (
          <button key={t} type="button" onClick={() => setEntry(t)} className={buttonClass({ variant: entry === t ? "primary" : "secondary" })}>
            <FiPlus /> {TYPE[t].label}
          </button>
        ))}
      </div>

      {entry && (
        <EntryForm
          key={entry}
          type={entry}
          flavors={flavors}
          sizes={sizes}
          lines={lines}
          defaultDate={defaultDate}
          maxDate={maxDate}
          year={year}
          onCancel={() => setEntry(null)}
          onDone={() => {
            setEntry(null);
            router.refresh();
          }}
        />
      )}

      {tracked.length === 0 ? (
        <div className="rounded-2xl border border-brown/15 bg-cream p-8 text-center text-sm text-ink/60">
          Belum ada stok yang dicatat. Mulai dengan <b>Stok opname</b>: hitung semua barang jadi di gudang.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-brown/15 bg-cream">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="text-left text-xs text-ink/60">
                <th className="px-4 py-2.5 font-medium">Produk</th>
                <th className="px-3 py-2.5 text-right font-medium">Awal</th>
                <th className="px-3 py-2.5 text-right font-medium">Masuk</th>
                <th className="px-3 py-2.5 text-right font-medium">Terjual</th>
                <th className="px-3 py-2.5 text-right font-medium">Rusak</th>
                <th className="px-3 py-2.5 text-right font-medium" title="Selisih hitungan opname dengan catatan">
                  Koreksi
                </th>
                <th className="px-3 py-2.5 text-right font-medium">Akhir</th>
                <th className="px-4 py-2.5 text-right font-medium">Nilai HPP</th>
              </tr>
            </thead>
            <tbody>
              {tracked.map((l) =>
                l.row && (
                  <tr key={l.key} className="border-t border-brown/10">
                    <td className="px-4 py-2">
                      <p className="font-medium text-ink">{l.name}</p>
                      <p className="text-xs text-ink/50">{l.row.lastOpname ? `opname ${shortDate(l.row.lastOpname)}` : "belum pernah opname"}</p>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{num(l.row.opening)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-olive">{l.row.masuk ? `+${num(l.row.masuk)}` : "-"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.row.sold ? `−${num(l.row.sold)}` : "-"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.row.rusak ? `−${num(l.row.rusak)}` : "-"}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${l.row.adjust ? "text-brown" : "text-ink/40"}`}>
                      {l.row.adjust ? `${l.row.adjust > 0 ? "+" : "−"}${num(Math.abs(l.row.adjust))}` : "-"}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold tabular-nums ${l.row.closing < 0 ? "text-red-600" : "text-ink"}`}>
                      {num(l.row.closing)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-ink/80">{l.hpp === null ? "-" : rp(closing(l) * l.hpp)}</td>
                  </tr>
                ),
              )}
              {untracked > 0 && (
                <tr className="border-t border-brown/10 text-ink/50">
                  <td colSpan={8} className="px-4 py-2 text-xs">
                    {untracked} produk lain belum dicatat. Isi lewat Stok opname atau Barang masuk.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {history.length > 0 && (
        <section className="rounded-2xl border border-brown/15 bg-cream p-4">
          <h2 className="mb-2 font-semibold text-ink">Catatan bulan ini</h2>
          <ul className="divide-y divide-brown/10 text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-2">
                <span className="w-16 shrink-0 text-ink/60">{shortDate(h.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-ink">{h.name}</span>
                  <span className="text-ink/60">
                    {" "}
                    · {TYPE[h.type].label.toLowerCase()} {num(h.qty)}
                    {h.note && ` · ${h.note}`}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => remove(h)}
                  aria-label={`Hapus catatan ${h.name}`}
                  className="rounded-lg p-2 text-ink/50 transition hover:bg-cream-soft hover:text-red-600"
                >
                  <FiTrash2 />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function EntryForm({
  type,
  flavors,
  sizes,
  lines,
  defaultDate,
  maxDate,
  year,
  onCancel,
  onDone,
}: {
  type: StockMoveType;
  flavors: { id: string; name: string }[];
  sizes: { id: number; label: string }[];
  lines: StockLine[];
  defaultDate: string;
  maxDate: string | null;
  year: number;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [date, setDate] = useState(defaultDate);
  const [note, setNote] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const filled = Object.entries(values).filter(([, v]) => v !== "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const items = filled.map(([k, v]) => {
      const [flavorId, sizeId] = k.split("|");
      return { flavorId, sizeId: Number(sizeId), qty: Number(v) };
    });
    start(async () => {
      try {
        const res = await saveStockEntry({ date, type, note, items });
        if (res.ok) onDone();
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-gold/40 bg-gold/10 p-4">
      <div>
        <h2 className="font-semibold text-ink">{TYPE[type].label}</h2>
        <p className="text-xs text-ink/60">{TYPE[type].hint}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[12rem_1fr]">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink/60">Tanggal</span>
          <DatePicker label="Tanggal" value={date} onChange={setDate} max={maxDate ?? undefined} minYear={year - 5} maxYear={year + 1} />
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-ink/60">Catatan</span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="text-left text-xs text-ink/60">
              <th className="py-1 pr-3 font-medium">Rasa</th>
              {sizes.map((s) => (
                <th key={s.id} className="px-1 py-1 font-medium">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flavors.map((f) => (
              <tr key={f.id} className="border-t border-brown/10">
                <td className="py-1.5 pr-3 font-medium text-ink">{f.name}</td>
                {sizes.map((s) => {
                  const k = `${f.id}|${s.id}`;
                  const now = byKey.get(k)?.row?.closing;
                  return (
                    <td key={s.id} className="px-1 py-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={values[k] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 7) }))}
                        placeholder={type === "OPNAME" && now != null ? `${num(now)}` : "0"}
                        aria-label={`${f.name} ${s.label}`}
                        className={`${inputClass} w-24 text-right tabular-nums`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {type === "OPNAME" && <p className="text-xs text-ink/60">Angka abu-abu = stok menurut catatan di akhir bulan ini.</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-ink/60">{filled.length} produk diisi</span>
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending || !filled.length} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}
