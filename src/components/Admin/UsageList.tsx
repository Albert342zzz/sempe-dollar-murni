// "This is what goes out of stock": one line per material with what stays.
// Shared by Catat Produksi (ingredients, packaging) and "Ubah kemasan".

import Link from "next/link";
import { formatPacks, formatQty, type Pack } from "@/lib/materials";
import type { packagingUse, UsageRow } from "@/lib/production";

export const qtyWithPacks = (qty: number, unit: string, pack: Pack | null) => {
  const packs = formatPacks(qty, unit, pack);
  return packs ? `${formatQty(qty)} ${unit} (${packs})` : `${formatQty(qty)} ${unit}`;
};

// `soft` (packaging): a shortage is only a reminder, saving goes on; and no
// "0,05 rol" for a handful of labels.
export function UsageRows({ rows, soft = false }: { rows: UsageRow[]; soft?: boolean }) {
  return (
    <ul className="divide-y divide-brown/10">
      {rows.map((r) => {
        const short = r.after < 0;
        const tone = soft ? "text-amber-900" : "text-red-700";
        return (
          <li key={r.materialId} className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-base md:text-sm ${short ? (soft ? "bg-amber-50" : "bg-red-50") : ""}`}>
            <span className="min-w-0 flex-1 font-medium text-ink">{r.name}</span>
            <span className="tabular-nums text-ink">−{qtyWithPacks(r.qty, r.unit, soft && r.pack && r.qty < r.pack.size ? null : r.pack)}</span>
            <span className={`w-full text-sm tabular-nums sm:w-auto md:text-xs ${short ? `font-medium ${tone}` : "text-ink/60"}`}>
              {short ? (
                <>
                  stok {formatQty(Math.max(0, r.available))} {r.unit}, kurang {formatQty(-r.after)} {r.unit} ·{" "}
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
  );
}

// The packaging part, with a line for what can't be taken out of stock yet.
export function PackagingUsage({ use, sizeLabel }: { use: ReturnType<typeof packagingUse>; sizeLabel: Map<number, string> }) {
  const { rows, uncounted, unsetSizes } = use;
  if (!rows.length && !uncounted.length && !unsetSizes.length) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-brown/10 bg-cream">
      <p className="bg-cream-soft px-3 py-2 text-base font-medium text-ink md:text-sm">Kemasan yang dipotong dari stok</p>
      {rows.length > 0 && <UsageRows rows={rows} soft />}
      {(uncounted.length > 0 || unsetSizes.length > 0) && (
        <div className="space-y-1 border-t border-brown/10 px-3 py-2 text-sm text-ink/70 md:text-xs">
          {uncounted.length > 0 && (
            <p>
              Belum dipotong karena stoknya belum pernah dihitung: {uncounted.join(", ")}.{" "}
              <Link href="/admin/materials" className="font-medium text-terracotta underline">
                Isi stoknya
              </Link>
            </p>
          )}
          {unsetSizes.length > 0 && (
            <p>
              Kemasan untuk {unsetSizes.map((id) => sizeLabel.get(id) ?? "?").join(", ")} belum diatur.{" "}
              <Link href="/admin/recipes" className="font-medium text-terracotta underline">
                Atur kemasan
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
