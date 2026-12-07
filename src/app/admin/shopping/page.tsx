import { loadHppData } from "@/lib/hpp-data";
import { getProductionPlan, type ProductPlanItem } from "@/lib/production-plan";
import { monthLabel } from "@/lib/months";
import { todayWib } from "@/lib/materials";
import type { PlannedProduct } from "@/lib/hpp";
import ShoppingPlanner from "@/components/Admin/ShoppingPlanner";

export const dynamic = "force-dynamic";

export default async function ShoppingPage() {
  const [data, plan] = await Promise.all([loadHppData(), getProductionPlan()]);

  // Sales reports store names, so match them back to products.
  const flavorIds = new Map(data.flavors.map((f) => [f.name.toLowerCase(), f.id]));
  const sizeIds = new Map(data.sizes.map((s) => [s.label.toLowerCase(), s.id]));
  function match(items: ProductPlanItem[]) {
    const products: PlannedProduct[] = [];
    const unknown: string[] = [];
    for (const p of items) {
      if (p.recommended <= 0) continue;
      const flavorId = flavorIds.get(p.flavor.toLowerCase());
      const sizeId = sizeIds.get(p.size.toLowerCase());
      if (flavorId && sizeId) products.push({ flavorId, sizeId, qty: p.recommended });
      else unknown.push(`${p.flavor} ${p.size} (${p.recommended} pcs)`);
    }
    return { products, unknown };
  }

  // The plan covers the month after the latest report, which may be long past.
  const [year, month] = todayWib().split("-").map(Number);
  const current = [
    monthLabel(month, year),
    month === 12 ? monthLabel(1, year + 1) : monthLabel(month + 1, year),
  ];
  const stale = plan.nextLabel !== null && !current.includes(plan.nextLabel);

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-ink">
          Daftar Belanja{plan.nextLabel ? ` ${plan.nextLabel}` : ""}
        </h1>
        <p className="text-sm text-ink/60">
          Kebutuhan bahan dari rencana produksi dan resep, dikurangi sisa stok.
        </p>
      </div>
      {stale && (
        <p className="mb-6 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink/70">
          Laporan penjualan terakhir sudah lama, jadi rencana ini masih untuk{" "}
          {plan.nextLabel}. Unggah laporan terbaru supaya jumlahnya sesuai.
        </p>
      )}
      <ShoppingPlanner
        data={data}
        forecast={match(plan.byProduct)}
        recent={match(plan.recentByProduct)}
      />
    </div>
  );
}
