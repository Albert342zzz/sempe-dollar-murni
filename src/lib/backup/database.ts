// Reading every table for a backup, and putting a backup back (server only).
// The tables are looked up in the database itself, so a new table is included
// without anyone having to remember it.

import type { Prisma } from "@/generated/prisma/client";
import { isMysql } from "@/lib/database-provider";
import { mysqlInsert, mysqlRows, mysqlTables } from "./mysql";
import { type Backup, type Reference, endLine, headerLine, parentsFirst, rowLine } from "./format";

type Tx = Prisma.TransactionClient;

const BATCH = 500;
const quoted = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function backupTables(tx: Tx): Promise<string[]> {
  if (isMysql()) return mysqlTables(tx);
  const tables = await tx.$queryRaw<{ name: string }[]>`
    SELECT c.relname AS name FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname <> '_prisma_migrations'`;
  const references = await tx.$queryRaw<Reference[]>`
    SELECT child.relname AS child, parent.relname AS parent FROM pg_constraint k
    JOIN pg_class child ON child.oid = k.conrelid
    JOIN pg_class parent ON parent.oid = k.confrelid
    WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace`;
  return parentsFirst(tables.map((t) => t.name), references);
}

export async function lastMigration(tx: Tx): Promise<string> {
  const rows = await tx.$queryRaw<{ name: string }[]>`
    SELECT migration_name AS name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1`;
  return rows[0]?.name ?? "";
}

// Each row as JSON text, in the same form from both databases.
async function rowsOf(tx: Tx, table: string): Promise<string[]> {
  if (isMysql()) return mysqlRows(tx, table);
  const rows = await tx.$queryRawUnsafe<{ r: string }[]>(`SELECT to_jsonb(x)::text AS r FROM ${quoted(table)} x`);
  return rows.map((x) => x.r);
}

// Run in a RepeatableRead transaction: every table is then read as it was at
// the same moment, also while someone is saving a receipt.
export async function* dump(tx: Tx): AsyncGenerator<string> {
  const tables = await backupTables(tx);
  yield headerLine({ createdAt: new Date().toISOString(), migration: await lastMigration(tx), tables });
  let count = 0;
  for (const t of tables) {
    const rows = await rowsOf(tx, t);
    count += rows.length;
    let chunk = "";
    for (const r of rows) {
      chunk += rowLine(t, r);
      if (chunk.length > 256_000) {
        yield chunk;
        chunk = "";
      }
    }
    if (chunk) yield chunk;
  }
  yield endLine(count);
}

// Replaces everything in the database with the backup.
export async function restore(tx: Tx, backup: Backup): Promise<void> {
  const tables = await backupTables(tx);
  const migration = await lastMigration(tx);
  if (backup.header.migration !== migration) {
    throw new Error(`The backup was made at migration ${backup.header.migration}, the database is at ${migration}. Restore into a database at the same migration, then migrate it.`);
  }
  for (const t of [...tables].reverse()) await tx.$executeRawUnsafe(`DELETE FROM ${quoted(t)}`);
  for (const t of tables) {
    const rows = backup.rows.get(t) ?? [];
    if (isMysql()) {
      await mysqlInsert(tx, t, rows);
      continue;
    }
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = `[${rows.slice(i, i + BATCH).join(",")}]`;
      await tx.$executeRawUnsafe(`INSERT INTO ${quoted(t)} SELECT * FROM jsonb_populate_recordset(NULL::${quoted(t)}, $1::jsonb)`, batch);
    }
  }
}

// The next automatic id of every table continues after the restored ones.
// Not undone by a rollback, so only call it for a restore that is kept.
export async function resetSequences(tx: Tx): Promise<void> {
  if (isMysql()) return; // AUTO_INCREMENT already moved along with the inserted ids
  const columns = await tx.$queryRaw<{ table: string; column: string; sequence: string }[]>`
    SELECT c.relname AS "table", a.attname AS "column", pg_get_serial_sequence(quote_ident(c.relname), a.attname) AS sequence
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
      AND pg_get_serial_sequence(quote_ident(c.relname), a.attname) IS NOT NULL`;
  for (const s of columns) {
    await tx.$executeRawUnsafe(
      `SELECT setval($1::regclass, COALESCE((SELECT MAX(${quoted(s.column)}) FROM ${quoted(s.table)}), 1), EXISTS (SELECT 1 FROM ${quoted(s.table)}))`,
      s.sequence,
    );
  }
}
