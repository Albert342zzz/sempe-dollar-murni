"use client";

// A shop's own prices ("harga khusus"). Only the ones it has are listed, one
// line per size and price; adding one asks for the size, the flavors and the
// price. Nothing scrolls sideways.

import { useState } from "react";
import { FiEdit2, FiPlus, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { saveCustomerPrices } from "@/app/admin/sales/ledger-actions";
import { formatRupiah } from "@/lib/flavors";
import { groupSpecials, specialChanges, type SpecialGroup } from "@/lib/special-prices";
import type { PriceCatalog } from "@/components/Admin/CustomerManager";
import { inputClass, useSave } from "@/components/Admin/MaterialForms";
import Button from "@/components/Button";
import { pillClass } from "@/components/Admin/ui/pills";

type Props = {
  shop: { id: number; name: string };
  catalog: PriceCatalog;
  tierName: string | null;
  tierList?: Record<string, number>;
  current: Record<string, number>; // "flavorId|sizeId" -> price
  onClose: () => void;
};

export default function SpecialPrices({ shop, catalog, tierName, tierList, current, onClose }: Props) {
  const [form, setForm] = useState<SpecialGroup | "new" | null>(Object.keys(current).length ? null : "new");
  const { pending, error, save } = useSave(() => setForm(null));
  const groups = groupSpecials(current, catalog);
  const flavorName = (id: string) => catalog.flavors.find((f) => f.id === id)?.name ?? id;
  const sizeLabel = (id: number) => catalog.sizes.find((s) => s.id === id)?.label ?? "?";
  const usual = (flavorIds: string[], sizeId: number) => {
    const prices = flavorIds.map((f) => tierList?.[`${f}|${sizeId}`] ?? catalog.list[`${f}|${sizeId}`]).filter((p) => p != null);
    if (!prices.length) return null;
    const [low, high] = [Math.min(...prices), Math.max(...prices)];
    return low === high ? formatRupiah(low) : `${formatRupiah(low)} – ${formatRupiah(high)}`;
  };
  const names = (g: SpecialGroup) => (g.flavorIds.length === catalog.flavors.length && g.flavorIds.length > 1 ? "Semua rasa" : g.flavorIds.map(flavorName).join(", "));

  return (
    <section className="mt-3 space-y-3 rounded-2xl border border-gold/40 bg-gold/10 p-3 md:p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-ink md:text-base">Harga khusus</h3>
          <p className="text-base text-ink/70 md:text-sm">Yang tidak ada di sini memakai harga {tierName ?? "umum"}.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Tutup harga khusus" className="tap rounded-lg p-3 text-xl text-ink/60 hover:bg-white">
          <FiX />
        </button>
      </div>

      {groups.length > 0 && (
        <ul className="divide-y divide-brown/10 rounded-xl border border-brown/10 bg-white">
          {groups.map((g) => (
            <li key={`${g.sizeId}|${g.price}`} className="flex items-center gap-1 py-2 pr-1 pl-3">
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-ink [overflow-wrap:anywhere] md:text-base">
                  {names(g)} {sizeLabel(g.sizeId)}
                </p>
                <p className="text-base tabular-nums md:text-sm">
                  <span className="font-semibold text-ink">{formatRupiah(g.price)}</span>
                  {usual(g.flavorIds, g.sizeId) && <span className="text-ink/60 max-md:block">
                      <span className="max-md:hidden"> · </span>biasanya {usual(g.flavorIds, g.sizeId)}
                    </span>}
                </p>
              </div>
              <button type="button" disabled={pending} onClick={() => setForm(g)} aria-label={`Ubah harga ${names(g)} ${sizeLabel(g.sizeId)}`} className="tap rounded-lg p-3 text-lg text-ink/60 hover:bg-cream-soft">
                <FiEdit2 />
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  window.confirm(`Hapus harga khusus ${names(g)} ${sizeLabel(g.sizeId)}?`) &&
                  save(() => saveCustomerPrices(shop.id, specialChanges(g, { ...g, flavorIds: [] })))
                }
                aria-label={`Hapus harga ${names(g)} ${sizeLabel(g.sizeId)}`}
                className="tap rounded-lg p-3 text-lg text-ink/50 hover:bg-red-50 hover:text-red-600"
              >
                <FiTrash2 />
              </button>
            </li>
          ))}
        </ul>
      )}

      {form ? (
        <GroupForm
          key={form === "new" ? "new" : `${form.sizeId}|${form.price}`}
          group={form === "new" ? null : form}
          catalog={catalog}
          current={current}
          usual={usual}
          pending={pending}
          onCancel={() => (groups.length ? setForm(null) : onClose())}
          onSave={(next) => save(() => saveCustomerPrices(shop.id, specialChanges(form === "new" ? null : form, next)))}
        />
      ) : (
        <Button onClick={() => setForm("new")}>
          <FiPlus /> Tambah harga khusus
        </Button>
      )}
      {error && <p className="text-base text-terracotta md:text-sm">{error}</p>}
    </section>
  );
}

