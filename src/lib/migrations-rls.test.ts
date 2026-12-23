// Guard: every table the migrations create must have row level security on.
//
// With RLS on and no policies, Supabase's public Data API (the anon and
// authenticated roles) can neither read nor write a table. The app is
// unaffected: Prisma connects as the owner role, which bypasses RLS. Prisma
// never writes this line itself, so add it by hand to the same migration.sql
// that creates the table:
//
//   ALTER TABLE "Name" ENABLE ROW LEVEL SECURITY;
//
// The test replays prisma/migrations in order (create, rename, drop, enable,
// disable) and checks the tables that are left.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Migration = { name: string; sql: string };

// Migrations after this one must turn RLS on in the same file as their
// CREATE TABLE. Older tables got it later (enable_rls_all_tables, *_rls).
const STRICT_AFTER = "20261218100100_reminder_skips_rls";

const IDENT = String.raw`"?([A-Za-z_][A-Za-z0-9_]*)"?`;
const NAME = String.raw`(?:"?public"?\.)?${IDENT}`;
const ALTER = String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${NAME}\s+`;
const PATTERNS = {
  create: new RegExp(String.raw`\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}`, "gi"),
  drop: new RegExp(String.raw`\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?${NAME}`, "gi"),
  rename: new RegExp(ALTER + String.raw`RENAME\s+TO\s+${IDENT}`, "gi"),
  enable: new RegExp(ALTER + String.raw`(?:FORCE\s+)?ENABLE\s+ROW\s+LEVEL\s+SECURITY`, "gi"),
  disable: new RegExp(ALTER + String.raw`DISABLE\s+ROW\s+LEVEL\s+SECURITY`, "gi"),
};
type Kind = keyof typeof PATTERNS;
type Step = { at: number; kind: Kind; table: string; to?: string };

// The statements that matter, in the order they appear (comments removed).
function steps(sql: string): Step[] {
  const code = sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
  const out: Step[] = [];
  for (const kind of Object.keys(PATTERNS) as Kind[]) {
    for (const m of code.matchAll(PATTERNS[kind])) out.push({ at: m.index, kind, table: m[1], to: m[2] });
  }
  return out.sort((a, b) => a.at - b.at);
}

// What is wrong with the migrations, as messages (empty: all good).
function rlsProblems(migrations: Migration[], strictAfter = STRICT_AFTER): string[] {
  const live = new Map<string, { rls: boolean; createdIn: string }>();
  const problems: string[] = [];
  const reported = new Set<string>();

  for (const m of migrations) {
    const created: string[] = [];
    for (const s of steps(m.sql)) {
      if (s.kind === "create") {
        live.set(s.table, { rls: false, createdIn: m.name });
        created.push(s.table);
      } else if (s.kind === "drop") live.delete(s.table);
      else if (s.kind === "rename" && s.to) {
        const t = live.get(s.table);
        if (t) {
          live.delete(s.table);
          live.set(s.to, t);
          const i = created.indexOf(s.table);
          if (i >= 0) created[i] = s.to;
        }
      } else {
        const t = live.get(s.table);
        if (t) t.rls = s.kind === "enable";
      }
    }
    if (m.name > strictAfter) {
      for (const table of created) {
        const t = live.get(table);
        if (t && !t.rls) {
          problems.push(`${m.name}: "${table}" is created without ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY; in the same migration`);
          reported.add(table);
        }
      }
    }
  }

  for (const [table, t] of live) {
    if (!t.rls && !reported.has(table)) problems.push(`"${table}" (created in ${t.createdIn}) has no row level security`);
  }
  return problems;
}

function loadMigrations(): Migration[] {
  const dir = join(process.cwd(), "prisma", "migrations");
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name, "migration.sql"), "utf8") }));
}

describe("row level security on every table", () => {
  it("is on for every table the migrations leave behind", () => {
    const migrations = loadMigrations();
    expect(migrations.length).toBeGreaterThan(0);
    expect(rlsProblems(migrations)).toEqual([]);
  });
});

describe("the RLS guard itself", () => {
  const create = (t: string) => `CREATE TABLE "${t}" (\n  "id" SERIAL NOT NULL\n);\n`;
  const enable = (t: string) => `ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY;\n`;

  it("flags a new table without RLS", () => {
    const problems = rlsProblems([{ name: "20270101000000_shop", sql: create("Shop") }], "20261231");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('"Shop"');
  });

  it("accepts RLS in the same migration, and follows renames and drops", () => {
    const problems = rlsProblems(
      [
        // An old table without RLS that is dropped later (like Certification).
        { name: "20261201000000_old", sql: create("Old") },
        { name: "20270101000000_a", sql: create("Shop") + enable("Shop") },
        { name: "20270102000000_b", sql: 'ALTER TABLE "Shop" RENAME TO "Store";\nDROP TABLE "Old";\n' },
      ],
      "20261231",
    );
    expect(problems).toEqual([]);
  });

  it("wants RLS in the same migration for new tables, not a later one", () => {
    const migrations = [
      { name: "20270101000000_a", sql: create("Shop") },
      { name: "20270102000000_a_rls", sql: enable("Shop") },
    ];
    expect(rlsProblems(migrations, "20261231")).toHaveLength(1);
    // Before the cut-off a later *_rls migration was how it got fixed.
    expect(rlsProblems(migrations, "20270201")).toEqual([]);
  });

  it("ignores commented-out lines and catches RLS turned off again", () => {
    const sql = create("Shop") + `-- ${enable("Shop")}`;
    expect(rlsProblems([{ name: "20270101000000_a", sql }], "20261231")).toHaveLength(1);
    const off = create("Shop") + enable("Shop") + 'ALTER TABLE "Shop" DISABLE ROW LEVEL SECURITY;\n';
    expect(rlsProblems([{ name: "20270101000000_a", sql: off }], "20261231")).toHaveLength(1);
  });
});
