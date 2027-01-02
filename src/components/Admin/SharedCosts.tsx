"use client";

// "Gas, Upah, dll.": what a recipe costs besides its ingredients, the same for
// every flavor. Each one is an amount and how many recipes it lasts for. Wages
// are not typed here: they come from Absensi (lib/wage-cost).

import { useState } from "react";
import Link from "next/link";
import { FiEdit2, FiPlus, FiTrash2, FiZap } from "react-icons/fi";
import { deleteSharedCost, saveSharedCost } from "@/app/admin/recipes/actions";
import { formatRupiah } from "@/lib/flavors";
import { perBatch, sharedPerBatch, type SharedCost } from "@/lib/hpp";
import { formatQty } from "@/lib/materials";
import { shortDate } from "@/lib/attendance";
import { WAGE_COST_DAYS, isWageName } from "@/lib/wage-cost";
import Button, { textLink } from "@/components/Button";
import Modal from "@/components/Modal";
import { Field, Footer, inputClass, useSave } from "./MaterialForms";
import { pillClass } from "./ui/pills";

export type CostHint = { name: string; amount: number };
type Hints = { days: number; batches: number; spent: CostHint[] };

const NAMES = ["Gas", "Listrik", "Air"];
const rp = (n: number) => formatRupiah(Math.round(n));

