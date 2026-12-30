// Writes what a database gave back to a file, so scripts/test-db.mjs can
// compare the files of two databases.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement } from "react";

const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

// A page as the data it hands to its components.
const plain = (value: unknown): unknown => {
  if (typeof value === "string") return value.replace(UUID, "(random id)");
  if (isValidElement(value)) {
    const type = value.type as { name?: string } | string;
    return { component: typeof type === "string" ? type : (type.name ?? "…"), props: plain(value.props) };
  }
  if (value instanceof Map) return { map: plain([...value]) };
  if (value instanceof Set) return { set: plain([...value]) };
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "function") return undefined;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    // Sorted: each database keeps the keys of a JSON column in its own order.
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, plain((value as Record<string, unknown>)[k])]));
  }
  return value; // dates and decimals become text in JSON.stringify
};

export function record(name: string, value: unknown): void {
  const dir = process.env.DB_RECORD_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(plain(value), null, 1) + "\n");
}
