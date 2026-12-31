# One codebase, two databases

The app runs on **PostgreSQL** (the demo, on Supabase) and on **MySQL or
MariaDB** (for hosting that only offers those). `DATABASE_URL` decides:

| `DATABASE_URL` starts with | Database | Schema | Migrations |
| --- | --- | --- | --- |
| `postgresql://` | PostgreSQL | `prisma/schema.prisma` | `prisma/migrations` |
| `mysql://` | MySQL 8 / MariaDB 12 | `prisma/mysql/schema.prisma` | `prisma/mysql/migrations` |

The Prisma client is made for one of them, so after switching run
`pnpm db:generate` (a build does that by itself). `pnpm db:deploy` applies the
migrations of the chosen database. Each database is filled separately; nothing
is copied from the demo.

## Changing the tables

1. Edit `prisma/schema.prisma` and make the PostgreSQL migration as usual
   (a new table turns on row level security in the same file).
2. `pnpm db:mysql <name_of_the_change>` writes the MySQL schema and its migration.
   Read the migration, and add by hand what Prisma can't know: new default
   rows and CHECK rules. A unit test fails when this step was forgotten.

## Writing queries

Prisma calls work on both. For raw SQL and a few details, keep to what both
understand:

| Instead of | Write |
| --- | --- |
| `SUM(x)::bigint`, `count(*)::int` | `SUM(x)`, `COUNT(*)`, typed `SqlNumber`, then `Number()` |
| `make_date(year, month, 1)` | `year * 10000 + month * 100 + 1` against `dayNumber(iso)` |
| `mode: "insensitive"` | `anyCase(value)`, and list the column in `ANY_CASE` (`scripts/mysql-schema.mjs`) |
| `createManyAndReturn` | `createMany`, then `findMany` ordered by id |
| `ON CONFLICT DO NOTHING` | `WHERE NOT EXISTS (…)`, or `skipDuplicates` |
| advisory locks | `SELECT … FOR UPDATE` on a row |
| `nulls: "last"` | `undatedLast(rows)` |
| relying on the order rows happen to come in | an `orderBy` that ends with `id` |

`src/lib/database-adapter.ts` sets up a MySQL connection so it behaves like
PostgreSQL: names in double quotes, UTC, errors instead of cut-off values, and
the *read committed* isolation level the stock and receipt locks need.

## Proving that both give the same results

```bash
pnpm test:db postgresql://postgres:test@localhost:5432 mysql://root:test@localhost:3306
```

On every server given, this makes a temporary database with a year of made-up
data, runs every admin page, calculation and save action (also two phones saving
at the same moment, an import and a backup that is put back), and compares what
came out: the first server is the reference. It only accepts servers on your own
computer. GitHub Actions runs it on every pull request with PostgreSQL 17,
MySQL 8.4 and MariaDB 12.3 (what the hosting runs).

## Differences that remain

- Two CHECK rules exist only on PostgreSQL (MySQL refuses them on columns a
  foreign key may change). The forms check the same things.
- A backup can only be restored into the same kind of database.
- Demo mode (`DEMO_MODE`) works on PostgreSQL only.
- Not tied to the database, but it goes with it: the demo signs in through
  Supabase Auth, production straight with Google (`src/lib/login-provider.ts`).
