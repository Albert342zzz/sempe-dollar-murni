import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANY_CASE, mysqlMigration, mysqlSchema } from "./mysql-schema.mjs";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const migrations = readdirSync("prisma/mysql/migrations", { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => ({ name: d.name, sql: read(`prisma/mysql/migrations/${d.name}/migration.sql`) }));

describe("the MySQL schema", () => {
  it("is up to date (otherwise run: pnpm db:mysql <name_of_the_change>)", () => {
    expect(read("prisma/mysql/schema.prisma")).toBe(mysqlSchema(read("prisma/schema.prisma")));
  });

  it("translates what MySQL doesn't have", () => {
    const out = mysqlSchema(`model A {
  id    String @id @db.Uuid // key
  slug  String @unique
  shop  String
  note  String @default("") // free text
  text  String?
  rows  Int[] // numbers

  @@index([shop, note])
}`);
    expect(out).toContain("id    String @id @db.Char(36) // key");
    expect(out).toContain("slug  String @unique\n");
    expect(out).toContain("shop  String\n"); // indexed: stays short
    expect(out).toContain("text  String? @db.Text");
    expect(out).toContain("rows  Json // numbers");
  });

  it("compares text exactly, except the names people search and sort", () => {
    const sql = mysqlMigration("CREATE TABLE `Material` (\n    `name` VARCHAR(191) NOT NULL,\n    `unit` TEXT NOT NULL\n) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
    expect(sql).toContain("`name` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL");
    expect(sql).toContain("`unit` TEXT NOT NULL");
    expect(sql).toContain(") DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;");
  });

  it("has that in every migration", () => {
    for (const { name, sql } of migrations) expect(mysqlMigration(sql.replace(/ CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci(?= )/g, "")), name).toBe(sql);
    const all = migrations.map((m) => m.sql).join("\n");
    const columns = Object.values(ANY_CASE).flat().length;
    expect(all.match(/COLLATE utf8mb4_unicode_ci/g)).toHaveLength(columns);
  });
});
