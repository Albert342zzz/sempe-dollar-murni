"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiEdit2, FiGitMerge, FiPlus, FiSave, FiSearch, FiTag, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { deleteCustomer, mergeCustomer, saveCustomer, saveCustomerPrices, type LedgerState } from "@/app/admin/sales/ledger-actions";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import Select from "@/components/Select";
import Spinner from "@/components/Spinner";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import MoreActions from "@/components/Admin/ui/MoreActions";

export type CustomerRow = {
  id: number;
  name: string;
  contact: string;
  note: string;
  tierId: number | null; // price group; null = general prices
  receipts: number;
  qty: number;
  amount: number;
  owed: number; // still unpaid (receipts + opening balances)
  openings: number;
  lastDate: string | null;
};

// Flavors × sizes with the general list price and each price group's
// prices, keyed "flavorId|sizeId".
export type PriceCatalog = {
  flavors: { id: string; name: string }[];
  sizes: { id: number; label: string }[];
  list: Record<string, number>;
  tiers: { id: number; name: string; list: Record<string, number> }[];
};

type Sort = "name" | "amount" | "owed" | "last";

const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Names that are probably the same shop: "Toko Mawar Indah", "mawar indah", "MawarIndah".
const looseKey = (name: string) => name.toLowerCase().replace(/\b(toko|tk|warung|wr)\b\.?/g, "").replace(/[^a-z0-9]/g, "");

