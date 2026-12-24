"use client";

import { useActionState, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import {
  updateFlavorPrices,
  type ActionState,
} from "@/app/admin/products/actions";
import Spinner from "@/components/Spinner";
import { buttonClass } from "@/components/Button";

type Size = { id: number; label: string };
type Flavor = { id: string; name: string };
// flavorId -> sizeId -> price
type Matrix = Record<string, Record<number, number>>;

const initial: ActionState = { ok: false };

export default function PriceMatrix({
  flavors,
  sizes,
  matrix,
}: {
  flavors: Flavor[];
  sizes: Size[];
  matrix: Matrix;
}) {
  const [state, action, pending] = useActionState(updateFlavorPrices, initial);
  const [open, setOpen] = useState<string | null>(null); // phones: the flavor shown

  return (
    <div>
      <p className="mb-5 text-sm text-ink/60">
        Harga umum tiap rasa dan ukuran. Dipakai di website (halaman produk &amp;
        checkout) dan untuk toko yang tidak masuk golongan harga mana pun.
      </p>

      <form action={action}>
        <div className="divide-y divide-brown/10">
          {flavors.map((f) => (
            <div
              key={f.id}
              role="group"
              aria-label={`Harga ${f.name}`}
              className="max-md:py-1 md:py-4 md:first:pt-0"
            >
              <button
                type="button"
                onClick={() => setOpen((o) => (o === f.id ? null : f.id))}
                aria-expanded={open === f.id}
                className="flex min-h-13 w-full items-center justify-between text-left text-base font-semibold text-ink md:hidden"
              >
                {f.name}
                <FiChevronDown className={`text-xl text-ink/40 transition ${open === f.id ? "rotate-180" : ""}`} aria-hidden />
              </button>
              <p className="mb-2 hidden font-medium text-ink md:block">{f.name}</p>
              <div className={`${open === f.id ? "grid" : "hidden"} grid-cols-2 gap-3 max-md:pb-4 md:grid md:grid-cols-4 md:gap-2 xl:grid-cols-8`}>
                {sizes.map((s) => (
                  <label key={s.id} className="block min-w-0">
                    <span className="mb-1 block text-xs text-ink/50">{s.label}</span>
                    <span className="flex items-center gap-1 rounded-lg border border-brown/20 bg-cream-soft px-2 transition focus-within:border-terracotta">
                      <span className="text-xs text-ink/40">Rp</span>
                      <input
                        name={`price_${f.id}_${s.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={500}
                        // A hidden field can't show the browser's message: open its flavor.
                        onInvalid={() => setOpen(f.id)}
                        defaultValue={matrix[f.id]?.[s.id] ?? 0}
                        className="w-full min-w-0 bg-transparent py-1.5 text-sm text-ink outline-none max-md:min-h-12 max-md:text-lg"
                      />
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className={buttonClass()}
          >
            {pending && <Spinner className="h-4 w-4" />}
            {pending ? "Menyimpan..." : "Simpan Harga"}
          </button>

          {state.ok && (
            <span className="text-sm font-medium text-olive">✓ Tersimpan</span>
          )}
          {state.error && (
            <span className="text-sm text-terracotta">{state.error}</span>
          )}
        </div>
      </form>
    </div>
  );
}
