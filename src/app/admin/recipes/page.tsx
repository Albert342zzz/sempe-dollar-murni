import { loadHppData, loadProductionCosts } from "@/lib/hpp-data";
import { daysBefore, todayWib } from "@/lib/materials";
import RecipeManager from "@/components/Admin/RecipeManager";

export const dynamic = "force-dynamic";

export default async function RecipesPage() {
  const today = todayWib();
  const [data, runs] = await Promise.all([
    loadHppData(),
    loadProductionCosts(daysBefore(today, 365)),
  ]);

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-ink">Resep &amp; HPP</h1>
        <p className="text-sm text-ink/60">
          Isi resep tiap rasa dan kemasan tiap ukuran. HPP dan untung dihitung
          otomatis dari harga pembelian bahan.
        </p>
      </div>
      <RecipeManager data={data} runs={runs} alertSince={daysBefore(today, 30)} />
    </div>
  );
}
