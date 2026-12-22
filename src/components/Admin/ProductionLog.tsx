"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiAlertTriangle, FiChevronDown, FiChevronLeft, FiChevronRight, FiEdit2, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { formatDay, formatPacks, formatQty } from "@/lib/materials";
import { batchUsage, formatBatches, shortages, type StockMaterial } from "@/lib/production";
import type { Ingredient } from "@/lib/hpp";
import { deleteProduction, saveProduction } from "@/app/admin/production-log/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import StatCard from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";

export type RecipeOption = { flavorId: string; name: string; yieldKg: number; otherCost: number; items: Ingredient[] };

export type ProductionRow = {
  id: number;
  date: string;
  flavorId: string | null;
  flavorName: string;
  batches: number;
  outputKg: number;
  materialCost: number;
  costComplete: boolean;
  otherCost: number;
  note: string;
  used: { materialId: number; qty: number }[];
};

type Props = {
  month: string; // YYYY-MM
  today: string;
  recipes: RecipeOption[];
  materials: StockMaterial[];
  runs: ProductionRow[];
};

const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const QUICK = [1, 2, 3, 4];

const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const qtyWithPacks = (qty: number, unit: string, pack: StockMaterial["pack"]) => {
  const packs = formatPacks(qty, unit, pack);
  return packs ? `${formatQty(qty)} ${unit} (${packs})` : `${formatQty(qty)} ${unit}`;
};