export default function CustomerManager({
  rows,
  unlinked,
  catalog,
  special,
}: {
  rows: CustomerRow[];
  unlinked: number;
  catalog: PriceCatalog;
  special: Record<number, Record<string, number>>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("amount");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [mergingId, setMergingId] = useState<number | null>(null);
  const [pricingId, setPricingId] = useState<number | null>(null);

  const twins = useMemo(() => {
    const byKey = new Map<string, CustomerRow[]>();
    for (const r of rows) {
      const k = looseKey(r.name);
      if (k) byKey.set(k, [...(byKey.get(k) ?? []), r]);
    }
    const out = new Map<number, CustomerRow[]>();
    for (const group of byKey.values()) if (group.length > 1) for (const r of group) out.set(r.id, group.filter((g) => g.id !== r.id));
    return out;
  }, [rows]);

  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.contact.toLowerCase().includes(q))
    .sort((a, b) => {
      if (sort === "amount") return b.amount - a.amount || a.name.localeCompare(b.name);
      if (sort === "owed") return b.owed - a.owed || a.name.localeCompare(b.name);
      if (sort === "last") return (b.lastDate ?? "").localeCompare(a.lastDate ?? "") || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });

  const owing = rows.filter((r) => r.owed > 0);
  const tierName = (id: number | null) => catalog.tiers.find((t) => t.id === id)?.name ?? null;

  return (
    <div className="space-y-6">
      <StatGrid className="md:grid-cols-3">
        <StatCard label="Toko" value={`${rows.length} toko`} sub={twins.size ? `${twins.size} nama mirip, cek di bawah` : undefined} />
        <StatCard
          label="Punya piutang"
          value={`${owing.length} toko`}
          sub={formatRupiah(owing.reduce((s, r) => s + r.owed, 0))}
          tone={owing.length ? "down" : undefined}
        />
        <StatCard label="Belum pernah beli" value={`${rows.filter((r) => r.receipts === 0).length} toko`} />
      </StatGrid>

      {unlinked > 0 && (
        <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-brown">
          {unlinked} nota punya nama toko yang belum masuk daftar. Simpan ulang notanya (atau unggah ulang bulannya) supaya terhubung.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 max-md:basis-full sm:max-w-xs">
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari toko"
            className={`${inputClass} pl-9`}
            aria-label="Cari toko"
          />
        </label>
        <Select
          label="Urutkan"
          value={sort}
          onChange={(v) => setSort(v as Sort)}
          options={[
            { value: "amount", label: "Penjualan terbesar" },
            { value: "owed", label: "Piutang terbesar" },
            { value: "last", label: "Terakhir beli" },
            { value: "name", label: "Nama A–Z" },
          ]}
          className="w-full md:w-48"
        />
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass({ className: "sm:ml-auto" })}>
            <FiPlus /> Tambah toko
          </button>
        )}
      </div>

      {adding && (
        <CustomerForm
          tiers={catalog.tiers}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      )}

      {shown.length === 0 ? (
        <div className="admin-card p-8 text-center text-sm text-ink/50">
          {rows.length ? "Tidak ada yang cocok." : "Belum ada toko. Toko masuk otomatis saat nota disimpan."}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((r) => (
            <li key={r.id} className="admin-card p-4">
              {editingId === r.id ? (
                <CustomerForm
                  row={r}
                  tiers={catalog.tiers}
                  onCancel={() => setEditingId(null)}
                  onDone={() => {
                    setEditingId(null);
                    router.refresh();
                  }}
                />
              ) : (
                <>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink max-md:text-lg max-md:font-semibold">{r.name}</p>
                      <p className="mt-0.5 text-xs text-ink/60">
                        {r.receipts} nota · {r.qty.toLocaleString("id-ID")} pcs
                        {r.lastDate && ` · terakhir ${shortDate(r.lastDate)}`}
                      </p>
                      {(tierName(r.tierId) || special[r.id]) && (
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {tierName(r.tierId) && (
                            <span className="inline-flex items-center rounded-full bg-olive/15 px-2 py-0.5 text-xs font-medium text-olive">
                              Harga {tierName(r.tierId)}
                            </span>
                          )}
                          {special[r.id] && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-brown">
                              <FiTag /> {Object.keys(special[r.id]).length} harga khusus
                            </span>
                          )}
                        </p>
                      )}
                      {(r.contact || r.note) && (
                        <p className="mt-1 text-xs text-ink/60 [overflow-wrap:anywhere]">{[r.contact, r.note].filter(Boolean).join(" · ")}</p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold text-ink tabular-nums">{formatRupiah(r.amount)}</p>
                      {r.owed > 0 && <p className="text-xs font-medium text-rose-700 tabular-nums">piutang {formatRupiah(r.owed)}</p>}
                    </div>
                  </div>
                  {twins.has(r.id) && mergingId !== r.id && (
                    <p className="mt-2 rounded-lg bg-gold/10 px-3 py-1.5 text-xs text-brown">
                      Mirip dengan {twins.get(r.id)!.map((t) => `"${t.name}"`).join(", ")}. Kalau toko yang sama, gabungkan.
                    </p>
                  )}
                  {mergingId === r.id ? (
                    <MergeForm
                      row={r}
                      others={rows.filter((o) => o.id !== r.id)}
                      suggested={twins.get(r.id)?.[0]?.id}
                      onCancel={() => setMergingId(null)}
                      onDone={() => {
                        setMergingId(null);
                        router.refresh();
                      }}
                    />
                  ) : pricingId === r.id ? (
                    <PriceForm
                      row={r}
                      catalog={catalog}
                      tierName={tierName(r.tierId)}
                      current={special[r.id] ?? {}}
                      onCancel={() => setPricingId(null)}
                      onDone={() => {
                        setPricingId(null);
                        router.refresh();
                      }}
                    />
                  ) : (
                    <RowActions
                      row={r}
                      onEdit={() => setEditingId(r.id)}
                      onMerge={() => setMergingId(r.id)}
                      onPrice={() => setPricingId(r.id)}
                      onDone={() => router.refresh()}
                    />
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<LedgerState>, onOk: () => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if (res.ok) onOk();
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };
  return { pending, error, run };
}

function RowActions({
  row,
  onEdit,
  onMerge,
  onPrice,
  onDone,
}: {
  row: CustomerRow;
  onEdit: () => void;
  onMerge: () => void;
  onPrice: () => void;
  onDone: () => void;
}) {
  const { pending, error, run } = useAction();
  const used = row.receipts > 0 || row.openings > 0;
  const small = buttonClass({ variant: "secondary", size: "sm", className: "sm:text-xs" });
  return (
    <MoreActions label="Ubah, gabungkan, harga khusus" className="mt-2 border-t border-brown/10 pt-1 md:mt-3 md:border-0 md:pt-0">
      <button type="button" onClick={onEdit} className={small}>
        <FiEdit2 /> Ubah
      </button>
      <button type="button" onClick={onMerge} className={small}>
        <FiGitMerge /> Gabungkan
      </button>
      <button type="button" onClick={onPrice} className={small}>
        <FiTag /> Harga khusus
      </button>
      {!used && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Hapus "${row.name}" dari daftar toko?`)) run(() => deleteCustomer(row.id), onDone);
          }}
          className={`${small} hover:text-red-600`}
        >
          {pending ? <Spinner className="h-3.5 w-3.5" /> : <FiTrash2 />} Hapus
        </button>
      )}
      {error && <p className="w-full text-sm text-terracotta">{error}</p>}
    </MoreActions>
  );
}

function CustomerForm({
  row,
  tiers,
  onCancel,
  onDone,
}: {
  row?: CustomerRow;
  tiers: PriceCatalog["tiers"];
  onCancel: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(row?.name ?? "");
  const [contact, setContact] = useState(row?.contact ?? "");
  const [note, setNote] = useState(row?.note ?? "");
  const [tier, setTier] = useState(row?.tierId ? String(row.tierId) : "");
  const { pending, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveCustomer({ id: row?.id, name, contact, note, tierId: tier ? Number(tier) : null }), onDone);
      }}
      className="space-y-3 admin-card p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block min-w-0">
          <span className={labelClass}>Nama toko</span>
          <input type="text" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Kontak / alamat</span>
          <input type="text" maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Catatan</span>
          <input type="text" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
        <div className="min-w-0">
          <span className={labelClass}>Golongan harga</span>
          <Select
            label="Golongan harga"
            value={tier}
            onChange={setTier}
            options={[{ value: "", label: GENERAL_TIER_LABEL }, ...tiers.map((t) => ({ value: String(t.id), label: t.name }))]}
          />
        </div>
      </div>
      {row && row.name !== name.trim() && row.receipts > 0 && (
        <p className="text-xs text-ink/60">Nama di {row.receipts} nota toko ini ikut diganti.</p>
      )}
      <div className="flex justify-end gap-2">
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

function PriceForm({
  row,
  catalog,
  tierName,
  current,
  onCancel,
  onDone,
}: {
  row: CustomerRow;
  catalog: PriceCatalog;
  tierName: string | null;
  current: Record<string, number>;
  onCancel: () => void;
  onDone: () => void;
}) {
  const tierList = catalog.tiers.find((t) => t.id === row.tierId)?.list;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(current).map(([k, v]) => [k, String(v)])),
  );
  const { pending, error, run } = useAction();
  const sizes = catalog.sizes;
  const save = () => {
    const prices = Object.entries(values)
      .filter(([, v]) => v.trim() !== "")
      .map(([k, v]) => {
        const [flavorId, sizeId] = k.split("|");
        return { flavorId, sizeId: Number(sizeId), price: Number(v.replace(/\D/g, "")) };
      });
    run(() => saveCustomerPrices(row.id, prices), onDone);
  };
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-gold/40 bg-gold/10 p-3">
      <p className="text-sm text-brown">
        Harga khusus untuk &quot;{row.name}&quot;. Kosongkan kalau pakai harga {tierName ? `golongan ${tierName}` : "umum"} (tampil
        abu-abu). Harga ini otomatis dipakai saat mencatat nota toko ini.
      </p>
      {catalog.flavors.length === 0 || sizes.length === 0 ? (
        <p className="text-sm text-ink/60">Belum ada rasa atau ukuran.</p>
      ) : (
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
              {catalog.flavors.map((f) => (
                <tr key={f.id} className="border-t border-brown/10">
                  <td className="py-1.5 pr-3 font-medium text-ink">{f.name}</td>
                  {sizes.map((s) => {
                    const k = `${f.id}|${s.id}`;
                    const list = tierList?.[k] ?? catalog.list[k];
                    return (
                      <td key={s.id} className="px-1 py-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={values[k] ?? ""}
                          onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
                          placeholder={list != null ? list.toLocaleString("id-ID") : "-"}
                          aria-label={`Harga ${f.name} ${s.label}`}
                          className={`${inputClass} w-28 text-right tabular-nums`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="button" onClick={save} disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan harga
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </div>
  );
}

function MergeForm({
  row,
  others,
  suggested,
  onCancel,
  onDone,
}: {
  row: CustomerRow;
  others: CustomerRow[];
  suggested?: number;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [target, setTarget] = useState(suggested ? String(suggested) : "");
  const { pending, error, run } = useAction();
  const chosen = others.find((o) => String(o.id) === target);
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-gold/40 bg-gold/10 p-3">
      <p className="text-sm text-brown">
        Pindahkan {row.receipts} nota{row.openings ? ` dan ${row.openings} saldo awal` : ""} &quot;{row.name}&quot; ke toko:
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select
          label="Gabungkan ke"
          value={target}
          onChange={setTarget}
          placeholder="Pilih toko tujuan"
          options={[...others].sort((a, b) => a.name.localeCompare(b.name)).map((o) => ({ value: String(o.id), label: o.name }))}
          className="min-w-0 flex-1"
        />
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
            Batal
          </button>
          <button
            type="button"
            disabled={pending || !chosen}
            onClick={() => {
              if (chosen && window.confirm(`Gabungkan "${row.name}" ke "${chosen.name}"? "${row.name}" dihapus dari daftar.`)) {
                run(() => mergeCustomer(row.id, chosen.id), onDone);
              }
            }}
            className={buttonClass()}
          >
            {pending ? <Spinner className="h-4 w-4" /> : <FiGitMerge />} Gabungkan
          </button>
        </div>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </div>
  );
}
