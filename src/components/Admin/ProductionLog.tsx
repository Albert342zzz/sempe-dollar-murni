"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiAlertTriangle, FiChevronDown, FiEdit2, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { formatDay, formatQty } from "@/lib/materials";
import { batchUsage, formatBatches, packagingUse, shortages, type StockMaterial } from "@/lib/production";
import { perBatch, sharedPerBatch, type Ingredient, type SharedCost, type SizeInfo } from "@/lib/hpp";
import { estimateOutput, leftoverAt, packedKg, packedText, parseKg, type LeftoverRow, type Packed } from "@/lib/packing";
import { fromPacked, KgInput, PackInputs, toPacked, type PackValues } from "@/components/Admin/PackInputs";
import { PackagingUsage, qtyWithPacks, UsageRows } from "@/components/Admin/UsageList";
import { pillClass } from "@/components/Admin/ui/pills";
import { deleteProduction, saveProduction } from "@/app/admin/production-log/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass, textLink } from "@/components/Button";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import DatePicker from "@/components/DatePicker";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";

export type RecipeOption = { flavorId: string; name: string; ownCost: number; items: Ingredient[] };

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
  packed: Packed[];
  leftoverKg: number;
  leftoverUsedKg: number;
  used: { materialId: number; qty: number }[];
};

type Props = {
  month: string; // YYYY-MM
  today: string;
  recipes: RecipeOption[];
  materials: StockMaterial[];
  sizes: SizeInfo[];
  packaging: { sizeId: number; items: Ingredient[] }[]; // for one package
  leftovers: LeftoverRow[];
  sharedCosts: SharedCost[]; // gas, wages, …
  runs: ProductionRow[];
};

const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const QUICK = [1, 2, 3, 4];

const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