export default function ProductionLog({ month, today, recipes, materials, runs }: Props) {
  const router = useRouter();
  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const withRecipe = recipes.filter((r) => r.items.length > 0);

  const [editing, setEditing] = useState<ProductionRow | null>(null);
  const [date, setDate] = useState(today.startsWith(month) ? today : `${month}-01`);
  const [flavorId, setFlavorId] = useState(withRecipe[0]?.flavorId ?? "");
  const [batches, setBatches] = useState("1");
  const [output, setOutput] = useState("");
  const [outputTouched, setOutputTouched] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  const recipe = recipes.find((r) => r.flavorId === flavorId);
  const n = Number(batches.replace(",", ".")) || 0;
  const expectedKg = recipe ? Math.round(recipe.yieldKg * n * 1000) / 1000 : 0;
  const outputKg = outputTouched ? Number(output.replace(",", ".")) || 0 : expectedKg;
  // Editing gives back what the run already took before taking it again.
  const giveBack = useMemo(() => new Map((editing?.used ?? []).map((u) => [u.materialId, u.qty])), [editing]);
  const usage = recipe && n > 0 ? batchUsage(recipe.items, n, materialMap, giveBack) : null;
  const short = usage ? shortages(usage.rows) : [];
  const otherCost = recipe ? Math.round(recipe.otherCost * n) : 0;
  const totalCost = (usage?.materialCost ?? 0) + otherCost;
  const canSave = !!recipe && recipe.items.length > 0 && n > 0 && !usage?.problems.length && short.length === 0;

  function reset() {
    setEditing(null);
    setBatches("1");
    setOutput("");
    setOutputTouched(false);
    setNote("");
    setError(null);
  }

  function edit(r: ProductionRow) {
    setEditing(r);
    setDate(r.date);
    if (r.flavorId) setFlavorId(r.flavorId);
    setBatches(String(r.batches));
    setOutput(String(r.outputKg));
    setOutputTouched(true);
    setNote(r.note);
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !canSave) return;
    setError(null);
    start(async () => {
      try {
        const res = await saveProduction({ id: editing?.id, date, flavorId, batches: n, outputKg, note });
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        reset();
        router.refresh();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  function remove(r: ProductionRow) {
    if (!window.confirm(`Hapus produksi ${r.flavorName} ${formatBatches(r.batches)}× resep (${formatDay(r.date)})? Bahannya dikembalikan ke stok.`)) return;
    setBusyId(r.id);
    start(async () => {
      try {
        const res = await deleteProduction(r.id);
        if (!res.ok) window.alert(res.error ?? "Gagal menghapus.");
        if (editing?.id === r.id) reset();
        router.refresh();
      } finally {
        setBusyId(null);
      }
    });
  }

  const totals = {
    runs: runs.length,
    batches: runs.reduce((s, r) => s + r.batches, 0),
    kg: runs.reduce((s, r) => s + r.outputKg, 0),
    cost: runs.reduce((s, r) => s + r.materialCost + r.otherCost, 0),
    incomplete: runs.some((r) => !r.costComplete),
  };
  const isCurrent = month === today.slice(0, 7);

  return (
    <div className="space-y-6">
      {/* Month */}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => router.push(`/admin/production-log?m=${shiftMonth(month, -1)}`)} className={buttonClass({ variant: "secondary", size: "sm", className: "min-h-11 sm:min-h-11" })} aria-label="Bulan sebelumnya">
          <FiChevronLeft />
        </button>
        <p className="min-w-0 flex-1 text-center font-semibold capitalize text-ink sm:flex-none sm:px-4">{monthLabel(month)}</p>
        <button
          type="button"
          onClick={() => router.push(`/admin/production-log?m=${shiftMonth(month, 1)}`)}
          disabled={isCurrent}
          className={buttonClass({ variant: "secondary", size: "sm", className: "min-h-11 sm:min-h-11" })}
          aria-label="Bulan berikutnya"
        >
          <FiChevronRight />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Produksi" value={`${totals.runs} kali`} sub={`${formatBatches(totals.batches)}× resep`} />
        <StatCard label="Hasil" value={`${formatQty(totals.kg)} kg`} />
        <StatCard
          label="Biaya produksi"
          value={formatRupiah(totals.cost)}
          sub={totals.incomplete ? "Ada bahan tanpa harga" : totals.kg > 0 ? `${formatRupiah(Math.round(totals.cost / totals.kg))}/kg` : undefined}
          className="col-span-2 sm:col-span-2"
        />
      </div>

      {/* Form */}
      <form onSubmit={submit} className="rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">{editing ? `Ubah produksi ${formatDay(editing.date)}` : "Produksi baru"}</h2>
          {editing && (
            <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-sm text-ink/60 hover:text-ink">
              <FiX /> Batal ubah
            </button>
          )}
        </div>

        {withRecipe.length === 0 ? (
          <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-brown">
            Belum ada resep. Isi resep tiap rasa dulu di{" "}
            <Link href="/admin/recipes" className="font-medium underline">
              Resep &amp; HPP
            </Link>
            .
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[11rem_1fr_12rem_9rem]">
              <label className="block min-w-0">
                <span className={labelClass}>Tanggal</span>
                <DatePicker label="Tanggal produksi" value={date} onChange={setDate} max={today} minYear={Number(today.slice(0, 4)) - 5} maxYear={Number(today.slice(0, 4))} />
              </label>
              <div className="min-w-0">
                <span className={labelClass}>Rasa</span>
                <Select
                  label="Rasa"
                  value={flavorId}
                  onChange={(v) => {
                    setFlavorId(v);
                    setOutputTouched(false);
                  }}
                  options={recipes.map((r) => ({
                    value: r.flavorId,
                    label: r.name,
                    hint: r.items.length ? `${formatQty(r.yieldKg)} kg/resep` : "belum ada resep",
                  }))}
                />
              </div>
              <label className="block min-w-0">
                <span className={labelClass}>Jumlah resep</span>
                <span className="flex gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    required
                    min={0.001}
                    step="any"
                    value={batches}
                    onChange={(e) => {
                      setBatches(e.target.value);
                      if (!editing) setOutputTouched(false);
                    }}
                    className={`${inputClass} w-20 shrink-0`}
                    aria-label="Jumlah resep"
                  />
                  {QUICK.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setBatches(String(q));
                        setOutputTouched(false);
                      }}
                      className={`min-h-11 min-w-9 flex-1 rounded-lg border text-sm transition ${
                        n === q ? "border-terracotta bg-terracotta/10 font-semibold text-terracotta" : "border-brown/20 text-ink/70 hover:bg-cream-soft"
                      }`}
                    >
                      {q}×
                    </button>
                  ))}
                </span>
              </label>
              <label className="block min-w-0">
                <span className={labelClass}>Hasil (kg)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={outputTouched ? output : String(expectedKg)}
                  onChange={(e) => {
                    setOutputTouched(true);
                    setOutput(e.target.value);
                  }}
                  className={inputClass}
                  title="Hasil sebenarnya; terisi otomatis dari resep"
                />
              </label>
            </div>
            <label className="mt-3 block">
              <span className={labelClass}>Catatan</span>
              <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional, mis. adonan agak basah" className={inputClass} />
            </label>

            {recipe && recipe.items.length === 0 && (
              <p className="mt-4 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-brown">
                Rasa {recipe.name} belum punya resep.{" "}
                <Link href="/admin/recipes" className="font-medium underline">
                  Isi resepnya
                </Link>{" "}
                supaya bahannya bisa dipotong otomatis.
              </p>
            )}

            {/* What this run takes out of stock */}
            {usage && usage.rows.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-xl border border-brown/10">
                <div className="flex items-baseline justify-between gap-2 bg-cream-soft px-3 py-2">
                  <p className="text-sm font-medium text-ink">Bahan yang dipotong dari stok</p>
                  <p className="text-xs text-ink/60">{formatBatches(n)}× resep</p>
                </div>
                <ul className="divide-y divide-brown/10">
                  {usage.rows.map((r) => {
                    const isShort = r.after < 0;
                    return (
                      <li key={r.materialId} className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm ${isShort ? "bg-red-50" : ""}`}>
                        <span className="min-w-0 flex-1 font-medium text-ink">{r.name}</span>
                        <span className="tabular-nums text-ink">−{qtyWithPacks(r.qty, r.unit, r.pack)}</span>
                        <span className={`w-full text-xs tabular-nums sm:w-auto ${isShort ? "font-medium text-red-700" : "text-ink/60"}`}>
                          {isShort ? (
                            <>
                              stok {formatQty(r.available)} {r.unit}, kurang {formatQty(-r.after)} {r.unit} ·{" "}
                              <Link href={`/admin/materials/${r.materialId}`} className="underline">
                                catat pembelian
                              </Link>
                            </>
                          ) : (
                            <>sisa {qtyWithPacks(r.after, r.unit, r.pack)}</>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap justify-between gap-2 border-t border-brown/10 bg-cream-soft px-3 py-2 text-xs text-ink/70">
                  <span>
                    Bahan {formatRupiah(usage.materialCost)}
                    {!usage.costComplete && " (ada bahan tanpa harga)"} + lain-lain {formatRupiah(otherCost)}
                  </span>
                  <span className="font-semibold text-ink">
                    {formatRupiah(totalCost)}
                    {outputKg > 0 && <span className="font-normal text-ink/60"> · {formatRupiah(Math.round(totalCost / outputKg))}/kg</span>}
                  </span>
                </div>
              </div>
            )}
            {usage?.problems.map((p) => (
              <p key={p} className="mt-3 flex items-start gap-2 text-sm text-terracotta">
                <FiAlertTriangle className="mt-0.5 shrink-0" /> {p}
              </p>
            ))}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {short.length > 0 && <p className="mr-auto text-sm text-red-700">Stok {short.map((s) => s.name).join(", ")} tidak cukup.</p>}
              <button type="submit" disabled={pending || !canSave} className={buttonClass()}>
                {pending && busyId === null ? <Spinner className="h-4 w-4" /> : <FiSave />}
                {editing ? "Simpan perubahan" : "Simpan & potong stok"}
              </button>
            </div>
            {error && <p className="mt-3 text-sm text-terracotta">{error}</p>}
          </>
        )}
      </form>

      {/* Runs this month */}
      <section className="space-y-3">
        <h2 className="font-semibold text-ink">Riwayat {monthLabel(month)}</h2>
        {runs.length === 0 ? (
          <div className="rounded-2xl border border-brown/15 bg-cream p-8 text-center text-sm text-ink/50">Belum ada produksi di bulan ini.</div>
        ) : (
          runs.map((r) => {
            const cost = r.materialCost + r.otherCost;
            const open = openId === r.id;
            return (
              <article key={r.id} className={`rounded-2xl border bg-cream ${editing?.id === r.id ? "border-terracotta" : "border-brown/15"}`}>
                <div className="flex items-start gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">
                      {r.flavorName} <span className="font-normal text-ink/60">· {formatBatches(r.batches)}× resep</span>
                    </p>
                    <p className="text-xs text-ink/60">
                      {formatDay(r.date)} · hasil {formatQty(r.outputKg)} kg
                    </p>
                    {r.note && <p className="mt-1 text-xs text-ink/70 [overflow-wrap:anywhere]">{r.note}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums text-ink">{formatRupiah(cost)}</p>
                    <p className="text-xs text-ink/50">
                      {r.costComplete ? (r.outputKg > 0 ? `${formatRupiah(Math.round(cost / r.outputKg))}/kg` : "") : "harga belum lengkap"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1 border-t border-brown/10 px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : r.id)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs text-ink/70 hover:bg-cream-soft"
                    aria-expanded={open}
                  >
                    <FiChevronDown className={`transition ${open ? "rotate-180" : ""}`} /> {r.used.length} bahan terpakai
                  </button>
                  <span className="flex-1" />
                  <button type="button" onClick={() => edit(r)} disabled={pending || !r.flavorId} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs text-ink/70 hover:bg-cream-soft disabled:opacity-40">
                    <FiEdit2 /> Ubah
                  </button>
                  <button type="button" onClick={() => remove(r)} disabled={pending} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs text-ink/70 hover:bg-red-50 hover:text-red-600 disabled:opacity-40">
                    {busyId === r.id ? <Spinner className="h-3.5 w-3.5" /> : <FiTrash2 />} Hapus
                  </button>
                </div>
                {open && (
                  <ul className="divide-y divide-brown/10 border-t border-brown/10 text-sm">
                    {r.used.map((u) => {
                      const m = materialMap.get(u.materialId);
                      return (
                        <li key={u.materialId} className="flex justify-between gap-3 px-4 py-2">
                          <Link href={`/admin/materials/${u.materialId}`} className="min-w-0 truncate text-ink hover:text-terracotta hover:underline">
                            {m?.name ?? "Bahan"}
                          </Link>
                          <span className="shrink-0 tabular-nums text-ink/70">{m ? qtyWithPacks(u.qty, m.unit, m.pack) : formatQty(u.qty)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
