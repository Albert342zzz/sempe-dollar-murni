// Which database the app runs on, read from DATABASE_URL: PostgreSQL (the
// demo, on Supabase) or MySQL/MariaDB ("mysql://…", e.g. on Hostinger).
//
// The Prisma client is generated for one of them (see prisma.config.ts), so
// `prisma generate` and the app need the same DATABASE_URL. The code is written
// once and must compile and give the same results on both: docs/databases.md.

export type DatabaseProvider = "postgresql" | "mysql";

export function databaseProvider(url: string | undefined = process.env.DATABASE_URL): DatabaseProvider {
  return /^(mysql|mariadb):\/\//i.test(url?.trim() ?? "") ? "mysql" : "postgresql";
}

export const isMysql = () => databaseProvider() === "mysql";

// A number out of a raw query: SUM and COUNT come back as bigint on PostgreSQL
// and as Decimal on MySQL. Always wrap it in Number().
export type SqlNumber = number | bigint | { toString(): string };

// A where-filter that ignores upper and lower case. On MySQL the columns this
// is used on ignore case by themselves (their collation, see
// scripts/mysql-schema.mjs), and Prisma has no `mode` there.
export function anyCase(value: string): { equals: string } {
  return isMysql() ? { equals: value } : ({ equals: value, mode: "insensitive" } as { equals: string });
}

// Rows without a date go last. PostgreSQL sorts them like that, MySQL puts
// them first. The order is otherwise kept.
export function undatedLast<T extends { date: Date | null }>(rows: T[]): T[] {
  return [...rows.filter((r) => r.date), ...rows.filter((r) => !r.date)];
}
