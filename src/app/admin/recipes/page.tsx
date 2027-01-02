import { loadCostHistory } from "@/lib/archive/costs-data";
import { loadGasBatches, loadGasPrice, loadHppData, loadProductionCosts } from "@/lib/hpp-data";
import { daysBefore, todayWib } from "@/lib/materials";
import { MATERIAL_KEY, nameKey } from "@/lib/cashbook";
import { isGasName } from "@/lib/gas-cost";
import { isWageName } from "@/lib/wage-cost";
import { prisma } from "@/lib/prisma";
import RecipeManager from "@/components/Admin/RecipeManager";

export const dynamic = "force-dynamic";

const HINT_DAYS = 30;

// What was spent on production in the last days, per name, to fill in a shared
// cost from what it really cost. Only the category marked "Masuk HPP": fuel or a
// driver is a cost of selling. Without wages and gas: those are automatic.
async function costHints(today: string) {
  const since = new Date(`${daysBefore(today, HINT_DAYS)}T00:00:00Z`);
  const [expenses, materials, made] = await Promise.all([
    prisma.expense.findMany({ where: { date: { gte: since }, category: { key: MATERIAL_KEY } }, select: { name: true, amount: true }, orderBy: [{ date: "desc" }, { id: "desc" }] }),
    prisma.material.findMany({ select: { name: true } }),
    prisma.production.aggregate({ where: { date: { gte: since } }, _sum: { batches: true } }),
  ]);
  const ingredients = new Set(materials.map((m) => nameKey(m.name)));
  const spent = new Map<string, { name: string; amount: number }>();
  for (const e of expenses) {
    if (isWageName(e.name) || isGasName(e.name)) continue;
    const key = nameKey(e.name);
    if (!ingredients.has(key)) spent.set(key, { name: spent.get(key)?.name ?? e.name, amount: (spent.get(key)?.amount ?? 0) + e.amount });
  }
  return {
    days: HINT_DAYS,
    batches: Number(made._sum.batches ?? 0),
    spent: [...spent.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)).slice(0, 8),
  };
}

export default async function RecipesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const today = todayWib();
  const profitDays = 90;
  const [data, runs, yearly, hints, gasPrice, gasBatches] = await Promise.all([
    loadHppData(),
    loadProductionCosts(daysBefore(today, 365)),
    loadCostHistory(),
    costHints(today),
    loadGasPrice(),
    loadGasBatches(),
  ]);

  return <RecipeManager data={data} costHints={hints} gas={{ price: gasPrice, batches: gasBatches }} startTab={tab} runs={runs} yearly={yearly} alertSince={daysBefore(today, 30)} profitDays={profitDays} profitSince={daysBefore(today, profitDays)} />;
}
