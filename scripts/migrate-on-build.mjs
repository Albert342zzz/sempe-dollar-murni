// Part of `pnpm build`. On the hosting (a MySQL/MariaDB address) the build also
// brings the tables up to date, because there is no other moment for it: the
// hosting has no terminal, and only lets you pick `build` from package.json.
// When a migration fails the build stops, and the old version stays online.
//
// The same test as in src/lib/database-provider.ts. On PostgreSQL (the demo)
// nothing happens: there `pnpm db:deploy` is run by hand.
import { spawnSync } from "node:child_process";
import "./load-env.mjs";

if (/^(mysql|mariadb):\/\//i.test(process.env.DATABASE_URL?.trim() ?? "")) {
  const { status } = spawnSync("prisma migrate deploy", { shell: true, stdio: "inherit" });
  process.exit(status ?? 1);
}
console.log("Not a MySQL/MariaDB address: no migrations during the build.");
