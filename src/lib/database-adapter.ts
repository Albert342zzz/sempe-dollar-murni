// The connection to the database, for the app and the seed scripts.
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseProvider } from "./database-provider";

export function databaseAdapter(connectionString = process.env.DATABASE_URL) {
  return databaseProvider(connectionString) === "mysql"
    ? new PrismaMariaDb(mysqlOptions(connectionString!))
    : new PrismaPg({ connectionString });
}

// Makes MySQL and MariaDB behave like PostgreSQL where the code relies on it.
export function mysqlOptions(connectionString: string) {
  const url = new URL(connectionString);
  return {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    // ?ssl=true: encrypted, and only to a server with a valid certificate. For
    // scripts that reach the production database over the internet.
    ssl: url.searchParams.get("ssl") === "true",
    // Shared hosting allows few connections per user.
    connectionLimit: Number(url.searchParams.get("connection_limit")) || 5,
    sessionVariables: {
      // "Table" in double quotes is a name, as in the raw queries; a value that
      // doesn't fit is an error instead of being cut off.
      sql_mode: "ANSI_QUOTES,STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION",
      time_zone: "+00:00",
    },
    // PostgreSQL's level: after waiting for a lock, a transaction reads what
    // the other one saved. With MySQL's own level it would read old stock.
    initSql: "SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED",
  };
}
