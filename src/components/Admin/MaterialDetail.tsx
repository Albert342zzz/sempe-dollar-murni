"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FiArchive,
  FiClipboard,
  FiEdit2,
  FiMinusCircle,
  FiRotateCcw,
  FiShoppingCart,
  FiTrash2,
} from "react-icons/fi";
import {
  deleteMaterial,
  deleteMovement,
  setMaterialArchived,
} from "@/app/admin/materials/actions";
import { formatRupiah } from "@/lib/flavors";
import Link from "next/link";
import {
  formatDay,
  formatPacks,
  formatQty,
  packOf,
  type MaterialStatus,
  type MovementResult,
  type MovementType,
} from "@/lib/materials";
import { MOVEMENT_LABEL, MaterialModal, MovementModal, StatusBadge, type MaterialInfo } from "./MaterialForms";
import { buttonClass } from "@/components/Button";

type ModalState =
  | { kind: "edit" }
  | { kind: "movement"; type: MovementType; movement?: MovementResult }
  | null;

const TABS = [
  { key: "purchases", label: "Riwayat Pembelian" },
  { key: "stock", label: "Riwayat Stok" },
] as const;

const thClass = "px-4 py-3 font-medium";

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
      <p className="text-sm text-ink/60">{label}</p>
      <div className="mt-1 text-base font-semibold sm:mt-2 sm:text-xl text-ink">{value}</div>
    </div>
  );
}

