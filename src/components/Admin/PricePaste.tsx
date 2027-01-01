"use client";

// "Tempel daftar harga": paste a whole price list, check it, save it.

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiClipboard } from "react-icons/fi";
import { savePricePaste } from "@/app/admin/products/actions";
import Button from "@/components/Button";
import { formatRupiah } from "@/lib/flavors";
import { parsePricePaste, PASTE_MAX } from "@/lib/price-paste";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import { inputClass } from "./MaterialForms";
import type { TierInfo } from "./PriceTiers";

const EXAMPLE = "Harga Eceran\nRasa | 230gr | 500gr\nWijen | 10.000 | 20.000\nKeju, Kopi | 12.000 | 24.000";

export default function PricePaste({
  flavors,
  sizes,
  generalPrices,
  tiers,
  onSaved,
}: {
  flavors: { id: string; name: string }[];
  sizes: { id: number; label: string }[];
  generalPrices: Record<string, number>; // "flavorId|sizeId" -> price
  tiers: TierInfo[];
  onSaved: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const paste = useMemo(() => parsePricePaste(text, flavors, sizes), [text, flavors, sizes]);
  const flavorName = new Map(flavors.map((f) => [f.id, f.name]));
  const sizeId = new Map(sizes.map((s) => [s.label, s.id]));
  const count = paste.lists.reduce((n, l) => n + l.prices.length, 0);

  const save = () => {
    setError(null);
    start(async () => {
      try {
        const res = await savePricePaste(text);
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        start(() => {
          setOpen(false);
          setText("");
          setSaved(true);
          router.refresh();
          onSaved();
        });
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };

  if (!open) {
    return (
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button
          variant="soft"
          onClick={() => {
            setOpen(true);
            setSaved(false);
          }}
        >
          <FiClipboard aria-hidden /> Tempel daftar harga
        </Button>
        {saved && <span role="status" className="text-base font-medium text-olive sm:text-sm">✓ Harga tersimpan</span>}
      </div>
    );
  }

  return (
    <section aria-label="Tempel daftar harga" className="mb-5 space-y-4 rounded-2xl border border-brown/15 bg-cream-soft/60 p-4">
      <label className="block">
        <span className="mb-1 block text-base font-semibold text-ink">Tempel daftar harga di sini</span>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          rows={8}
          maxLength={PASTE_MAX}
          placeholder={EXAMPLE}
          className={`${inputClass} font-mono`}
        />
        <span className="mt-1 block text-sm text-ink/60">Harga yang tidak ditulis tidak berubah.</span>
      </label>

      {text.trim() !== "" &&
        (paste.problems.length > 0 ? (
          <ul role="alert" className="space-y-1 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900 sm:text-sm">
            {paste.problems.slice(0, 8).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <div className="space-y-4">
            {paste.newSizes.length > 0 && (
              <p className="rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900 sm:text-sm">
                Ukuran baru yang akan ditambahkan: <b>{paste.newSizes.join(", ")}</b>
              </p>
            )}
            {paste.lists.map((l) => {
              const tier = l.name === null ? undefined : tiers.find((t) => t.name.toLowerCase() === l.name!.toLowerCase());
              const old = l.name === null ? generalPrices : (tier?.prices ?? {});
              return (
                <div key={l.name ?? ""}>
                  <h3 className="mb-1 text-base font-semibold text-ink">
                    {tier?.name ?? l.name ?? GENERAL_TIER_LABEL}
                    {l.name !== null && !tier && <span className="font-normal text-ink/60"> (golongan baru)</span>}
                  </h3>
                  <ul className="max-h-80 divide-y divide-brown/10 overflow-y-auto rounded-xl bg-white/60 px-4">
                    {l.prices.map((p) => {
                      const was = old[`${p.flavorId}|${sizeId.get(p.sizeLabel)}`];
                      return (
                        <li key={`${p.flavorId}|${p.sizeLabel}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-base sm:text-sm">
                          <span className="text-ink">
                            {flavorName.get(p.flavorId)} {p.sizeLabel}
                          </span>
                          <span className="text-ink/60 tabular-nums">
                            {was ? (was === p.price ? "tetap " : `${formatRupiah(was)} → `) : ""}
                            <b className="text-ink">{formatRupiah(p.price)}</b>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}

      {error && <p role="alert" className="text-base text-terracotta sm:text-sm">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {/* Keeps the focus in the text: losing it brings the phone's bottom bar
            back between press and release, and the tap would land on that. */}
        <Button onMouseDown={(e) => e.preventDefault()} onClick={save} loading={pending} disabled={count === 0 || paste.problems.length > 0}>
          Simpan {count > 0 && paste.problems.length === 0 ? `${count} harga` : ""}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
          Batal
        </Button>
      </div>
    </section>
  );
}
