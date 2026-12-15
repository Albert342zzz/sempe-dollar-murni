"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  FiArchive,
  FiEdit2,
  FiEye,
  FiLayers,
  FiPlus,
  FiRotateCcw,
  FiSearch,
  FiShoppingCart,
  FiTrash2,
} from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { deleteMaterial, setMaterialArchived } from "@/app/admin/materials/actions";
import { formatDay, formatPacks, formatQty, packOf, type MaterialStatus } from "@/lib/materials";
import { MaterialModal, MovementModal, StatusBadge, type MaterialInfo } from "./MaterialForms";
import { buttonClass } from "@/components/Button";

export type MaterialRow = MaterialInfo & {
  stock: number;
  avgPrice: number | null;
  status: MaterialStatus;
  lastBrand: string | null;
  lastPurchase: string | null;
  hasHistory: boolean;
};

const FILTERS = [
  { key: "ALL", label: "Semua" },
  { key: "BAHAN", label: "Bahan" },
  { key: "KEMASAN", label: "Kemasan" },
  { key: "LOW", label: "Perlu Dibeli" },
  { key: "ARCHIVED", label: "Arsip" },
] as const;

type Filter = (typeof FILTERS)[number]["key"];

function matches(r: MaterialRow, filter: Filter) {
  if (filter === "ARCHIVED") return r.archived;
  if (r.archived) return false;
  if (filter === "LOW") return r.status !== "AMAN";
  return filter === "ALL" || r.category === filter;
}

