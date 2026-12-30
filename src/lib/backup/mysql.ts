// The MySQL/MariaDB side of ./database.ts. Rows are written exactly like
// PostgreSQL's to_jsonb does it, so the file format is one and the same.

import type { Prisma } from "@/generated/prisma/client";
import { type Reference, parentsFirst } from "./format";

type Tx = Prisma.TransactionClient;
type Kind = "number" | "boolean" | "json" | "bytes" | "datetime" | "text";
type Column = { name: string; kind: Kind };

const MAX_VALUES = 5_000; // per INSERT; the database allows 65,535
const quoted = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function mysqlTables(tx: Tx): Promise<string[]> {
  const tables = await tx.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
  const references = await tx.$queryRaw<Reference[]>`
    SELECT table_name AS child, referenced_table_name AS parent FROM information_schema.referential_constraints
    WHERE constraint_schema = DATABASE()`;
  return parentsFirst(tables.map((t) => t.name), references);
}

const NUMBERS = ["int", "bigint", "smallint", "mediumint", "tinyint", "decimal", "double", "float"];

// `json`: MariaDB stores JSON as text with a rule json_valid(column).
export function columnKind(type: string, fullType: string, json: boolean): Kind {
  if (fullType === "tinyint(1)") return "boolean";
  if (NUMBERS.includes(type)) return "number";
  if (json || type === "json") return "json";
  if (/blob|binary/.test(type)) return "bytes";
  return type === "datetime" || type === "timestamp" ? "datetime" : "text";
}

async function columnsOf(tx: Tx, table: string): Promise<Column[]> {
  const columns = await tx.$queryRaw<{ name: string; type: string; full: string }[]>`
    SELECT column_name AS "name", data_type AS "type", column_type AS "full" FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = ${table} ORDER BY ordinal_position`;
  const [{ version }] = await tx.$queryRaw<{ version: string }[]>`SELECT VERSION() AS "version"`;
  const checks = /mariadb/i.test(version)
    ? await tx.$queryRaw<{ clause: string }[]>`
        SELECT check_clause AS "clause" FROM information_schema.check_constraints
        WHERE constraint_schema = DATABASE() AND table_name = ${table}`
    : [];
  return columns.map((c) => ({ name: c.name, kind: columnKind(c.type.toLowerCase(), c.full.toLowerCase(), checks.some((k) => k.clause.replace(/[`"]/g, "") === `json_valid(${c.name})`)) }));
}

// One value, read as text, as JSON.
export function toJson(kind: Kind, value: string | null): string {
  if (value === null) return "null";
  if (kind === "number" || kind === "json") return value;
  if (kind === "boolean") return value === "0" ? "false" : "true";
  return JSON.stringify(kind === "bytes" ? `\\x${value.toLowerCase()}` : value);
}

// Everything is read as text, so numbers keep every digit.
export async function mysqlRows(tx: Tx, table: string): Promise<string[]> {
  const columns = await columnsOf(tx, table);
  const read = columns.map(({ name, kind }, i) => {
    const c = quoted(name);
    if (kind === "bytes") return `HEX(${c}) AS c${i}`;
    if (kind === "datetime") return `DATE_FORMAT(${c}, '%Y-%m-%dT%H:%i:%s.%f') AS c${i}`;
    return `CAST(${c} AS CHAR) AS c${i}`;
  });
  const rows = await tx.$queryRawUnsafe<Record<string, string | null>[]>(`SELECT ${read.join(", ")} FROM ${quoted(table)}`);
  return rows.map((r) => `{${columns.map(({ name, kind }, i) => `${JSON.stringify(name)}:${toJson(kind, r[`c${i}`])}`).join(",")}}`);
}

// The other way round: a value from the backup, for its column.
export function toValue(kind: Kind, value: unknown): string | number | boolean | Uint8Array | null {
  if (value === null || value === undefined) return null;
  if (kind === "json") return JSON.stringify(value);
  if (kind === "bytes") return new Uint8Array(Buffer.from(String(value).replace(/^\\x/, ""), "hex"));
  if (kind === "datetime") return String(value).replace("T", " ");
  return value as string | number | boolean;
}

export async function mysqlInsert(tx: Tx, table: string, rows: string[]): Promise<void> {
  if (!rows.length) return;
  const columns = await columnsOf(tx, table);
  const size = Math.max(1, Math.floor(MAX_VALUES / columns.length));
  const one = `(${columns.map(() => "?").join(", ")})`;
  // Photos are large: a few at a time, or the database refuses the message.
  const batch = columns.some((c) => c.kind === "bytes") ? 5 : size;
  for (let i = 0; i < rows.length; i += batch) {
    const part = rows.slice(i, i + batch).map((r) => JSON.parse(r) as Record<string, unknown>);
    await tx.$executeRawUnsafe(
      `INSERT INTO ${quoted(table)} (${columns.map((c) => quoted(c.name)).join(", ")}) VALUES ${part.map(() => one).join(", ")}`,
      ...part.flatMap((r) => columns.map((c) => toValue(c.kind, r[c.name]))),
    );
  }
}
