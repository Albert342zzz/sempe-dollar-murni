// Import the cost history (HPP, selling prices and material prices per month)
// from one JSON file into ArchiveCost, for the yearly HPP chart.
//
//   pnpm costs:import --file private/cost-history.json            only reads and checks the file
//   pnpm costs:import --file private/cost-history.json --write    saves it
//
// The format: docs/examples/costs.json. Keep the real file in /private
// (git-ignored). Flavors, sizes and materials must have the web's names, so the
// web's own numbers continue the same line. Running it again replaces the
// months in the file and leaves other months alone.
//
// Production: node scripts/with-env.mjs .env.prod "pnpm costs:import --file … --write"
import "./load-env.mjs";
import { readFileSync } from "node:fs";
import { costHistory, parseCostMonths } from "../src/lib/archive/costs";

const flag = (name: string) => process.argv.includes(`--${name}`);
const at = process.argv.indexOf("--file");
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

const file = (at >= 0 ? process.argv[at + 1] : undefined) ?? fail("--file <costs.json> is required");
const input = JSON.parse(readFileSync(file, "utf8")) as { source?: string };
const { months, problems } = parseCostMonths(input);
if (problems.length) fail(`The file has ${problems.length} problem(s):\n  ${problems.join("\n  ")}`);

const { products, materials } = costHistory(months, []);
console.log(`\n${months.length} months`);
for (const s of [...products, ...materials]) {
  const known = s.years.filter((y) => y.cost !== null);
  console.log(`  ${`${s.label} · ${s.unit}`.padEnd(30)} ${known.length} years, ${known[0].year}-${s.last.year}`);
}

if (!flag("write")) {
  console.log("\nThe file is valid. Nothing was read from or written to a database; add --write to save.");
  process.exit(0);
}

const { prisma } = await import("../src/lib/prisma");
const { hasDemoMarker } = await import("../src/lib/demo/guard");
if ((await hasDemoMarker(prisma)) && !flag("allow-demo")) {
  await prisma.$disconnect();
  fail("\nThis is the DEMO database (public). Real history belongs in production; add --allow-demo only for made-up data.");
}
const source = input.source ?? "costs.json";
await prisma.$transaction(
  months.map((m) => {
    const data = { products: m.products, materials: m.materials, source, importedAt: new Date() };
    return prisma.archiveCost.upsert({
      where: { year_month: { year: m.year, month: m.month } },
      create: { year: m.year, month: m.month, ...data },
      update: data,
    });
  }),
);
console.log(`\nSaved ${months.length} months to ArchiveCost.`);
await prisma.$disconnect();