export default function SharedCosts({ costs, hints }: { costs: SharedCost[]; hints: Hints }) {
  const [editing, setEditing] = useState<SharedCost | "new" | null>(null);
  const { pending, error, save } = useSave(() => {});
  const total = sharedPerBatch(costs);
  const wages = costs.find((c) => c.wages)?.wages;
  const typed = costs.filter((c) => !c.wages);

  return (
    <div className="space-y-4">
      <section className="admin-card">
        <div className="border-b border-brown/10 p-4">
          <p className="text-base text-ink/70 md:text-sm">Biaya di luar bahan dan kemasan, untuk 1 resep</p>
          <p className="text-3xl font-bold text-ink tabular-nums md:text-2xl">{rp(total)}</p>
          <p className="mt-1 text-base text-ink/60 md:text-sm">Otomatis ikut di HPP semua rasa dan di Catat Produksi.</p>
        </div>
        <div className="border-b border-brown/10 px-4 py-3">
          <p className="text-lg font-semibold text-ink md:text-base">Upah karyawan</p>
          {wages ? (
            <>
              <p className="text-base text-ink/70 tabular-nums md:text-sm">
                {rp(wages.amount)} untuk {formatQty(wages.batches)} resep, {wages.from === wages.to ? shortDate(wages.from) : `${shortDate(wages.from)} – ${shortDate(wages.to)}`}
              </p>
              <p className="text-base font-semibold text-ink tabular-nums md:text-sm">= {rp(wages.amount / wages.batches)} per resep</p>
            </>
          ) : (
            <p className="text-base text-ink/70 md:text-sm">Belum bisa dihitung. Mulai terhitung sehari setelah Absensi (dengan gaji per hari) dan Catat Produksi sama-sama diisi.</p>
          )}
          <p className="mt-1 text-base text-ink/60 md:text-sm">
            Otomatis dari Absensi dan Catat Produksi, {WAGE_COST_DAYS} hari terakhir. Tidak perlu diisi di sini.
          </p>
          <Link href="/admin/attendance" className={`${textLink} inline-flex min-h-11 items-center text-base md:text-sm`}>
            Buka Absensi
          </Link>
        </div>
        {typed.length === 0 ? (
          <p className="p-4 text-base text-ink/70">Belum ada biaya lain. Tambahkan misalnya gas dan listrik, supaya HPP-nya tidak terlalu rendah.</p>
        ) : (
          <ul className="divide-y divide-brown/10">
            {typed.map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold text-ink [overflow-wrap:anywhere] md:text-base">{c.name}</p>
                  <p className="text-base text-ink/70 tabular-nums md:text-sm">
                    {rp(c.amount)} untuk {formatQty(c.batches)} resep
                  </p>
                  <p className="text-base font-semibold text-ink tabular-nums md:text-sm">= {rp(perBatch(c))} per resep</p>
                  {isWageName(c.name) && <p className="text-base text-ink/60 md:text-sm">Isian lama, dipakai sampai hitungan dari Absensi ada.</p>}
                </div>
                {!isWageName(c.name) && (
                  <button type="button" onClick={() => setEditing(c)} aria-label={`Ubah ${c.name}`} className="tap rounded-lg p-3 text-lg text-ink/60 hover:bg-cream-soft hover:text-ink">
                    <FiEdit2 />
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => window.confirm(`Hapus biaya ${c.name}?`) && save(() => deleteSharedCost(c.id))}
                  aria-label={`Hapus ${c.name}`}
                  className="tap rounded-lg p-3 text-lg text-ink/50 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  <FiTrash2 />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-brown/10 p-4">
          <Button onClick={() => setEditing("new")}>
            <FiPlus /> Tambah biaya
          </Button>
          {error && <p className="mt-2 text-base text-terracotta">{error}</p>}
        </div>
      </section>
      <p className="px-1 text-base text-ink/60 md:text-sm">Ini hanya untuk menghitung HPP. Uang keluarnya tetap dicatat di Buku Kas, jadi tidak terhitung dua kali di Laba Rugi.</p>

      {editing && <CostModal cost={editing === "new" ? undefined : editing} used={typed.map((c) => c.name.toLowerCase())} hints={hints} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CostModal({ cost, used, hints, onClose }: { cost?: SharedCost; used: string[]; hints: Hints; onClose: () => void }) {
  const { pending, error, save } = useSave(onClose);
  const [name, setName] = useState(cost?.name ?? "");
  const [amount, setAmount] = useState(cost ? String(cost.amount) : "");
  const [batches, setBatches] = useState(cost ? String(cost.batches) : "");
  const each = perBatch({ amount: Number(amount) || 0, batches: Number(batches) || 0 });
  const names = NAMES.filter((n) => !used.includes(n.toLowerCase()));
  const key = name.trim().toLowerCase();
  // While editing, only what the cash book says about this cost.
  const spent = hints.batches > 0 ? hints.spent.filter((s) => !key || s.name.toLowerCase().includes(key) || key.includes(s.name.toLowerCase())) : [];

  return (
    <Modal title={cost ? `Ubah ${cost.name}` : "Tambah biaya"} icon={<FiZap />} onClose={onClose} dismissable={!pending}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(() => saveSharedCost({ id: cost?.id, name, amount: Number(amount), batches: Number(batches) }));
        }}
      >
        <fieldset disabled={pending} className="space-y-4">
          <div>
            <Field label="Nama biaya">
              <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Gas" className={inputClass} />
            </Field>
            {!cost && names.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {names.map((n) => (
                  <button key={n} type="button" onClick={() => setName(n)} aria-pressed={name === n} className={pillClass(name === n)}>
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>

          {spent.length > 0 && (
            <div className="rounded-2xl bg-cream p-3">
              <p className="text-base text-ink/70 md:text-sm">
                Dari Buku Kas, {hints.days} hari terakhir ({formatQty(hints.batches)} resep). Ketuk untuk pakai:
              </p>
              <div className="mt-2 space-y-2">
                {spent.slice(0, 4).map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => {
                      if (!key) setName(s.name);
                      setAmount(String(s.amount));
                      setBatches(String(hints.batches));
                    }}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-brown/15 bg-white px-3 py-2 text-left text-base transition active:bg-cream-soft md:text-sm"
                  >
                    <span className="min-w-0 font-medium text-ink [overflow-wrap:anywhere]">{s.name}</span>
                    <span className="shrink-0 text-right text-ink/70 tabular-nums">
                      {rp(s.amount)}
                      <span className="block font-semibold text-ink">{rp(s.amount / hints.batches)}/resep</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Biayanya (Rp)" hint="mis. harga 1 tabung gas">
              <input
                required
                type="text"
                inputMode="numeric"
                value={amount ? Number(amount).toLocaleString("id-ID") : ""}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 10))}
                placeholder="22.000"
                className={inputClass}
              />
            </Field>
            <Field label="Cukup untuk berapa resep?" hint="mis. 1 tabung untuk 4 resep">
              <input required type="number" inputMode="decimal" min="0.1" step="any" value={batches} onChange={(e) => setBatches(e.target.value)} placeholder="4" className={inputClass} />
            </Field>
          </div>
          {each > 0 && (
            <p className="rounded-xl bg-olive/10 px-3 py-2 text-base text-ink">
              = <b className="tabular-nums">{rp(each)}</b> per resep
            </p>
          )}
        </fieldset>
        <Footer pending={pending} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
}
