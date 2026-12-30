// Import the monthly history of an old bookkeeping workbook into ArchiveMonth.
//
//   pnpm archive:import --file "<workbook.xlsx>" --map private/archive-mapping.json --before 2026-01
//   … add --write to save (without it nothing is written: a dry run with a report)
//
// The mapping file says where the history blocks are (header text, column
// offsets); keep it outside git, it names the workbook's own headers.
// --before is required: months from that month on are never imported, so the
// detailed books (and the live year) stay untouched.
//
// Production: node scripts/with-env.mjs .env.prod "pnpm archive:import … --write"
import "./load-env.mjs";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import * as XLSX from "xlsx";
import { readBlock, missingMonths, type BlockSpec, type BlockResult } from "../src/lib/archive/blocks";
import { buildArchive, type ArchiveBlocks } from "../src/lib/archive/build";
import { COST_KEYS, costTotal } from "../src/lib/archive/types";

type Mapping = {
  sheet: string;
  blocks: { books?: BlockSpec; sizes?: BlockSpec; production?: BlockSpec };
  sizeAliases?: Record<string, string>;
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

const file = arg("file") ?? fail("--file <workbook.xlsx> is required");
const map = arg("map") ?? fail("--map <mapping.json> is required");
const beforeArg = arg("before") ?? fail("--before YYYY-MM is required (first month NOT to import)");
const m = /^(\d{4})-(\d{2})$/.exec(beforeArg) ?? fail("--before must look like 2026-01");
const before = { year: Number(m[1]), month: Number(m[2]) };
const write = flag("write");

const mapping = JSON.parse(readFileSync(map, "utf8")) as Mapping;
// The ESM build of SheetJS has no file access of its own: read the bytes here.
const wb = XLSX.read(readFileSync(file));
const ws = wb.Sheets[mapping.sheet] ?? fail(`Sheet "${mapping.sheet}" not found. Sheets: ${wb.SheetNames.join(", ")}`);

const blocks: ArchiveBlocks = {};
for (const [name, spec] of Object.entries(mapping.blocks) as [keyof ArchiveBlocks, BlockSpec][]) {
  blocks[name] = readBlock(ws, spec);
}

// ---- quality report ---------------------------------------------------------
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;
console.log(`\nWorkbook: ${basename(file)} · sheet ${mapping.sheet} · months before ${beforeArg}\n`);
for (const [name, b] of Object.entries(blocks) as [string, BlockResult][]) {
  if (!b.anchor) {
    console.log(`[${name}] NOT FOUND (check the anchor text in the mapping)`);
    continue;
  }
  const first = b.rows[0];
  const last = b.rows[b.rows.length - 1];
  const gaps = missingMonths(b.rows);
  console.log(`[${name}] header ${b.anchor}: ${b.rows.length} months, ${first.year}-${first.month} .. ${last.year}-${last.month}`);
  console.log(`   missing ${gaps.length}: ${gaps.join(" ") || "-"}`);
  console.log(`   to check ${b.issues.length}:`);
  for (const i of b.issues) console.log(`     row ${i.row + 1} "${i.label}": ${i.problem}`);
}

const rows = buildArchive(blocks, { sizeAliases: mapping.sizeAliases, before });
console.log(`\nPer year (to import):`);
const years = [...new Set(rows.map((r) => r.year))];
for (const y of years) {
  const ys = rows.filter((r) => r.year === y);
  const sales = ys.reduce((s, r) => s + (r.sales ?? 0), 0);
  const costs = ys.reduce((s, r) => s + costTotal(r.costs), 0);
  const pcs = ys.reduce((s, r) => s + Object.values(r.sizeQty ?? {}).reduce((a, b) => a + b, 0), 0);
  console.log(`  ${y}: ${ys.length} months · sales ${rp(sales)} · costs ${rp(costs)} · sold ${pcs} pcs`);
}
const sizeNames = [...new Set(rows.flatMap((r) => [...Object.keys(r.sizeQty ?? {}), ...Object.keys(r.production?.bySize ?? {})]))];
console.log(`\nSize labels: ${sizeNames.join(", ")}`);
console.log(`Cost keys used: ${COST_KEYS.filter((k) => rows.some((r) => r.costs?.[k])).join(", ")}`);

if (!rows.length) fail("\nNo months found: is this the right workbook, and does the mapping fit it? Nothing written.");
if (!write) {
  console.log(`\nDry run: nothing written. Add --write to save ${rows.length} months.`);
  process.exit(0);
}

// ---- write ------------------------------------------------------------------
const { prisma } = await import("../src/lib/prisma");
const { hasDemoMarker } = await import("../src/lib/demo/guard");
if ((await hasDemoMarker(prisma)) && !flag("allow-demo")) {
  fail("This is the DEMO database (public). Real history should go to production; add --allow-demo only for test data.");
}
const source = `${basename(file)} · ${mapping.sheet}`;
await prisma.$transaction(
  rows.map((r) =>
    prisma.archiveMonth.upsert({
      where: { year_month: { year: r.year, month: r.month } },
      create: { year: r.year, month: r.month, sales: r.sales ?? null, costs: r.costs ?? undefined, sizeQty: r.sizeQty ?? undefined, production: r.production ?? undefined, source },
      update: { sales: r.sales ?? null, costs: r.costs ?? undefined, sizeQty: r.sizeQty ?? undefined, production: r.production ?? undefined, source, importedAt: new Date() },
    }),
  ),
);
console.log(`\nSaved ${rows.length} months to ArchiveMonth.`);
await prisma.$disconnect();
