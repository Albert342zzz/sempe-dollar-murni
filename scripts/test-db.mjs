// Runs the database tests on each given server and compares what they read:
//
//   pnpm test:db postgresql://postgres:postgres@localhost:5432 mysql://root:test@localhost:3306
//
// Every run makes its own database on that server and removes it afterwards.
// The first server is the one the others must match.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const servers = process.argv.slice(2);
if (!servers.length) {
  console.error("Give one or more database servers, e.g. postgresql://postgres:postgres@localhost:5432");
  process.exit(1);
}
for (const s of servers) {
  if (!["localhost", "127.0.0.1"].includes(new URL(s).hostname)) {
    console.error("Only servers on this computer: the tests fill and empty a database.");
    process.exit(1);
  }
}

const work = process.env.DB_KEEP_DIR ?? mkdtempSync(join(tmpdir(), "test-db-"));
const name = `sempe_test_${process.pid}`;
// Windows: with the drive letter in lower case ("d:") vitest doesn't find the modules to mock.
const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const run = (command, env) => spawnSync(command, { cwd, shell: true, stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

// Before the run (`create`) and after it. Prisma makes the MySQL database itself.
async function resetDatabase(server, create) {
  const require = createRequire(import.meta.url);
  const url = new URL(server);
  if (url.protocol.startsWith("postgres")) {
    const { Client } = require("pg");
    const client = new Client({ connectionString: new URL("/postgres", server).href });
    await client.connect();
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    // UTF-8 whatever the server's own setting is, like Supabase.
    if (create) await client.query(`CREATE DATABASE "${name}" ENCODING 'UTF8' LOCALE 'C' TEMPLATE template0`);
    await client.end();
  } else {
    const mariadb = createRequire(require.resolve("@prisma/adapter-mariadb"))("mariadb");
    const connection = await mariadb.createConnection({
      host: url.hostname, port: Number(url.port) || 3306, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), allowPublicKeyRetrieval: true,
    });
    await connection.query(`DROP DATABASE IF EXISTS \`${name}\``);
    await connection.end();
  }
}

let ok = true;
const folders = [];
for (const [i, server] of servers.entries()) {
  const url = new URL(`/${name}`, server).href;
  const env = { DATABASE_URL: url, DIRECT_URL: url, DB_RECORD_DIR: join(work, String(i)) };
  console.log(`\n=== ${new URL(server).protocol}//…:${new URL(server).port}`);
  try {
    await resetDatabase(server, true);
    // The schema on the server must also be the schema in the code.
    const passed =
      run("pnpm exec prisma generate", env) &&
      run("pnpm exec prisma migrate deploy", env) &&
      run(`pnpm exec prisma migrate diff --from-config-datasource --to-schema ${url.startsWith("mysql") ? "prisma/mysql/schema.prisma" : "prisma/schema.prisma"} --exit-code`, env) &&
      run("pnpm exec vitest run --config vitest.db.config.ts", env);
    ok &&= passed;
  } finally {
    await resetDatabase(server, false);
  }
  folders.push(env.DB_RECORD_DIR);
}

const read = (folder) => new Map(readdirSync(folder).map((f) => [f, readFileSync(join(folder, f), "utf8")]));
if (ok && folders.length > 1) {
  const first = read(folders[0]);
  for (const [i, folder] of folders.entries()) {
    if (i === 0) continue;
    const other = read(folder);
    const different = [...new Set([...first.keys(), ...other.keys()])].filter((f) => first.get(f) !== other.get(f));
    console.log(`\n${servers[i].split("@").pop()}: ${different.length ? `${different.length} of ${first.size} results DIFFER` : `all ${first.size} results are the same`}`);
    for (const f of different) {
      ok = false;
      const [a, b] = [first.get(f)?.split("\n") ?? [], other.get(f)?.split("\n") ?? []];
      const line = a.findIndex((l, n) => l !== b[n]);
      console.log(`  ${f}, line ${line + 1}:\n    ${servers[0].split(":")[0]}: ${a[line]?.trim()}\n    ${servers[i].split(":")[0]}: ${b[line]?.trim()}`);
    }
  }
}
if (!process.env.DB_KEEP_DIR) rmSync(work, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