export default function MaterialList({
  rows,
  today,
}: {
  rows: MaterialRow[];
  today: string;
}) {
  const [modal, setModal] = useState<"add" | "buy" | null>(null);
  const [editing, setEditing] = useState<MaterialRow | null>(null);
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      matches(r, filter) &&
      (!q ||
        r.name.toLowerCase().includes(q) ||
        r.lastBrand?.toLowerCase().includes(q))
  );
  const active = rows.filter((r) => !r.archived);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      try {
        const res = await action();
        if (!res.ok) window.alert(res.error ?? "Gagal.");
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  // Materials with stock history can't be deleted, only archived (or restored).
  function remove(r: MaterialRow) {
    if (r.archived) {
      if (window.confirm(`Aktifkan lagi "${r.name}"?`)) {
        run(() => setMaterialArchived(r.id, false));
      }
      return;
    }
    if (r.hasHistory) {
      const msg = `"${r.name}" sudah punya riwayat stok, jadi tidak bisa dihapus. Arsipkan saja?`;
      if (window.confirm(msg)) run(() => setMaterialArchived(r.id, true));
      return;
    }
    if (window.confirm(`Hapus "${r.name}"?`)) run(() => deleteMaterial(r.id));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setModal("add")} className={buttonClass()}>
          <FiPlus /> Tambah Bahan
        </button>
        <button
          onClick={() => setModal("buy")}
          disabled={active.length === 0}
          className={buttonClass({ variant: "secondary" })}
        >
          <FiShoppingCart /> Catat Pembelian
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari bahan atau merek"
            aria-label="Cari bahan atau merek"
            className="w-full rounded-lg border border-brown/20 bg-cream py-2 pl-9 pr-3 text-sm text-ink outline-none transition focus:border-terracotta"
          />
        </div>
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs transition ${
              filter === f.key
                ? "border-terracotta bg-terracotta text-white"
                : "border-brown/20 text-ink/70 hover:bg-cream"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-brown/15 bg-cream p-10 text-center text-sm text-ink/50">
          <FiLayers className="mx-auto mb-3 text-3xl text-brown/40" />
          {rows.length === 0
            ? "Belum ada bahan. Mulai dengan Tambah Bahan."
            : "Tidak ada bahan yang cocok."}
        </div>
      ) : (
        <>
        {/* Phones: one card per material */}
        <ul className="space-y-2 md:hidden">
          {visible.map((r) => (
            <li key={r.id}>
              <Link
                href={`/admin/materials/${r.id}`}
                className="block rounded-2xl border border-brown/15 bg-cream p-4 transition active:bg-cream-soft"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{r.name}</p>
                    <p className="text-xs text-ink/50">
                      {r.category === "BAHAN" ? "Bahan" : "Kemasan"}
                      {r.lastBrand && ` · ${r.lastBrand}`}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="mt-3 flex items-end justify-between gap-3 text-sm">
                  <div>
                    <p className="text-lg font-semibold tabular-nums text-ink">
                      {formatQty(r.stock)} {r.unit}
                    </p>
                    {formatPacks(r.stock, r.unit, packOf(r)) && (
                      <p className="text-xs font-medium text-brown">{formatPacks(r.stock, r.unit, packOf(r))}</p>
                    )}
                    <p className="text-xs text-ink/50">
                      Minimum {formatQty(r.minStock)} {r.unit}
                    </p>
                  </div>
                  <div className="text-right text-xs text-ink/60">
                    <p className="tabular-nums">
                      {r.avgPrice === null
                        ? "Belum ada harga"
                        : `${formatRupiah(Math.round(r.avgPrice))}/${r.unit}`}
                    </p>
                    {r.lastPurchase && <p>Beli {formatDay(r.lastPurchase)}</p>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        <div className="hidden overflow-x-auto rounded-2xl border border-brown/15 bg-cream md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
              <tr>
                <th className="px-4 py-3 font-medium">Bahan</th>
                <th className="px-4 py-3 font-medium">Merek Terakhir</th>
                <th className="px-4 py-3 text-right font-medium">Sisa</th>
                <th className="px-4 py-3 text-right font-medium">Minimum</th>
                <th className="px-4 py-3 text-right font-medium">Harga Rata-rata</th>
                <th className="px-4 py-3 font-medium">Beli Terakhir</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.id}
                  className="border-b border-brown/5 transition last:border-0 hover:bg-cream-soft"
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{r.name}</p>
                    <p className="text-xs text-ink/50">
                      {r.category === "BAHAN" ? "Bahan" : "Kemasan"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-ink/70">{r.lastBrand ?? "-"}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                    {formatQty(r.stock)} {r.unit}
                    {formatPacks(r.stock, r.unit, packOf(r)) && (
                      <span className="block text-xs font-normal text-brown">{formatPacks(r.stock, r.unit, packOf(r))}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink/60">
                    {formatQty(r.minStock)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink/70">
                    {r.avgPrice === null
                      ? "-"
                      : `${formatRupiah(Math.round(r.avgPrice))}/${r.unit}`}
                  </td>
                  <td className="px-4 py-3 text-ink/70">
                    {r.lastPurchase ? formatDay(r.lastPurchase) : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="whitespace-nowrap px-2 py-3 text-right">
                    <Link
                      href={`/admin/materials/${r.id}`}
                      aria-label={`Lihat detail & riwayat ${r.name}`}
                      title="Detail & riwayat stok"
                      className="inline-flex rounded-lg p-2 text-ink/50 transition hover:bg-cream-soft hover:text-ink"
                    >
                      <FiEye />
                    </Link>
                    <button
                      onClick={() => setEditing(r)}
                      disabled={pending}
                      aria-label={`Edit ${r.name}`}
                      title="Edit"
                      className="inline-flex cursor-pointer rounded-lg p-2 text-ink/50 transition hover:bg-cream-soft hover:text-ink disabled:opacity-50"
                    >
                      <FiEdit2 />
                    </button>
                    <button
                      onClick={() => remove(r)}
                      disabled={pending}
                      aria-label={
                        r.archived
                          ? `Aktifkan ${r.name}`
                          : r.hasHistory
                            ? `Arsipkan ${r.name}`
                            : `Hapus ${r.name}`
                      }
                      title={r.archived ? "Aktifkan" : r.hasHistory ? "Arsipkan" : "Hapus"}
                      className={`inline-flex cursor-pointer rounded-lg p-2 text-ink/50 transition disabled:opacity-50 ${
                        r.archived || r.hasHistory
                          ? "hover:bg-cream-soft hover:text-ink"
                          : "hover:bg-red-50 hover:text-red-500"
                      }`}
                    >
                      {r.archived ? <FiRotateCcw /> : r.hasHistory ? <FiArchive /> : <FiTrash2 />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {modal === "add" && <MaterialModal onClose={() => setModal(null)} />}
      {editing && (
        <MaterialModal
          material={editing}
          unitLocked={editing.hasHistory}
          onClose={() => setEditing(null)}
        />
      )}
      {modal === "buy" && (
        <MovementModal
          type="BELI"
          materials={active}
          today={today}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