export default function ProductionLog({ month, today, recipes, materials, sizes, packaging, leftovers, sharedCosts, runs }: Props) {
  const router = useRouter();
  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const sizeLabel = useMemo(() => new Map(sizes.map((s) => [s.id, s.label])), [sizes]);
  const packagingBySize = useMemo(() => new Map(packaging.map((p) => [p.sizeId, p.items])), [packaging]);
  const labelled = (packed: Packed[]) => packed.map((p) => ({ label: sizeLabel.get(p.sizeId) ?? "?", qty: p.qty }));

  const [editing, setEditing] = useState<ProductionRow | null>(null);
  const [date, setDate] = useState(today.startsWith(month) ? today : `${month}-01`);
  const [flavorId, setFlavorId] = useState((recipes.find((r) => r.items.length > 0) ?? recipes[0])?.flavorId ?? "");
  const [batches, setBatches] = useState("1");
  const [packs, setPacks] = useState<PackValues>({});
  const [leftover, setLeftover] = useState("");
  const [useOld, setUseOld] = useState(true); // the old leftover was packed along
  const [weighed, setWeighed] = useState<string | null>(null); // null: estimate from the packages
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  const recipe = recipes.find((r) => r.flavorId === flavorId);
  const n = Number(batches.replace(",", ".")) || 0;
  const packed = toPacked(packs);
  const newLeftover = parseKg(leftover);
  // What was in the bucket before this run. A run being edited keeps at least
  // what it used itself.
  const oldLeftover = Math.max(0, leftoverAt(leftovers, flavorId, date, editing?.id ?? null), editing?.flavorId === flavorId ? editing.leftoverUsedKg : 0);
  const usedLeftover = useOld ? oldLeftover : 0;
  const totalLeftover = Math.round((oldLeftover - usedLeftover + (newLeftover ?? 0)) * 1000) / 1000;
  const guess = packedKg(packed, sizes);
  const weighedKg = weighed?.trim() ? parseKg(weighed) : null;
  const outputKg = weighedKg ?? estimateOutput(guess.kg, newLeftover ?? 0, usedLeftover);
  const hasResult = packed.length > 0 || !!newLeftover || weighedKg !== null;
  // Editing gives back what the run already took before taking it again.
  const giveBack = useMemo(() => new Map((editing?.used ?? []).map((u) => [u.materialId, u.qty])), [editing]);
  const usage = recipe && n > 0 ? batchUsage(recipe.items, n, materialMap, giveBack) : null;
  const short = usage ? shortages(usage.rows) : [];
  const wrapping = packagingUse(packed, packagingBySize, materialMap, date, giveBack);
  const otherCost = recipe ? Math.round((recipe.ownCost + sharedPerBatch(sharedCosts)) * n) : 0;
  const otherLines = [
    ...sharedCosts.map((c) => ({ label: c.name, amount: Math.round(perBatch(c) * n) })),
    ...(recipe?.ownCost ? [{ label: `Biaya lain ${recipe.name}`, amount: Math.round(recipe.ownCost * n) }] : []),
  ];
  const totalCost = (usage?.materialCost ?? 0) + otherCost;
  const canSave = !!recipe && n > 0 && hasResult && newLeftover !== null && !usage?.problems.length;

  const request = useRequestKey();

  function reset() {
    request.next();
    setEditing(null);
    setBatches("1");
    setPacks({});
    setLeftover("");
    setUseOld(true);
    setWeighed(null);
    setNote("");
    setError(null);
  }

  function edit(r: ProductionRow) {
    setEditing(r);
    setDate(r.date);
    if (r.flavorId) setFlavorId(r.flavorId);
    setBatches(String(r.batches));
    setPacks(fromPacked(r.packed));
    setLeftover(r.leftoverKg ? String(r.leftoverKg).replace(".", ",") : "");
    setUseOld(r.leftoverUsedKg > 0);
    const estimate = estimateOutput(packedKg(r.packed, sizes).kg, r.leftoverKg, r.leftoverUsedKg);
    setWeighed(r.outputKg === estimate ? null : String(r.outputKg).replace(".", ","));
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
        const res = await saveProduction({ id: editing?.id, date, flavorId, batches: n, packed, leftoverKg: newLeftover ?? 0, leftoverUsedKg: usedLeftover, outputKg: weighedKg, note, requestKey: request.key() });
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        reset();
        router.refresh();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  function remove(r: ProductionRow) {
    if (!window.confirm(`Hapus produksi ${r.flavorName} ${formatBatches(r.batches)}× resep (${formatDay(r.date)})? Bahan dan plastik/kardusnya dikembalikan ke stok, dan hasil kemasan serta sisanya dikeluarkan lagi.`)) return;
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

  return (
    <div className="space-y-6">
      <StatGrid className="md:grid-cols-4">
        <StatCard label="Produksi" value={`${totals.runs} kali`} sub={`${formatBatches(totals.batches)}× resep`} />
        <StatCard label="Hasil (kira-kira)" value={`${formatQty(totals.kg)} kg`} sub={totals.batches > 0 ? `rata-rata ${formatQty(Math.round((totals.kg / totals.batches) * 10) / 10)} kg per resep` : undefined} />
        <StatCard
          label="Biaya produksi"
          value={formatRupiah(totals.cost)}
          sub={totals.incomplete ? "Ada bahan tanpa harga" : totals.kg > 0 ? `${formatRupiah(Math.round(totals.cost / totals.kg))}/kg` : undefined}
        />
      </StatGrid>

      {/* Form */}
      <form onSubmit={submit} className="admin-card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">{editing ? `Ubah produksi ${formatDay(editing.date)}` : "Produksi baru"}</h2>
          {editing && (
            <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-sm text-ink/60 hover:text-ink">
              <FiX /> Batal ubah
            </button>
          )}
        </div>

        {recipes.length === 0 ? (
          <p className="text-sm text-ink/60">Belum ada rasa. Tambahkan dulu di menu Produk.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[11rem_1fr_16rem]">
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
                    setUseOld(true);
                  }}
                  options={recipes.map((r) => ({
                    value: r.flavorId,
                    label: r.name,
                    hint: r.items.length ? undefined : "belum ada resep",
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
                    onChange={(e) => setBatches(e.target.value)}
                    className={`${inputClass} w-20! shrink-0`}
                    aria-label="Jumlah resep"
                  />
                  {QUICK.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setBatches(String(q))}
                      className={`min-h-11 min-w-9 flex-1 rounded-lg border text-sm max-md:min-h-13 max-md:rounded-xl max-md:text-base transition ${
                        n === q ? "border-terracotta bg-terracotta/10 font-semibold text-terracotta" : "border-brown/20 text-ink/70 hover:bg-cream-soft"
                      }`}
                    >
                      {q}×
                    </button>
                  ))}
                </span>
              </label>
            </div>

            {/* What came out: typed by the owner, never filled in from the recipe */}
            <div className="mt-5">
              <PackInputs legend="Jadi berapa kemasan?" sizes={sizes} values={packs} onChange={setPacks} />
            </div>
            <div className="mt-5 space-y-3">
              <p className="text-base font-semibold text-ink md:text-sm">Sisa yang belum bisa dikemas</p>
              {oldLeftover > 0 && (
                <div>
                  <p className="mb-2 text-base text-ink/70 md:text-sm">
                    Ada sisa lama <b className="text-ink">{formatQty(oldLeftover)} kg</b>. Dipakai di produksi ini?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" aria-pressed={useOld} onClick={() => setUseOld(true)} className={pillClass(useOld)}>
                      Ya, ikut dikemas
                    </button>
                    <button type="button" aria-pressed={!useOld} onClick={() => setUseOld(false)} className={pillClass(!useOld)}>
                      Belum, masih disimpan
                    </button>
                  </div>
                </div>
              )}
              <div className="sm:max-w-xs">
                <KgInput
                  label={oldLeftover > 0 && !useOld ? "Sisa baru (kg)" : "Sisa sekarang (kg)"}
                  value={leftover}
                  onChange={setLeftover}
                  hint={oldLeftover > 0 && !useOld ? `Total sisa disimpan jadi ${formatQty(totalLeftover)} kg` : "Kosongkan kalau habis dikemas semua"}
                />
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-cream-soft px-3 py-2 text-base text-ink/70 md:text-sm">
              {weighed === null ? (
                <>
                  {hasResult ? (
                    <>
                      Berat hasil kira-kira <b className="text-ink tabular-nums">{formatQty(outputKg)} kg</b>
                      {guess.unknown && " (ada ukuran tanpa berat)"}.
                    </>
                  ) : (
                    "Berat hasil dikira-kira dari isian di atas."
                  )}{" "}
                  <button type="button" onClick={() => setWeighed("")} className={buttonClass({ variant: "soft", size: "sm", className: "my-1" })}>
                    Isi berat sendiri
                  </button>
                </>
              ) : (
                <div className="space-y-1 py-1 sm:max-w-xs">
                  <KgInput label="Berat hasil (kg)" value={weighed} onChange={setWeighed} />
                  <button type="button" onClick={() => setWeighed(null)} className={buttonClass({ variant: "soft", size: "sm" })}>
                    Pakai perkiraan saja
                  </button>
                </div>
              )}
            </div>

            <label className="mt-3 block">
              <span className={labelClass}>Catatan</span>
              <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional, mis. adonan agak basah" className={inputClass} />
            </label>

            {recipe && recipe.items.length === 0 && (
              <p className="mt-4 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-brown">
                Rasa {recipe.name} belum punya resep. Produksi tetap bisa disimpan, tapi bahannya tidak dipotong dari stok.{" "}
                <Link href="/admin/recipes" className={textLink}>
                  Isi resepnya
                </Link>
              </p>
            )}

            {/* What this run takes out of stock */}
            {usage && usage.rows.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-xl border border-brown/10">
                <div className="flex items-baseline justify-between gap-2 bg-cream-soft px-3 py-2">
                  <p className="text-sm font-medium text-ink">Bahan yang dipotong dari stok</p>
                  <p className="text-xs text-ink/60">{formatBatches(n)}× resep</p>
                </div>
                <UsageRows rows={usage.rows} />
              </div>
            )}

            {/* What this run costs: ingredients, then gas, wages, … */}
            {usage && (
              <div className="mt-4 overflow-hidden rounded-xl border border-brown/10">
                <div className="flex items-center justify-between gap-2 bg-cream-soft px-3 py-2">
                  <p className="text-base font-medium text-ink md:text-sm">Biaya produksi ini</p>
                  <Link href="/admin/recipes?tab=costs" className={`${textLink} inline-flex min-h-11 items-center text-base md:min-h-0 md:text-sm`}>
                    Atur biaya
                  </Link>
                </div>
                <dl className="space-y-1.5 px-3 py-2.5 text-base text-ink/80 tabular-nums md:text-sm">
                  {[{ label: usage.costComplete ? "Bahan" : "Bahan (ada yang belum punya harga)", amount: usage.materialCost }, ...otherLines].map((c, i) => (
                    <div key={i} className="flex justify-between gap-3">
                      <dt className="min-w-0 [overflow-wrap:anywhere]">{c.label}</dt>
                      <dd className="shrink-0">{formatRupiah(c.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 border-t border-brown/10 pt-1.5 font-semibold text-ink">
                    <dt>Jumlah</dt>
                    <dd className="shrink-0">{formatRupiah(totalCost)}</dd>
                  </div>
                </dl>
                {otherLines.length === 0 && <p className="px-3 pb-3 text-base text-ink/60 md:text-sm">Gas, upah, dan listrik belum dihitung.</p>}
                {outputKg > 0 && <p className="border-t border-brown/10 bg-cream-soft px-3 py-2 text-base text-ink/70 md:text-sm">{formatRupiah(Math.round(totalCost / outputKg))} per kg, belum termasuk kemasan</p>}
              </div>
            )}
            {usage?.problems.map((p) => (
              <p key={p} className="mt-3 flex items-start gap-2 text-sm text-terracotta">
                <FiAlertTriangle className="mt-0.5 shrink-0" /> {p}
              </p>
            ))}

            <div className="mt-4">
              <PackagingUsage use={wrapping} sizeLabel={sizeLabel} />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {short.length > 0 && (
                <p className="mr-auto min-w-0 text-base text-amber-900 md:text-sm">
                  Stok {short.map((s) => s.name).join(", ")} kurang. Tetap bisa disimpan, stoknya jadi minus sampai pembeliannya dicatat.
                </p>
              )}
              <button type="submit" disabled={pending || !canSave} className={buttonClass()}>
                {pending && busyId === null ? <Spinner className="h-4 w-4" /> : <FiSave />}
                {editing ? "Simpan perubahan" : "Simpan produksi"}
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
          <div className="admin-card p-8 text-center text-sm text-ink/50">Belum ada produksi di bulan ini.</div>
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
                      {formatDay(r.date)} · kira-kira {formatQty(r.outputKg)} kg
                    </p>
                    {(r.packed.length > 0 || r.leftoverKg > 0) && (
                      <p className="mt-1 text-base text-ink md:text-sm">
                        {packedText(labelled(r.packed))}
                        {r.leftoverKg > 0 && `${r.packed.length ? " · " : ""}sisa ${formatQty(r.leftoverKg)} kg`}
                      </p>
                    )}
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
                    <li className="flex justify-between gap-3 px-4 py-2 text-ink/70 tabular-nums">
                      <span>Bahan {formatRupiah(r.materialCost)}</span>
                      <span>Gas, upah, dll. {formatRupiah(r.otherCost)}</span>
                    </li>
                    {r.used.map((u) => {
                      const m = materialMap.get(u.materialId);
                      return (
                        <li key={u.materialId} className="flex justify-between gap-3 px-4 py-2">
                          <Link href={`/admin/materials/${u.materialId}`} className="min-w-0 truncate text-ink hover:text-terracotta">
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