export default function MaterialDetail({
  material,
  stock,
  avgPrice,
  status,
  history,
  today,
}: {
  material: MaterialInfo;
  stock: number;
  avgPrice: number | null;
  status: MaterialStatus;
  history: MovementResult[]; // newest first
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [modal, setModal] = useState<ModalState>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("purchases");

  const { unit } = material;
  const pack = packOf(material);
  const rows =
    tab === "stock" ? history : history.filter((h) => h.type === "BELI");
  const open = (type: MovementType, movement?: MovementResult) =>
    setModal({ kind: "movement", type, movement });

  function run(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    after: () => void = () => router.refresh()
  ) {
    start(async () => {
      try {
        const res = await fn();
        if (!res.ok) window.alert(res.error ?? "Gagal.");
        else after();
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  function removeMovement(m: MovementResult) {
    const message = `Hapus catatan ${MOVEMENT_LABEL[m.type]} tanggal ${formatDay(
      m.date
    )}? Sisa stok akan dihitung ulang.`;
    if (window.confirm(message)) run(() => deleteMovement(material.id, m.id));
  }

  function removeMaterial() {
    if (!window.confirm(`Hapus "${material.name}"?`)) return;
    run(
      () => deleteMaterial(material.id),
      () => router.push("/admin/materials")
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">{material.name}</h1>
          <p className="text-sm text-ink/60">
            {material.category === "BAHAN" ? "Bahan" : "Kemasan"}
            {material.archived && " · Diarsipkan"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setModal({ kind: "edit" })}
            className={buttonClass({ variant: "secondary" })}
          >
            <FiEdit2 /> Edit
          </button>
          <button
            disabled={pending}
            onClick={() =>
              run(() => setMaterialArchived(material.id, !material.archived))
            }
            className={buttonClass({ variant: "secondary" })}
          >
            {material.archived ? <FiRotateCcw /> : <FiArchive />}
            {material.archived ? "Aktifkan" : "Arsipkan"}
          </button>
          {history.length === 0 && (
            <button
              disabled={pending}
              onClick={removeMaterial}
              className={buttonClass({ variant: "secondary" })}
            >
              <FiTrash2 /> Hapus
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          label="Sisa Stok"
          value={
            <span className="flex flex-wrap items-center gap-2">
              {formatQty(stock)} {unit} <StatusBadge status={status} />
              {formatPacks(stock, unit, pack) && (
                <span className="block w-full text-sm font-medium text-brown">{formatPacks(stock, unit, pack)}</span>
              )}
            </span>
          }
        />
        <Stat
          label="Stok Minimum"
          value={
            <>
              {formatQty(material.minStock)} {unit}
              {pack && <span className="block text-sm font-normal text-ink/60">1 {pack.name} = {formatQty(pack.size)} {unit}</span>}
            </>
          }
        />
        <Stat
          label="Harga Rata-rata"
          value={
            avgPrice === null ? (
              "Belum ada"
            ) : (
              <>
                {formatRupiah(Math.round(avgPrice))}/{unit}
                {pack && (
                  <span className="block text-sm font-normal text-ink/60">
                    {formatRupiah(Math.round(avgPrice * pack.size))}/{pack.name}
                  </span>
                )}
              </>
            )
          }
        />
        <Stat
          label="Nilai Stok"
          value={
            avgPrice === null ? "-" : formatRupiah(Math.round(stock * avgPrice))
          }
        />
      </div>

      {!material.archived && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => open("BELI")} className={buttonClass()}>
            <FiShoppingCart /> Beli
          </button>
          <button onClick={() => open("PAKAI")} className={buttonClass({ variant: "secondary" })}>
            <FiMinusCircle /> Pakai
          </button>
          <button onClick={() => open("RUSAK")} className={buttonClass({ variant: "secondary" })}>
            <FiTrash2 /> Rusak
          </button>
          <button onClick={() => open("OPNAME")} className={buttonClass({ variant: "secondary" })}>
            <FiClipboard /> Stok Opname
          </button>
        </div>
      )}

      <div>
        <div className="mb-3 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              aria-pressed={tab === t.key}
              className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm transition ${
                tab === t.key
                  ? "border-terracotta bg-terracotta text-white"
                  : "border-brown/20 text-ink/70 hover:bg-cream"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <p className="rounded-2xl border border-brown/15 bg-cream p-10 text-center text-sm text-ink/50">
            {tab === "stock" ? "Belum ada riwayat stok." : "Belum ada pembelian."}
          </p>
        ) : (
          <>
          {/* Phones: one card per entry */}
          <ul className="space-y-2 md:hidden">
            {rows.map((m) => (
              <li
                key={m.id}
                className="rounded-2xl border border-brown/15 bg-cream p-4 text-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      {tab === "purchases"
                        ? m.brand ?? "Tanpa merek"
                        : MOVEMENT_LABEL[m.type]}
                    </p>
                    <p className="text-xs text-ink/50">
                      {formatDay(m.date)}
                      {tab === "purchases" && m.supplier && ` · ${m.supplier}`}
                    </p>
                  </div>
                  {tab === "purchases" ? (
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-ink">
                        {formatRupiah(m.totalPrice ?? 0)}
                      </p>
                      <p className="text-xs text-ink/50">
                        {formatQty(m.qty)} {unit} ·{" "}
                        {formatRupiah(Math.round((m.totalPrice ?? 0) / m.qty))}/{unit}
                      </p>
                    </div>
                  ) : (
                    <div className="text-right tabular-nums">
                      <p
                        className={`font-semibold ${
                          m.delta < 0 ? "text-red-600" : "text-olive"
                        }`}
                      >
                        {m.delta > 0 ? "+" : ""}
                        {formatQty(m.delta)} {unit}
                      </p>
                      <p className="text-xs text-ink/50">
                        Sisa {formatQty(m.balance)} {unit}
                      </p>
                    </div>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-brown/10 pt-2">
                  <p className="min-w-0 truncate text-xs text-ink/60">
                    {m.note ?? ""}
                  </p>
                  {m.productionId ? (
                    <Link href="/admin/production-log" className="shrink-0 rounded-lg px-3 py-2 text-xs font-medium text-terracotta hover:bg-cream-soft">
                      Dari produksi →
                    </Link>
                  ) : (
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => open(m.type, m)}
                      disabled={pending}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-ink/70 transition hover:bg-cream-soft"
                    >
                      <FiEdit2 /> Edit
                    </button>
                    <button
                      onClick={() => removeMovement(m)}
                      disabled={pending}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-ink/70 transition hover:bg-red-50 hover:text-red-500"
                    >
                      <FiTrash2 /> Hapus
                    </button>
                  </div>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-2xl border border-brown/15 bg-cream md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
                <tr>
                  <th className={thClass}>Tanggal</th>
                  {tab === "purchases" ? (
                    <>
                      <th className={thClass}>Merek</th>
                      <th className={thClass}>Supplier</th>
                      <th className={`${thClass} text-right`}>Jumlah</th>
                      <th className={`${thClass} text-right`}>Total</th>
                      <th className={`${thClass} text-right`}>Per {unit}</th>
                    </>
                  ) : (
                    <>
                      <th className={thClass}>Jenis</th>
                      <th className={`${thClass} text-right`}>Perubahan</th>
                      <th className={`${thClass} text-right`}>Sisa</th>
                      <th className={thClass}>Catatan</th>
                    </>
                  )}
                  <th className={thClass} aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr
                    key={m.id}
                    className="border-b border-brown/5 transition last:border-0 hover:bg-cream-soft"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-ink/80">
                      {formatDay(m.date)}
                    </td>
                    {tab === "purchases" ? (
                      <>
                        <td className="px-4 py-3 text-ink/80">{m.brand ?? "-"}</td>
                        <td className="px-4 py-3 text-ink/70">{m.supplier ?? "-"}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatQty(m.qty)} {unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatRupiah(m.totalPrice ?? 0)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink/70">
                          {formatRupiah(Math.round((m.totalPrice ?? 0) / m.qty))}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3 text-ink/80">
                          {MOVEMENT_LABEL[m.type]}
                        </td>
                        <td
                          className={`px-4 py-3 text-right tabular-nums ${
                            m.delta < 0 ? "text-red-600" : "text-olive"
                          }`}
                        >
                          {m.delta > 0 ? "+" : ""}
                          {formatQty(m.delta)} {unit}
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums">
                          {formatQty(m.balance)} {unit}
                        </td>
                        <td className="px-4 py-3 text-ink/70">{m.note ?? "-"}</td>
                      </>
                    )}
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {m.productionId ? (
                        <Link href="/admin/production-log" className="rounded-lg px-2 py-2 text-xs font-medium text-terracotta hover:underline">
                          Dari produksi
                        </Link>
                      ) : (
                      <>
                      <button
                        onClick={() => open(m.type, m)}
                        disabled={pending}
                        aria-label="Edit catatan"
                        className="cursor-pointer rounded-lg p-2 text-ink/50 transition hover:bg-cream hover:text-ink"
                      >
                        <FiEdit2 />
                      </button>
                      <button
                        onClick={() => removeMovement(m)}
                        disabled={pending}
                        aria-label="Hapus catatan"
                        className="cursor-pointer rounded-lg p-2 text-ink/50 transition hover:bg-red-50 hover:text-red-500"
                      >
                        <FiTrash2 />
                      </button>
                      </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {modal?.kind === "edit" && (
        <MaterialModal
          material={material}
          unitLocked={history.length > 0}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === "movement" && (
        <MovementModal
          type={modal.type}
          materials={[material]}
          movement={modal.movement}
          today={today}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
