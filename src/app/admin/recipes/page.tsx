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

  return <RecipeManager data={data} runs={runs} alertSince={daysBefore(today, 30)} />;
}
