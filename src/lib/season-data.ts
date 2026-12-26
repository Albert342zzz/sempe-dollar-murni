import { prisma } from "@/lib/prisma";
import { salesByMonthAndYear } from "@/lib/archive/data";
import { loadHppData } from "@/lib/hpp-data";
import { LEBARAN, defaultStart, pastSeasons, seasonProgress, seasonShopping, seasonYear, type SeasonPlan, type SeasonTarget } from "@/lib/season";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function loadSeason(today: string) {
  const year = seasonYear(today);
  if (year === null) return null;

  const [row, hpp, sales] = await Promise.all([
    prisma.seasonPlan.findUnique({ where: { year } }),
    loadHppData(),
    salesByMonthAndYear(),
  ]);
  const plan: SeasonPlan | null = row && {
    year,
    lebaran: iso(row.lebaran),
    start: iso(row.start),
    targets: row.targets as SeasonTarget[],
  };
  const past = pastSeasons(new Map(sales.months.map((m) => [`${m.year}-${String(m.month).padStart(2, "0")}`, m.amount])), year);
  const base = { year, flavors: hpp.flavors, past };
  if (!plan) {
    const lebaran = LEBARAN[year];
    return { ...base, plan: null, empty: { year, lebaran, start: defaultStart(lebaran), targets: [] } satisfies SeasonPlan };
  }

  const runs = await prisma.production.findMany({
    where: { date: { gte: row!.start, lt: row!.lebaran } },
    select: { flavorId: true, date: true, batches: true },
  });
  const progress = seasonProgress(
    plan,
    runs.map((r) => ({ flavorId: r.flavorId, date: iso(r.date), batches: Number(r.batches) })),
    today,
  );
  const recipes = new Map(hpp.recipes.filter((r) => r.items.length > 0).map((r) => [r.flavorId, r]));
  const shopping = seasonShopping(progress.flavors, recipes, new Map(hpp.materials.map((m) => [m.id, m])));
  return { ...base, plan, progress, shopping };
}
