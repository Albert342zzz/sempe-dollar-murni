// `pnpm build`, after the Prisma client is made. The hosting (a MySQL/MariaDB
// address) needs two things more, and only lets you pick `build` itself:
//
//   - The tables are brought up to date first, because there is no terminal to
//     do it by hand. When a migration fails the build stops, and the old
//     version stays online.
//   - Webpack instead of Turbopack. Turbopack needs a newer Linux (glibc 2.29)
//     than the hosting has.
//
// The same test as in src/lib/database-provider.ts. On PostgreSQL (the demo)
// it is a plain `next build`; there `pnpm db:deploy` is run by hand.
import { spawnSync } from "node:child_process";
import "./load-env.mjs";

function run(command) {
  const { status } = spawnSync(command, { shell: true, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

const hosting = /^(mysql|mariadb):\/\//i.test(process.env.DATABASE_URL?.trim() ?? "");
if (hosting) run("prisma migrate deploy");
run(`node scripts/next.mjs build${hosting ? " --webpack" : ""}`);
