// Makes prisma/mysql/schema.prisma from prisma/schema.prisma, so there is one
// schema to edit, and writes the MySQL migration for what changed:
//
//   pnpm db:mysql <name_of_the_change>
//
// No database is needed. Read the migration before committing it, and add by
// hand what Prisma can't know (new default rows, CHECK rules).
// scripts/mysql-schema.test.ts fails when this was forgotten.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Columns that ignore upper and lower case, when searched with anyCase() or
// sorted by name. All other text is compared exactly, as on PostgreSQL. Prisma
// can't say this in the schema: it is written in the migrations.
export const ANY_CASE = {
  Employee: ["name"],
  ExpenseCategory: ["name"],
  Material: ["name"],
  PriceTier: ["name"],
  SalesCustomer: ["name"],
  UserInvite: ["email"],
  UserProfile: ["email"],
};

const HEADER = `// MADE BY scripts/mysql-schema.mjs FROM prisma/schema.prisma: don't edit it here.
// Change that file, then run: pnpm db:mysql <name_of_the_change>
`;

// Column names in a list like [customerId, flavorId], or fields: [flavorId].
const names = (list) => list.split(",").map((s) => s.trim().replace(/\(.*$/, "")).filter(Boolean);

export function mysqlSchema(source) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let model = []; // the lines of the model being read
  let inModel = false;
  for (const line of lines) {
    if (/^model \w+ \{/.test(line)) inModel = true;
    if (!inModel) {
      out.push(line);
      continue;
    }
    model.push(line);
    if (line === "}") {
      out.push(...mysqlModel(model));
      model = [];
      inModel = false;
    }
  }
  return (HEADER + "\n" + out.join("\n"))
    .replace('provider = "postgresql"', 'provider = "mysql"')
    .replace('"../src/generated/prisma"', '"../../src/generated/prisma"');
}

function mysqlModel(lines) {
  const text = lines.map((l) => l.replace(/\/\/.*$/, "")).join("\n");
  // MySQL can only index text of a limited length, so these stay VARCHAR(191).
  const keys = new Set();
  for (const m of text.matchAll(/@@(?:index|unique|id)\(\[([^\]]+)\]/g)) names(m[1]).forEach((n) => keys.add(n));
  for (const m of text.matchAll(/fields: \[([^\]]+)\]/g)) names(m[1]).forEach((n) => keys.add(n));

  return lines.map((line) => {
    const m = /^(\s+)(\w+)(\s+)(\w+)(\[\]|\?)?(.*)$/.exec(line);
    if (!m || line.trim().startsWith("//") || line.trim().startsWith("@@")) return line;
    const [, indent, name, gap, type, mark = "", rest] = m;
    const [attributes, ...comment] = rest.split(/(?=\/\/)/);
    const put = (newType, attribute) =>
      `${indent}${name}${gap}${[newType, attributes.trim(), attribute, comment.join("")].filter(Boolean).join(" ")}`;

    if (type === "Int" && mark === "[]") return put("Json"); // a list of numbers
    if (type !== "String") return line;
    if (attributes.includes("@db.Uuid")) return line.replace("@db.Uuid", "@db.Char(36)");
    if (/@id\b|@unique\b/.test(attributes) || keys.has(name)) return line; // VARCHAR(191)
    // TEXT can't have a default value, so those get a long VARCHAR.
    return put(`String${mark}`, attributes.includes("@default") ? "@db.VarChar(1000)" : "@db.Text");
  });
}

// Prisma's SQL with the text rules above: exact comparison by default, and
// the ANY_CASE columns ignoring case.
export function mysqlMigration(sql) {
  let table = "";
  return sql
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      table = /^(?:CREATE|ALTER) TABLE `(\w+)`/.exec(line)?.[1] ?? table;
      if (line.startsWith(") DEFAULT CHARACTER SET")) return ") DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;";
      return line.replace(/`(\w+)` (TEXT|VARCHAR\(\d+\))/, (all, column) =>
        ANY_CASE[table]?.includes(column) ? `${all} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci` : all,
      );
    })
    .join("\n");
}

function main(name) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const file = join(root, "prisma/mysql/schema.prisma");
  const next = mysqlSchema(readFileSync(join(root, "prisma/schema.prisma"), "utf8"));
  const before = existsSync(file) ? readFileSync(file, "utf8") : null;
  const work = mkdtempSync(join(tmpdir(), "mysql-schema-"));
  try {
    writeFileSync(join(work, "next.prisma"), next);
    if (before !== null) writeFileSync(join(work, "before.prisma"), before);
    const from = before === null ? ["--from-empty"] : ["--from-schema", join(work, "before.prisma")];
    const sql = execFileSync(
      process.execPath,
      [join(root, "node_modules/prisma/build/index.js"), "migrate", "diff", ...from, "--to-schema", join(work, "next.prisma"), "--script"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, DATABASE_URL: "mysql://unused@localhost/unused" } },
    );
    if (/^(CREATE|ALTER|DROP|RENAME)/m.test(sql)) {
      if (!/^[a-z0-9_]+$/.test(name ?? "")) throw new Error("The tables change, so give the migration a name: pnpm db:mysql add_something");
      const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
      const folder = join(root, "prisma/mysql/migrations", `${stamp}_${name}`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "migration.sql"), mysqlMigration(sql));
      const lock = join(root, "prisma/mysql/migrations/migration_lock.toml");
      if (!existsSync(lock)) writeFileSync(lock, 'provider = "mysql"\n');
      console.log(`Written: ${folder}`);
    }
    writeFileSync(file, next);
    console.log("prisma/mysql/schema.prisma is up to date.");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main(process.argv[2]);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
