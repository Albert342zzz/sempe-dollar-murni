"use client";

// "Ubah kemasan": open packages (or use the leftover) of one flavor and record
// what they became. Both sides are counted by the owner; the weights are only
// shown as a guide and never have to match.

import { useMemo, useState, useTransition } from "react";
import { FiArrowDown, FiSave, FiX } from "react-icons/fi";
import { saveRepack } from "@/app/admin/stock/actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { KgInput, PackInputs, toPacked, type PackValues } from "@/components/Admin/PackInputs";
import { useRequestKey } from "@/components/Admin/use-request-key";
import { buttonClass } from "@/components/Button";
import DatePicker from "@/components/DatePicker";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";
import { PackagingUsage } from "@/components/Admin/UsageList";
import type { Ingredient, SizeInfo } from "@/lib/hpp";
import { formatQty } from "@/lib/materials";
import { parseKg } from "@/lib/packing";
import { packagingUse, type StockMaterial } from "@/lib/production";

const labelClass = "mb-1 block text-xs font-medium text-ink/60";

export default function RepackForm({
  flavors,
  sizes,
  stock,
  leftover,
  packaging,
  materials,
  firstFlavor,
  defaultDate,
  maxDate,
  year,
  onCancel,
  onDone,
}: {
  flavors: { id: string; name: string }[];
  sizes: SizeInfo[];
  stock: Map<string, number>; // "flavorId|sizeId" -> recorded stock
  leftover: Record<string, number>; // flavorId -> kg
  packaging: { sizeId: number; items: Ingredient[] }[]; // for one package
  materials: StockMaterial[]; // the packaging materials
  firstFlavor?: string;
  defaultDate: string;
  maxDate: string | null;
  year: number;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [flavorId, setFlavorId] = useState(firstFlavor ?? flavors[0]?.id ?? "");
  const [date, setDate] = useState(defaultDate);
  const [from, setFrom] = useState<PackValues>({});
  const [to, setTo] = useState<PackValues>({});
  const [used, setUsed] = useState("");
  const [kept, setKept] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const request = useRequestKey();

  const old = Math.max(0, leftover[flavorId] ?? 0);
  const usedKg = parseKg(used);
  const keptKg = parseKg(kept);
  const bySize = new Map(sizes.map((s) => [s.id, stock.get(`${flavorId}|${s.id}`) ?? 0]));
  const packagingBySize = useMemo(() => new Map(packaging.map((p) => [p.sizeId, p.items])), [packaging]);
  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const sizeLabel = useMemo(() => new Map(sizes.map((s) => [s.id, s.label])), [sizes]);
  const ready = usedKg !== null && keptKg !== null && (toPacked(from).length > 0 || usedKg > 0) && (toPacked(to).length > 0 || keptKg > 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await saveRepack({ date, flavorId, from: toPacked(from), to: toPacked(to), leftoverUsedKg: usedKg, leftoverKg: keptKg, note, requestKey: request.key() });
        if (res.ok) onDone();
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-gold/40 bg-gold/10 p-4">
      <div>
        <h2 className="font-semibold text-ink max-md:text-lg">Ubah kemasan</h2>
        <p className="text-base text-ink/70 md:text-xs">Isi sesuai yang dihitung. Beratnya tidak harus sama persis.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
        <div className="min-w-0">
          <span className={labelClass}>Rasa</span>
          <Select
            label="Rasa"
            value={flavorId}
            onChange={(v) => {
              setFlavorId(v);
              setFrom({});
              setUsed("");
            }}
            options={flavors.map((f) => ({ value: f.id, label: f.name }))}
          />
        </div>
        <div className="min-w-0">
          <span className={labelClass}>Tanggal</span>
          <DatePicker label="Tanggal" value={date} onChange={setDate} max={maxDate ?? undefined} minYear={year - 5} maxYear={year + 1} />
        </div>
      </div>

      <section className="space-y-3 admin-card p-4">
        <PackInputs key={flavorId} legend="Kemasan yang dibuka" sizes={sizes} values={from} onChange={setFrom} stock={bySize} />
        {old > 0 && (
          <div className="sm:max-w-xs">
            <KgInput label="Sisa yang ikut dipakai (kg)" value={used} onChange={setUsed} hint={`Ada sisa ${formatQty(old)} kg. Kosongkan kalau tidak dipakai`} />
          </div>
        )}
      </section>
      <FiArrowDown className="mx-auto text-2xl text-terracotta" aria-hidden />
      <section className="space-y-3 admin-card p-4">
        <PackInputs legend="Jadi kemasan apa?" sizes={sizes} values={to} onChange={setTo} />
        <div className="sm:max-w-xs">
          <KgInput label="Sisa yang belum bisa dikemas (kg)" value={kept} onChange={setKept} hint="Kosongkan kalau habis" />
        </div>
      </section>

      <PackagingUsage use={packagingUse(toPacked(to), packagingBySize, materialMap, date)} sizeLabel={sizeLabel} />

      <label className="block">
        <span className={labelClass}>Catatan</span>
        <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending || !ready} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-base text-terracotta md:text-sm">{error}</p>}
    </form>
  );
}
