import { FiArrowRight, FiTrendingDown, FiTrendingUp } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import type { ProductImpact } from "@/lib/hpp";

const rp = (n: number) => formatRupiah(Math.round(n));
const pct = (n: number) => `${Math.round(n * 100)}%`;

// "naik 2×", "naik 45%", "turun 20%".
export function changeText(change: number): string {
  if (change >= 1) return `naik ${(Math.round((change + 1) * 10) / 10).toLocaleString("id-ID")}×`;
  return `${change > 0 ? "naik" : "turun"} ${pct(Math.abs(change))}`;
}

export function ChangeBadge({ change }: { change: number }) {
  const up = change > 0;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        up ? "bg-red-100 text-red-700" : "bg-olive/15 text-olive"
      }`}
    >
      {up ? <FiTrendingUp aria-hidden /> : <FiTrendingDown aria-hidden />}
      {changeText(change)}
    </span>
  );
}

export function marginTone(margin: number | null) {
  if (margin === null) return "text-ink/50";
  if (margin < 0) return "text-red-600";
  return margin < 0.2 ? "text-brown" : "text-olive";
}

const marginLabel = (m: number | null) => (m === null ? "-" : pct(m));

// Products whose HPP moves with one material's price, lowest margin first.
export function ImpactList({
  products,
  limit,
}: {
  products: ProductImpact[];
  limit?: number;
}) {
  if (products.length === 0) {
    return (
      <p className="text-sm text-ink/50">
        Bahan ini belum dipakai di resep atau kemasan yang HPP-nya lengkap.
      </p>
    );
  }
  const shown = limit ? products.slice(0, limit) : products;
  return (
    <div>
      <ul className="divide-y divide-brown/10 text-sm">
        {shown.map((p) => (
          <li
            key={`${p.flavorId}:${p.sizeId}`}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2"
          >
            <span className="font-medium text-ink">
              {p.flavor} <span className="font-normal text-ink/60">{p.size}</span>
            </span>
            <span className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
              <span className="text-ink/60">
                HPP {rp(p.before)}{" "}
                <FiArrowRight className="inline align-[-2px]" aria-label="menjadi" />{" "}
                <b className="text-ink">{rp(p.after)}</b>
              </span>
              <span className="text-xs">
                Margin{" "}
                <span className={marginTone(p.marginBefore)}>
                  {marginLabel(p.marginBefore)}
                </span>{" "}
                <FiArrowRight className="inline align-[-2px]" aria-label="menjadi" />{" "}
                <b className={marginTone(p.marginAfter)}>{marginLabel(p.marginAfter)}</b>
              </span>
            </span>
          </li>
        ))}
      </ul>
      {limit && products.length > limit && (
        <p className="pt-1 text-xs text-ink/50">
          +{products.length - limit} produk lain
        </p>
      )}
    </div>
  );
}
