"use client";

import { Fragment, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FiEdit2, FiPlus, FiSave, FiTrash2, FiX } from "react-icons/fi";
import {
  createPriceTier,
  deletePriceTier,
  renamePriceTier,
  saveTierPrices,
  type ActionState,
} from "@/app/admin/products/actions";
import { GENERAL_TIER_LABEL, TIER_NAME_MAX } from "@/lib/price-tiers";
import { inputClass } from "./MaterialForms";
import PricePaste from "./PricePaste";
import { buttonClass } from "@/components/Button";
import Spinner from "@/components/Spinner";
import { pillClass } from "@/components/Admin/ui/pills";

export type TierInfo = {
  id: number;
  name: string;
  shops: number; // shops in this group
  prices: Record<string, number>; // "flavorId|sizeId" -> price
};

type Size = { id: number; label: string };
type Flavor = { id: string; name: string };

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = <T extends ActionState>(action: () => Promise<T>, onOk: (res: T) => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if (res.ok) onOk(res);
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };
  return { pending, error, run };
}

const tabClass = (active: boolean) => pillClass(active);

// Selling prices: the general list (the existing form, passed as `general`)
// and one tab per price group ("golongan harga").
export default function PriceBook({
  flavors,
  sizes,
  general,
  generalPrices,
  tiers,
}: {
  flavors: Flavor[];
  sizes: Size[];
  general: ReactNode;
  generalPrices: Record<string, number>; // "flavorId|sizeId" -> price
  tiers: TierInfo[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<number | "general">("general");
  const [adding, setAdding] = useState(false);
  const [pastes, setPastes] = useState(0); // a pasted list starts the forms again with the new prices
  const active = tab === "general" ? undefined : tiers.find((t) => t.id === tab);
  const shownTab = active ? active.id : "general";

  return (
    <div className="mb-8 admin-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-ink">Harga Jual</h2>
      <p className="mb-4 text-sm text-ink/60">
        Toko bisa punya harga berbeda: masukkan toko ke golongan (misalnya Kulakan) di menu Penjualan → Toko. Urutan
        harga di nota: harga khusus toko → harga golongannya → harga umum.
      </p>

      <PricePaste flavors={flavors} sizes={sizes} generalPrices={generalPrices} tiers={tiers} onSaved={() => setPastes((n) => n + 1)} />

      <div className="mb-5 flex flex-wrap items-center gap-2" role="tablist" aria-label="Golongan harga">
        <button type="button" role="tab" aria-selected={shownTab === "general"} onClick={() => setTab("general")} className={tabClass(shownTab === "general")}>
          {GENERAL_TIER_LABEL}
        </button>
        {tiers.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={shownTab === t.id} onClick={() => setTab(t.id)} className={tabClass(shownTab === t.id)}>
            {t.name}
            <span className={`ml-1.5 text-xs ${shownTab === t.id ? "text-white/80" : "text-ink/45"}`}>{t.shops} toko</span>
          </button>
        ))}
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-sm text-terracotta transition hover:bg-terracotta/10">
            <FiPlus /> Golongan baru
          </button>
        )}
      </div>

      {adding && (
        <NameForm
          title="Golongan harga baru"
          hint="Contoh: Kulakan, Konsinyasi, Luar kota."
          onCancel={() => setAdding(false)}
          submit={(name) => createPriceTier(name)}
          onDone={(res) => {
            setAdding(false);
            if (res.id) setTab(res.id);
            router.refresh();
          }}
        />
      )}

      {active ? (
        <TierPanel key={`${active.id}-${pastes}`} tier={active} flavors={flavors} sizes={sizes} generalPrices={generalPrices} onRemoved={() => setTab("general")} />
      ) : (
        <Fragment key={pastes}>{general}</Fragment>
      )}
    </div>
  );
}

function NameForm({
  title,
  hint,
  initial = "",
  submit,
  onCancel,
  onDone,
}: {
  title: string;
  hint?: string;
  initial?: string;
  submit: (name: string) => Promise<ActionState & { id?: number }>;
  onCancel: () => void;
  onDone: (res: ActionState & { id?: number }) => void;
}) {
  const [name, setName] = useState(initial);
  const { pending, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => submit(name), onDone);
      }}
      className="mb-5 space-y-2 rounded-xl border border-brown/15 bg-cream-soft/60 p-3"
    >
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-ink">{title}</span>
        <input
          type="text"
          required
          autoFocus
          maxLength={TIER_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
        {hint && <span className="mt-1 block text-xs text-ink/50">{hint}</span>}
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}

