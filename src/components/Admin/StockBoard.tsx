"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiChevronDown, FiChevronRight, FiPlus, FiRepeat, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import type { Ingredient, SizeInfo } from "@/lib/hpp";
import type { StockEntryType, StockRow } from "@/lib/product-stock";
import { deleteRepack, deleteStockMovement, saveStockEntry } from "@/app/admin/stock/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import LeftoverCard from "@/components/Admin/LeftoverCard";
import RepackForm from "@/components/Admin/RepackForm";
import type { StockMaterial } from "@/lib/production";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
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
// One line of "Catatan bulan ini". Rows of a production run are changed in
// Catat Produksi, not here.
export type StockHistory = { kind: "entry" | "production" | "repack"; id: number; date: string; name: string; text: string; note: string };

const TYPE: Record<StockEntryType, { label: string; hint: string }> = {
  MASUK: { label: "Barang masuk lain", hint: "Hasil produksi tidak perlu diisi di sini: sudah masuk sendiri dari Catat Produksi." },
  RUSAK: { label: "Rusak / dipakai", hint: "Barang rusak, kedaluwarsa, sampel, atau dipakai sendiri." },
  OPNAME: {
    label: "Stok opname",
    hint: "Hitungan stok di gudang pada awal hari itu. Kosongkan produk yang tidak dihitung. Untuk mulai mencatat, opname dulu semua produk.",
  },
};
const ORDER: StockEntryType[] = ["MASUK", "RUSAK", "OPNAME"];

const rp = (n: number) => formatRupiah(Math.round(n));
const num = (n: number) => n.toLocaleString("id-ID");
const signed = (n: number) => `${n > 0 ? "+" : "−"}${num(Math.abs(n))}`;
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

