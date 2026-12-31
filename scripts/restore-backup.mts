// Put a downloaded backup (Akun or Google Sheets page → "Unduh cadangan")
// back into a database.
//
//   pnpm backup:restore --file cadangan-….jsonl.gz --check     only reads the file
//   pnpm backup:restore --file cadangan-….jsonl.gz             rehearsal: restores, compares, undoes it
//   … --write --replace-everything                             REPLACES ALL DATA with the backup
//
// Production: node scripts/with-env.mjs .env.prod "pnpm backup:restore --file …"
import "./load-env.mjs";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseBackup } from "../src/lib/backup/format";
import type { SqlNumber } from "../src/lib/database-provider";

const flag = (name: string) => process.argv.includes(`--${name}`);
const at = process.argv.indexOf("--file");
if (at < 0) {
  console.error("--file <cadangan-….jsonl.gz> is required");
  process.exit(1);
}
const backup = parseBackup(gunzipSync(readFileSync(process.argv[at + 1])).toString("utf8"));
console.log(`Backup of ${backup.header.createdAt}, migration ${backup.header.migration}: ${backup.total} rows`);
for (const [t, rows] of backup.rows) if (rows.length) console.log(`  ${t.padEnd(22)} ${rows.length}`);
if (flag("check")) process.exit(0);

const { prisma } = await import("../src/lib/prisma");
const { hasDemoMarker } = await import("../src/lib/demo/guard");
const { resetSequences, restore } = await import("../src/lib/backup/database");
if ((await hasDemoMarker(prisma)) && !flag("allow-demo")) {
  console.error("\nThis is the DEMO database (public). A real backup must not be restored here.");
  process.exit(1);
}
const write = flag("write");
if (write && !flag("replace-everything")) {
  console.error("\n--write deletes everything in the database first. Add --replace-everything to confirm.");
  process.exit(1);
}

class Undo extends Error {}
try {
  await prisma.$transaction(
    async (tx) => {
      await restore(tx, backup);
      for (const [t, rows] of backup.rows) {
        const [{ n }] = await tx.$queryRawUnsafe<{ n: SqlNumber }[]>(`SELECT COUNT(*) AS n FROM "${t}"`);
        if (Number(n) !== rows.length) throw new Error(`${t}: ${n} rows restored instead of ${rows.length}`);
      }
      if (!write) throw new Undo();
      await resetSequences(tx);
    },
    { timeout: 300_000, maxWait: 15_000 },
  );
  console.log("\nRestored.");
} catch (e) {
  if (!(e instanceof Undo)) throw e;
  console.log("\nRehearsal passed: the backup can be restored. Everything was undone.");
} finally {
  await prisma.$disconnect();
}