function TierPanel({
  tier,
  flavors,
  sizes,
  generalPrices,
  onRemoved,
}: {
  tier: TierInfo;
  flavors: Flavor[];
  sizes: Size[];
  generalPrices: Record<string, number>;
  onRemoved: () => void;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(tier.prices).map(([k, v]) => [k, String(v)]))
  );
  const [saved, setSaved] = useState(false);
  const { pending, error, run } = useAction();
  const filled = Object.values(values).filter((v) => v.trim() !== "").length;

  const save = () => {
    const prices = Object.entries(values)
      .filter(([, v]) => v.trim() !== "")
      .map(([k, v]) => {
        const [flavorId, sizeId] = k.split("|");
        return { flavorId, sizeId: Number(sizeId), price: Number(v) };
      });
    setSaved(false);
    run(() => saveTierPrices(tier.id, prices), () => {
      setSaved(true);
      router.refresh();
    });
  };
  const remove = () => {
    const shops = tier.shops ? ` ${tier.shops} toko di golongan ini kembali ke harga umum.` : "";
    if (!window.confirm(`Hapus golongan "${tier.name}"?${shops}`)) return;
    run(() => deletePriceTier(tier.id), () => {
      onRemoved();
      router.refresh();
    });
  };

  return (
    <div>
      {renaming ? (
        <NameForm
          title="Ganti nama golongan"
          initial={tier.name}
          submit={(name) => renamePriceTier(tier.id, name)}
          onCancel={() => setRenaming(false)}
          onDone={() => {
            setRenaming(false);
            router.refresh();
          }}
        />
      ) : (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <p className="min-w-0 flex-1 text-sm text-ink/60">
            Harga untuk toko golongan <b className="text-ink">{tier.name}</b> ({tier.shops} toko). Kosongkan kalau ikut
            harga umum (angka abu-abu). Terisi {filled} dari {flavors.length * sizes.length}.
          </p>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => setRenaming(true)} className={buttonClass({ variant: "secondary", size: "sm", className: "sm:text-xs" })}>
              <FiEdit2 /> Ganti nama
            </button>
            <button type="button" onClick={remove} disabled={pending} className={buttonClass({ variant: "secondary", size: "sm", className: "hover:text-red-600 sm:text-xs" })}>
              {pending ? <Spinner className="h-4 w-4" /> : <FiTrash2 />} Hapus
            </button>
          </div>
        </div>
      )}

      <div className="divide-y divide-brown/10">
        {flavors.map((f) => (
          <div key={f.id} role="group" aria-label={`Harga ${tier.name} ${f.name}`} className="py-4 first:pt-0">
            <p className="mb-2 font-medium text-ink">{f.name}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
              {sizes.map((s) => {
                const k = `${f.id}|${s.id}`;
                const base = generalPrices[k];
                return (
                  <label key={s.id} className="block min-w-0">
                    <span className="mb-1 block text-xs text-ink/50">{s.label}</span>
                    <span className="flex items-center gap-1 rounded-lg border border-brown/20 bg-cream-soft px-2 transition focus-within:border-terracotta">
                      <span className="text-xs text-ink/40">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={values[k] ?? ""}
                        onChange={(e) => {
                          setSaved(false);
                          setValues((v) => ({ ...v, [k]: e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10) }));
                        }}
                        placeholder={base != null ? base.toLocaleString("id-ID") : "-"}
                        aria-label={`Harga ${tier.name} ${f.name} ${s.label}`}
                        className="w-full min-w-0 bg-transparent py-1.5 text-sm text-ink tabular-nums outline-none placeholder:text-ink/35"
                      />
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan harga {tier.name}
        </button>
        {saved && !pending && <span className="text-sm font-medium text-olive">✓ Tersimpan</span>}
        {error && <span className="text-sm text-terracotta">{error}</span>}
      </div>
    </div>
  );
}