function GroupForm({
  group,
  catalog,
  current,
  usual,
  pending,
  onCancel,
  onSave,
}: {
  group: SpecialGroup | null;
  catalog: PriceCatalog;
  current: Record<string, number>;
  usual: (flavorIds: string[], sizeId: number) => string | null;
  pending: boolean;
  onCancel: () => void;
  onSave: (next: SpecialGroup) => void;
}) {
  const [sizeId, setSizeId] = useState<number | null>(group?.sizeId ?? null);
  const [flavorIds, setFlavorIds] = useState<string[]>(group?.flavorIds ?? []);
  const [price, setPrice] = useState(group ? String(group.price) : "");
  const all = catalog.flavors.length > 0 && flavorIds.length === catalog.flavors.length;
  const toggle = (id: string) => setFlavorIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const step = "text-base font-semibold text-ink md:text-sm";
  const normal = sizeId !== null && flavorIds.length > 0 ? usual(flavorIds, sizeId) : null;
  const replaced =
    sizeId === null ? 0 : flavorIds.filter((f) => current[`${f}|${sizeId}`] !== undefined && !(group?.sizeId === sizeId && group.flavorIds.includes(f))).length;
  const missing = sizeId === null ? "Pilih ukurannya dulu." : flavorIds.length === 0 ? "Pilih rasanya dulu." : !Number(price) ? "Isi harganya dulu." : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) onSave({ sizeId: sizeId!, flavorIds, price: Number(price) });
      }}
      className="space-y-4 rounded-xl border border-brown/10 bg-white p-3 md:p-4"
    >
      <fieldset disabled={pending} className="space-y-4">
        <div>
          <p className={step}>1. Ukuran</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {catalog.sizes.map((s) => (
              <button key={s.id} type="button" aria-pressed={sizeId === s.id} onClick={() => setSizeId(s.id)} className={pillClass(sizeId === s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className={step}>2. Rasa (boleh lebih dari satu)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" aria-pressed={all} onClick={() => setFlavorIds(all ? [] : catalog.flavors.map((f) => f.id))} className={pillClass(all)}>
              Semua rasa
            </button>
            {catalog.flavors.map((f) => {
              const on = !all && flavorIds.includes(f.id);
              return (
                <button key={f.id} type="button" aria-pressed={on || all} onClick={() => (all ? setFlavorIds([f.id]) : toggle(f.id))} className={pillClass(on)}>
                  {f.name}
                </button>
              );
            })}
          </div>
        </div>
        <label className="block">
          <span className={step}>3. Harga khusus (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            value={price ? Number(price).toLocaleString("id-ID") : ""}
            onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9))}
            placeholder="mis. 14.000"
            className={`${inputClass} mt-2 max-w-60 tabular-nums`}
          />
          {normal && <span className="mt-1 block text-base text-ink/60 md:text-sm">Harga biasanya {normal}</span>}
        </label>
        {replaced > 0 && <p className="rounded-lg bg-gold/15 px-3 py-2 text-base text-brown md:text-sm">{replaced} rasa sudah punya harga khusus di ukuran ini dan akan diganti.</p>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" loading={pending} disabled={!!missing}>
          <FiSave /> Simpan harga
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          Batal
        </Button>
        {missing && <p className="text-base text-ink/60 md:text-sm">{missing}</p>}
      </div>
    </form>
  );
}
