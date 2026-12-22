// Run a command with the env vars from a specific file, overriding .env.dev.
// Used for production migrations while .env.dev points at the demo database:
//   node scripts/with-env.mjs .env.prod prisma migrate deploy
import { spawnSync } from "node:child_process";
import { config } from "dotenv";

const [file, ...cmd] = process.argv.slice(2);
if (!file || cmd.length === 0) {
  console.error("Usage: node scripts/with-env.mjs <env-file> <command...>");
  process.exit(1);
}

const { error } = config({ path: file, override: true, quiet: true });
if (error) {
  console.error(`Cannot read ${file}: ${error.message}`);
  process.exit(1);
}

// Show which database this hits (user contains the Supabase project ref), never the password.
try {
  const url = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "");
  console.log(`[${file}] database user: ${decodeURIComponent(url.username)}`);
} catch {
  console.log(`[${file}] no database URL found`);
}

const result = spawnSync(cmd.join(" "), { stdio: "inherit", shell: true });
process.exit(result.status ?? 1);
