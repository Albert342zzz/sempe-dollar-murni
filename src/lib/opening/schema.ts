// The opening data of a book year: everything the web needs to know before its
// first entry (prices, recipes, shops, stock on hand, unpaid receipts, ...),
// as one JSON file. Every section is optional. See docs/examples/opening.json.
//
// Client-safe, no prisma: this file only checks the data. scripts/import-opening.mts
// writes it.

import { z } from "zod";
import { MATERIAL_UNITS, PACK_NAMES, isIsoDate } from "@/lib/materials";
import { convertQty } from "@/lib/hpp";
import { customerKey } from "@/lib/customer-key";

const MAX_INT = 2_000_000_000; // fits a Postgres integer

const name = (max: number) => z.string().trim().min(1).max(max);
const rupiah = z.number().int().min(0).max(MAX_INT);
const qty = z.number().min(0).max(1_000_000_000);
const day = z.string().refine(isIsoDate, "must be a date like 2027-01-01");
const unit = z.string().refine((u) => MATERIAL_UNITS.includes(u), `must be one of ${MATERIAL_UNITS.join(", ")}`);

const ingredients = z.array(z.strictObject({ material: name(60), qty: qty.positive(), unit })).min(1);
const productPrice = z.strictObject({ flavor: name(60), size: name(40), price: rupiah.positive() });

export const openingSchema = z.strictObject({
  year: z.number().int().min(2020).max(2100),
  // The day the stock was counted: the last day of the old year, or 1 January.
  countDate: day,
  sizes: z.array(z.strictObject({ label: name(40), price: rupiah, netGrams: z.number().int().positive().max(100_000).optional() })).default([]),
  materials: z
    .array(
      z.strictObject({
        name: name(60),
        category: z.enum(["BAHAN", "KEMASAN"]),
        unit,
        minStock: qty.default(0),
        packName: z.string().refine((p) => PACK_NAMES.includes(p), `must be one of ${PACK_NAMES.join(", ")}`).optional(),
        packSize: qty.positive().optional(),
        stock: qty.optional(), // counted on countDate, in `unit`
        price: z.number().positive().max(MAX_INT).optional(), // per `unit`
      }),
    )
    .default([]),
  recipes: z.array(z.strictObject({ flavor: name(60), yieldKg: qty.positive(), otherCost: rupiah.default(0), items: ingredients })).default([]),
  packaging: z.array(z.strictObject({ size: name(40), items: ingredients })).default([]),
  prices: z.array(productPrice).default([]),
  priceGroups: z.array(z.strictObject({ name: name(40), prices: z.array(productPrice).default([]) })).default([]),
  shops: z.array(z.strictObject({ name: name(100), contact: z.string().max(300).default(""), note: z.string().max(300).default(""), priceGroup: name(40).optional() })).default([]),
  unpaid: z.array(z.strictObject({ shop: name(100), date: day.optional(), amount: rupiah.positive(), note: z.string().max(300).default("") })).default([]),
  employees: z.array(z.strictObject({ name: name(60), daysWorked: z.number().int().min(0).max(20_000).default(0), asOf: day })).default([]),
  accounts: z.array(z.strictObject({ name: name(60), kind: z.enum(["KAS", "BANK", "EWALLET", "LAINNYA"]), balance: z.number().int().min(-MAX_INT).max(MAX_INT), isDefault: z.boolean().default(false) })).default([]),
  stock: z.array(z.strictObject({ flavor: name(60), size: name(40), qty: z.number().int().min(0).max(1_000_000) })).default([]),
});

export type Opening = z.infer<typeof openingSchema>;
export type OpeningResult = { ok: true; data: Opening } | { ok: false; problems: string[] };

export const nameKey = (s: string) => customerKey(s);

export function parseOpening(json: unknown): OpeningResult {
  const parsed = openingSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`) };
  }
  const data = parsed.data;
  const problems = [...countDateProblems(data), ...duplicates(data), ...brokenReferences(data)];
  return problems.length ? { ok: false, problems } : { ok: true, data };
}

function countDateProblems(d: Opening): string[] {
  const out: string[] = [];
  const allowed = [`${d.year - 1}-12-31`, `${d.year}-01-01`];
  // The setup checklist and the January profit both look at these two days.
  if (!allowed.includes(d.countDate)) out.push(`countDate: must be ${allowed.join(" or ")}`);
  d.unpaid.forEach((u, i) => {
    if (u.date && u.date >= `${d.year}-01-01`) out.push(`unpaid.${i}: the receipt must be from before 1 January ${d.year}`);
  });
  return out;
}

function duplicates(d: Opening): string[] {
  const out: string[] = [];
  const check = (section: string, keys: string[]) => {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) out.push(`${section}: "${k}" is listed twice`);
      seen.add(k);
    }
  };
  const product = (p: { flavor: string; size: string }) => `${nameKey(p.flavor)} ${nameKey(p.size)}`;
  check("sizes", d.sizes.map((s) => nameKey(s.label)));
  check("materials", d.materials.map((m) => nameKey(m.name)));
  check("recipes", d.recipes.map((r) => nameKey(r.flavor)));
  check("packaging", d.packaging.map((p) => nameKey(p.size)));
  check("prices", d.prices.map(product));
  check("priceGroups", d.priceGroups.map((g) => nameKey(g.name)));
  for (const g of d.priceGroups) check(`priceGroups ${g.name}`, g.prices.map(product));
  check("shops", d.shops.map((s) => nameKey(s.name)));
  check("employees", d.employees.map((e) => nameKey(e.name)));
  check("accounts", d.accounts.map((a) => nameKey(a.name)));
  check("stock", d.stock.map(product));
  for (const r of [...d.recipes, ...d.packaging]) {
    check("flavor" in r ? `recipes ${r.flavor}` : `packaging ${r.size}`, r.items.map((i) => nameKey(i.material)));
  }
  if (d.accounts.filter((a) => a.isDefault).length > 1) out.push("accounts: only one can be the default");
  return out;
}

// References inside the file. A name that isn't in the file may still exist in
// the database, so only the unit of a listed material can be judged here.
function brokenReferences(d: Opening): string[] {
  const out: string[] = [];
  const materials = new Map(d.materials.map((m) => [nameKey(m.name), m]));
  for (const m of d.materials) {
    if (!m.packName !== !m.packSize) out.push(`materials ${m.name}: packName and packSize go together`);
  }
  for (const r of [...d.recipes, ...d.packaging]) {
    for (const i of r.items) {
      const m = materials.get(nameKey(i.material));
      if (m && convertQty(i.qty, i.unit, m.unit) === null) {
        out.push(`${"flavor" in r ? r.flavor : r.size}: ${i.material} is kept in ${m.unit}, not ${i.unit}`);
      }
    }
  }
  return out;
}
