// Import the opening data of a book year (prices, recipes, shops, counted
// stock, unpaid receipts, employees, kas) from one JSON file.
//
//   pnpm opening:import --file private/opening-2027.json --check   only reads the file
//   pnpm opening:import --file private/opening-2027.json           rehearsal: does everything
//                                                                  in a transaction, then undoes it
//   … --write        save it
//   … --overwrite    also replace values that differ in the web (default: keep them)
//   … --verbose      list every record, not only new and different ones
//
// The format: docs/examples/opening.json. Keep the real file in /private
// (git-ignored). Running it again is safe: equal records are left alone.
//
// Production: node scripts/with-env.mjs .env.prod "pnpm opening:import --file …"
import "./load-env.mjs";
import { readFileSync } from "node:fs";
import { parseOpening } from "../src/lib/opening/schema";
import type { Line, Report } from "../src/lib/opening/apply";

const flag = (name: string) => process.argv.includes(`--${name}`);
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

const file = arg("file") ?? fail("--file <opening.json> is required");
const parsed = parseOpening(JSON.parse(readFileSync(file, "utf8")));
if (!parsed.ok) fail(`The file has ${parsed.problems.length} problem(s):\n  ${parsed.problems.join("\n  ")}`);
const data = (parsed as Extract<typeof parsed, { ok: true }>).data;

console.log(`\nOpening data ${data.year}, stock counted on ${data.countDate}`);
for (const [section, rows] of Object.entries(data)) {
  if (Array.isArray(rows) && rows.length) console.log(`  ${section.padEnd(12)} ${rows.length}`);
}
if (data.kas !== undefined) console.log(`  ${"kas".padEnd(12)} Rp ${data.kas.toLocaleString("id-ID")}`);
if (flag("check")) {
  console.log("\nThe file is valid. Nothing was read from or written to a database.");
  process.exit(0);
}

const { prisma } = await import("../src/lib/prisma");
const { hasDemoMarker } = await import("../src/lib/demo/guard");
const { applyOpening } = await import("../src/lib/opening/apply");
if ((await hasDemoMarker(prisma)) && !flag("allow-demo")) {
  fail("\nThis is the DEMO database (public). Real data belongs in production; add --allow-demo only for made-up data.");
}

class Undo extends Error {}
const write = flag("write");
let report = { lines: [], problems: [] } as Report;
try {
  await prisma.$transaction(
    async (tx) => {
      report = await applyOpening(tx, data, { overwrite: flag("overwrite") });
      if (!write) throw new Undo();
    },
    { timeout: 180_000, maxWait: 15_000 },
  );
} catch (e) {
  if (!(e instanceof Undo)) {
    await prisma.$disconnect();
    throw e;
  }
}
await prisma.$disconnect();

const MARK: Record<Line["action"], string> = { new: "+", changed: "~", kept: "!", same: "=" };
const count = (lines: Line[], action: Line["action"]) => lines.filter((l) => l.action === action).length;
for (const section of new Set(report.lines.map((l) => l.section))) {
  const lines = report.lines.filter((l) => l.section === section);
  console.log(`\n${section}: ${count(lines, "new")} new, ${count(lines, "changed")} changed, ${count(lines, "kept")} different (kept), ${count(lines, "same")} the same`);
  for (const l of lines) if (l.action !== "same" || flag("verbose")) console.log(`  ${MARK[l.action]} ${l.label}${l.detail ? `: ${l.detail}` : ""}`);
}
if (report.problems.length) console.log(`\nTo check (${report.problems.length}), these were skipped:\n  ${report.problems.join("\n  ")}`);
if (count(report.lines, "kept")) console.log("\n! = the web has another value and keeps it. Add --overwrite to use the file's.");
console.log(write ? "\nSaved." : "\nRehearsal: everything was undone, nothing is saved. Add --write to save.");