export default function StockBoard({
  flavors,
  sizes,
  lines,
  history,
  leftover,
  packaging,
  materials,
  defaultDate,
  maxDate,
  year,
}: {
  flavors: { id: string; name: string }[];
  sizes: SizeInfo[];
  lines: StockLine[];
  history: StockHistory[];
  leftover: Record<string, number>; // flavorId -> kg kept now
  packaging: { sizeId: number; items: Ingredient[] }[]; // for one package
  materials: StockMaterial[]; // the packaging materials
  defaultDate: string;
  maxDate: string | null;
  year: number;
}) {
  const router = useRouter();
  const [entry, setEntry] = useState<StockEntryType | "KEMAS" | null>(null);
  const [packFlavor, setPackFlavor] = useState<string>();
  const formRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const removing = pending ? removingId : null;

  const tracked = lines.filter((l) => l.row);
  const untracked = lines.length - tracked.length;
  const closing = (l: StockLine) => Math.max(0, l.row?.closing ?? 0);
  const totalQty = tracked.reduce((s, l) => s + closing(l), 0);
  const sellValue = tracked.reduce((s, l) => s + closing(l) * l.price, 0);
  const hppValue = tracked.reduce((s, l) => s + closing(l) * (l.hpp ?? 0), 0);
  const noHpp = tracked.filter((l) => l.hpp === null && closing(l) > 0).length;
  const negative = tracked.filter((l) => (l.row?.closing ?? 0) < 0);

  function remove(h: StockHistory) {
    if (!window.confirm(`Hapus catatan ${h.name}: ${h.text}?`)) return;
    setRemovingId(`${h.kind}-${h.id}`);
    start(async () => {
      try {
        const res = await (h.kind === "repack" ? deleteRepack(h.id) : deleteStockMovement(h.id));
        if (!res.ok) window.alert(res.error ?? "Gagal.");
        else router.refresh();
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  const openRepack = (flavorId?: string) => {
    setPackFlavor(flavorId);
    setEntry("KEMAS");
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const close = () => setEntry(null);
  const done = () => {
    setEntry(null);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <StatGrid className="md:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Stok akhir bulan" value={`${num(totalQty)} pcs`} sub={`${tracked.length} produk dicatat`} />
        <StatCard label="Nilai (harga jual)" value={rp(sellValue)} />
        <StatCard label="Nilai (HPP)" value={rp(hppValue)} sub={noHpp ? `${noHpp} produk belum ada HPP` : "harga bahan rata-rata"} />
        <StatCard
          label="Stok minus"
          value={`${negative.length} produk`}
          sub={negative.length ? "terjual lebih banyak dari stok, cek opname" : "aman"}
          tone={negative.length ? "down" : undefined}
        />
      </StatGrid>

      <div className="grid gap-2 md:flex md:flex-wrap">
        <button type="button" onClick={() => openRepack()} className={buttonClass()}>
          <FiRepeat /> Ubah kemasan
        </button>
        {ORDER.map((t) => (
          <button key={t} type="button" onClick={() => setEntry(t)} className={buttonClass({ variant: entry === t ? "primary" : "secondary" })}>
            <FiPlus /> {TYPE[t].label}
          </button>
        ))}
      </div>

      <div ref={formRef} className="scroll-mt-20 empty:hidden">
      {entry === "KEMAS" && (
        <RepackForm
          key={packFlavor ?? ""}
          flavors={flavors}
          sizes={sizes}
          stock={new Map(lines.map((l) => [l.key, l.row?.closing ?? 0]))}
          leftover={leftover}
          packaging={packaging}
          materials={materials}
          firstFlavor={packFlavor}
          defaultDate={defaultDate}
          maxDate={maxDate}
          year={year}
          onCancel={close}
          onDone={done}
        />
      )}
      {entry && entry !== "KEMAS" && (
        <EntryForm
          key={entry}
          type={entry}
          flavors={flavors}
          sizes={sizes}
          lines={lines}
          defaultDate={defaultDate}
          maxDate={maxDate}
          year={year}
          onCancel={close}
          onDone={done}
        />
      )}
      </div>

      <LeftoverCard flavors={flavors} leftover={leftover} onPack={openRepack} onDone={() => router.refresh()} />

      {tracked.length === 0 ? (
        <div className="admin-card p-8 text-center text-sm text-ink/60">
          Belum ada stok yang dicatat. Mulai dengan <b>Stok opname</b>: hitung semua barang jadi di gudang.
        </div>
      ) : (
        <>
        {/* Phones: product and what is left; tap for how it got there */}
        <div className="admin-card divide-y divide-brown/10 md:hidden">
          {tracked.map((l) =>
            l.row && (
              <details key={l.key} className="group">
                <summary className="flex min-h-16 list-none items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold text-ink">{l.name}</span>
                    <span className="block text-sm text-ink/60">{l.row.lastOpname ? `dihitung ${shortDate(l.row.lastOpname)}` : "belum pernah dihitung"}</span>
                  </span>
                  <span className={`text-lg font-semibold tabular-nums ${l.row.closing < 0 ? "text-red-600" : "text-ink"}`}>{num(l.row.closing)}</span>
                  <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
                </summary>
                <dl className="space-y-1 border-t border-brown/10 bg-cream/40 px-4 py-3 text-base">
                  {[
                    ["Stok awal", num(l.row.opening)],
                    ["Barang masuk", `+${num(l.row.masuk)}`],
                    ["Terjual", `−${num(l.row.sold)}`],
                    ["Rusak", `−${num(l.row.rusak)}`],
                    ...(l.row.repack ? [["Ubah kemasan", signed(l.row.repack)]] : []),
                    ...(l.row.adjust ? [["Koreksi opname", signed(l.row.adjust)]] : []),
                    ["Nilai HPP", l.hpp === null ? "-" : rp(closing(l) * l.hpp)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-ink/60">{label}</dt>
                      <dd className="font-medium tabular-nums text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            ),
          )}
          {untracked > 0 && <p className="px-4 py-3 text-sm text-ink/60">{untracked} produk lain belum dicatat.</p>}
        </div>
        <div className="hidden overflow-x-auto admin-card md:block">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="text-left text-xs text-ink/60">
                <th className="px-4 py-2.5 font-medium">Produk</th>
                <th className="px-3 py-2.5 text-right font-medium">Awal</th>
                <th className="px-3 py-2.5 text-right font-medium">Masuk</th>
                <th className="px-3 py-2.5 text-right font-medium">Terjual</th>
                <th className="px-3 py-2.5 text-right font-medium">Rusak</th>
                <th className="px-3 py-2.5 text-right font-medium" title="Dikemas ulang dari atau ke ukuran lain">
                  Ubah kemasan
                </th>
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
                    <td className="px-3 py-2 text-right tabular-nums">{l.row.repack ? signed(l.row.repack) : "-"}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${l.row.adjust ? "text-brown" : "text-ink/40"}`}>
                      {l.row.adjust ? signed(l.row.adjust) : "-"}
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
                  <td colSpan={9} className="px-4 py-2 text-xs">
                    {untracked} produk lain belum dicatat. Isi lewat Stok opname atau Catat Produksi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </>
      )}

      {history.length > 0 && (
        <section className="admin-card p-4">
          <h2 className="mb-2 font-semibold text-ink">Catatan bulan ini</h2>
          <ul className="divide-y divide-brown/10 text-sm">
            {history.map((h) => (
              <li key={`${h.kind}-${h.id}`} className="flex items-center gap-3 py-2">
                <span className="w-16 shrink-0 text-ink/60">{shortDate(h.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-ink">{h.name}</span>
                  <span className="text-ink/60">
                    {" "}
                    · {h.text}
                    {h.note && ` · ${h.note}`}
                  </span>
                </span>
                {h.kind === "production" ? (
                  <Link href={`/admin/production-log?m=${h.date.slice(0, 7)}`} aria-label={`Buka produksi ${h.name}`} className="rounded-lg p-2 tap text-ink/50 transition hover:bg-cream-soft hover:text-terracotta">
                    <FiChevronRight />
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => remove(h)}
                    aria-label={`Hapus catatan ${h.name}`}
                    className="rounded-lg p-2 tap text-ink/50 transition hover:bg-cream-soft hover:text-red-600"
                  >
                    {removing === `${h.kind}-${h.id}` ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
                  </button>
                )}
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
  type: StockEntryType;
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
  const request = useRequestKey();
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
        const res = await saveStockEntry({ date, type, note, items, requestKey: request.key() });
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
      {/* Phones: open a flavor, then one row per size */}
      <div className="admin-card divide-y divide-brown/10 md:hidden">
        {flavors.map((f) => {
          const count = sizes.filter((s) => values[`${f.id}|${s.id}`]).length;
          return (
            <details key={f.id} className="group">
              <summary className="flex min-h-14 list-none items-center gap-3 px-4 py-2">
                <span className="flex-1 text-base font-semibold text-ink">{f.name}</span>
                {count > 0 && <span className="text-sm font-medium text-olive">{count} diisi</span>}
                <FiChevronDown className="text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
              </summary>
              <div className="space-y-2 border-t border-brown/10 px-4 py-3">
                {sizes.map((s) => {
                  const k = `${f.id}|${s.id}`;
                  const now = byKey.get(k)?.row?.closing;
                  return (
                    <label key={s.id} className="flex items-center justify-between gap-3">
                      <span className="text-base text-ink">{s.label}</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={values[k] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 7) }))}
                        placeholder={type === "OPNAME" && now != null ? `${num(now)}` : "0"}
                        className={`${inputClass} max-w-32 text-right tabular-nums`}
                      />
                    </label>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
      <div className="hidden overflow-x-auto md:block">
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
