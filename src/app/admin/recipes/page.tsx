import { loadCostHistory } from "@/lib/archive/costs-data";
import { loadHppData, loadProductionCosts } from "@/lib/hpp-data";
import { daysBefore, todayWib } from "@/lib/materials";
import RecipeManager from "@/components/Admin/RecipeManager";

export const dynamic = "force-dynamic";

export default async function RecipesPage() {
  const today = todayWib();
  const profitDays = 90;
  const [data, runs, yearly] = await Promise.all([
    loadHppData(),
    loadProductionCosts(daysBefore(today, 365)),
    loadCostHistory(),
  ]);

  return <RecipeManager data={data} runs={runs} yearly={yearly} alertSince={daysBefore(today, 30)} profitDays={profitDays} profitSince={daysBefore(today, profitDays)} />;
}
