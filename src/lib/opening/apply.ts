// Writes the opening data into the database, inside the caller's transaction.
//
// Safe to run again: what is already there and equal stays as it is, and a
// value that differs is only replaced with `overwrite`, because someone may
// have corrected it in the web since. Every record is reported.

import type { Prisma } from "@/generated/prisma/client";
import { cleanCustomerName, customerKey } from "@/lib/customer-key";
import { kasRow } from "@/lib/kas-data";
import type { PriceRow } from "@/lib/price-history";
import { logPrices } from "@/lib/price-log";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import { type Opening, nameKey } from "./schema";

export type Action = "new" | "same" | "changed" | "kept";
export type Line = { section: string; label: string; action: Action; detail?: string };
export type Report = { lines: Line[]; problems: string[] };

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function applyOpening(tx: Prisma.TransactionClient, data: Opening, { overwrite = false } = {}): Promise<Report> {
  const lines: Line[] = [];
  const problems: string[] = [];

  // One record: create it when missing; when it differs, update or keep it.
  async function put(
    section: string,
    label: string,
    current: string | null,
    next: string,
    write: () => Promise<unknown>,
  ): Promise<void> {
    if (current === next) return void lines.push({ section, label, action: "same" });
    if (current !== null && !overwrite) {
      return void lines.push({ section, label, action: "kept", detail: `web: ${current} · file: ${next}` });
    }
    await write();
    lines.push({ section, label, action: current === null ? "new" : "changed", detail: current === null ? next : `${current} → ${next}` });
  }

  // ---- lookups: names in the file → ids, new records added along the way ----
  const flavors = new Map((await tx.flavor.findMany({ select: { id: true, name: true } })).map((f) => [nameKey(f.name), f.id]));
  const sizes = new Map((await tx.size.findMany()).map((s) => [nameKey(s.label), s]));
  const materials = new Map((await tx.material.findMany()).map((m) => [nameKey(m.name), m]));

  const find = <T,>(map: Map<string, T>, kind: string, name: string, where: string): T | null => {
    const hit = map.get(nameKey(name));
    if (hit === undefined) problems.push(`${where}: ${kind} "${name}" is not in the web or in this file`);
    return hit ?? null;
  };
  const product = (p: { flavor: string; size: string }, where: string) => {
    const flavorId = find(flavors, "flavor", p.flavor, where);
    const size = find(sizes, "size", p.size, where);
    return flavorId && size ? { flavorId, sizeId: size.id, label: `${p.flavor} ${size.label}` } : null;
  };
  const productKey = (p: { flavorId: string; sizeId: number }) => `${p.flavorId}|${p.sizeId}`;

  for (const s of data.sizes) {
    const old = sizes.get(nameKey(s.label));
    const text = (price: number, grams: number | null) => `Rp ${price}${grams ? `, ${grams} g` : ""}`;
    await put("sizes", s.label, old ? text(old.price, old.netGrams) : null, text(s.price, s.netGrams ?? null), async () => {
      const values = { price: s.price, netGrams: s.netGrams ?? null };
      const row = old ? await tx.size.update({ where: { id: old.id }, data: values }) : await tx.size.create({ data: { label: s.label, ...values } });
      sizes.set(nameKey(s.label), row);
    });
  }

  for (const m of data.materials) {
    const old = materials.get(nameKey(m.name));
    if (old && old.unit !== m.unit) {
      problems.push(`materials: "${m.name}" is kept in ${old.unit} in the web, but in ${m.unit} in the file`);
      continue;
    }
    const text = (v: { category: string; unit: string; minStock: number; packName: string; packSize: number | null; pieceGrams: number | null }) =>
      `${v.category}, ${v.unit}, min ${v.minStock}${v.packName ? `, ${v.packName} ${v.packSize}` : ""}${v.pieceGrams ? `, ${v.pieceGrams} g a piece` : ""}`;
    const next = { category: m.category, unit: m.unit, minStock: m.minStock, packName: m.packName ?? "", packSize: m.packSize ?? null, pieceGrams: m.pieceGrams ?? null };
    const before = old ? text({ ...old, minStock: Number(old.minStock), packSize: old.packSize === null ? null : Number(old.packSize), pieceGrams: old.pieceGrams === null ? null : Number(old.pieceGrams) }) : null;
    await put("materials", m.name, before, text(next), async () => {
      const row = old ? await tx.material.update({ where: { id: old.id }, data: next }) : await tx.material.create({ data: { name: m.name, ...next } });
      materials.set(nameKey(m.name), row);
    });
  }

  // ---- recipes and packaging --------------------------------------------------
  const itemsOf = (items: Opening["recipes"][number]["items"], where: string) => {
    const rows = items.map((i) => ({ m: find(materials, "material", i.material, where), qty: i.qty, unit: i.unit }));
    return rows.every((r) => r.m) ? rows.map((r) => ({ materialId: r.m!.id, qty: r.qty, unit: r.unit })) : null;
  };
  const names = new Map([...materials.values()].map((m) => [m.id, m.name]));
  const itemText = (items: { materialId: number; qty: unknown; unit: string }[]) =>
    items.map((i) => `${names.get(i.materialId)} ${Number(i.qty)} ${i.unit}`).sort().join(", ");

  const recipes = new Map((await tx.recipe.findMany({ include: { items: true } })).map((r) => [r.flavorId, r]));
  for (const r of data.recipes) {
    const flavorId = find(flavors, "flavor", r.flavor, "recipes");
    const items = itemsOf(r.items, `recipes ${r.flavor}`);
    if (!flavorId || !items) continue;
    const old = recipes.get(flavorId);
    const text = (yieldKg: number, other: number, list: Parameters<typeof itemText>[0]) => `${yieldKg} kg, other Rp ${other} (${itemText(list)})`;
    await put("recipes", r.flavor, old ? text(Number(old.yieldKg), old.otherCost, old.items) : null, text(r.yieldKg, r.otherCost, items), async () => {
      const values = { yieldKg: r.yieldKg, otherCost: r.otherCost };
      if (old) await tx.recipe.update({ where: { id: old.id }, data: { ...values, items: { deleteMany: {}, create: items } } });
      else await tx.recipe.create({ data: { flavorId, ...values, items: { create: items } } });
    });
  }

  const packaging = await tx.packagingItem.findMany();
  for (const p of data.packaging) {
    const size = find(sizes, "size", p.size, "packaging");
    const items = itemsOf(p.items, `packaging ${p.size}`);
    if (!size || !items) continue;
    const old = packaging.filter((i) => i.sizeId === size.id);
    await put("packaging", p.size, old.length ? itemText(old) : null, itemText(items), async () => {
      await tx.packagingItem.deleteMany({ where: { sizeId: size.id } });
      await tx.packagingItem.createMany({ data: items.map((i) => ({ sizeId: size.id, ...i })) });
    });
  }

  // ---- selling prices ----------------------------------------------------------
  // A replaced price goes into the price history; a first price is no change.
  const replaced = { before: [] as PriceRow[], after: [] as PriceRow[] };
  const prices = new Map((await tx.flavorPrice.findMany()).map((p) => [productKey(p), p.price]));
  for (const p of data.prices) {
    const at = product(p, "prices");
    if (!at) continue;
    const { label, ...ids } = at;
    const old = prices.get(productKey(ids));
    await put("prices", label, old === undefined ? null : `Rp ${old}`, `Rp ${p.price}`, async () => {
      await tx.flavorPrice.upsert({ where: { flavorId_sizeId: ids }, create: { ...ids, price: p.price }, update: { price: p.price } });
      if (old === undefined) return;
      replaced.before.push({ ...ids, price: old });
      replaced.after.push({ ...ids, price: p.price });
    });
  }
  await logPrices(tx, "UMUM", GENERAL_TIER_LABEL, replaced.before, replaced.after);

  const groups = new Map((await tx.priceTier.findMany({ include: { prices: true } })).map((g) => [nameKey(g.name), g]));
  for (const [i, g] of data.priceGroups.entries()) {
    let group = groups.get(nameKey(g.name));
    if (!group) {
      group = await tx.priceTier.create({ data: { name: g.name, sortOrder: groups.size + i }, include: { prices: true } });
      groups.set(nameKey(g.name), group);
      lines.push({ section: "priceGroups", label: g.name, action: "new" });
    }
    const tierId = group.id;
    const inGroup = { before: [] as PriceRow[], after: [] as PriceRow[] };
    const own = new Map(group.prices.map((p) => [productKey(p), p.price]));
    for (const p of g.prices) {
      const at = product(p, `priceGroups ${g.name}`);
      if (!at) continue;
      const { label, ...ids } = at;
      const old = own.get(productKey(ids));
      await put(`prices ${g.name}`, label, old === undefined ? null : `Rp ${old}`, `Rp ${p.price}`, async () => {
        await tx.tierPrice.upsert({ where: { tierId_flavorId_sizeId: { tierId, ...ids } }, create: { tierId, ...ids, price: p.price }, update: { price: p.price } });
        if (old === undefined) return;
        inGroup.before.push({ ...ids, price: old });
        inGroup.after.push({ ...ids, price: p.price });
      });
    }
    await logPrices(tx, "GOLONGAN", group.name, inGroup.before, inGroup.after);
  }

  // ---- shops and what they still owe --------------------------------------------
  const shops = new Map((await tx.salesCustomer.findMany()).map((s) => [s.key, s]));
  for (const s of data.shops) {
    const old = shops.get(customerKey(s.name));
    const tier = s.priceGroup ? find(groups, "price group", s.priceGroup, `shops ${s.name}`) : null;
    const next = { contact: s.contact.trim(), note: s.note.trim(), tierId: tier?.id ?? null };
    const text = (v: typeof next) => [v.contact, v.note, v.tierId ? `group ${v.tierId}` : ""].filter(Boolean).join(", ") || "no details";
    await put("shops", s.name, old ? text(old) : null, text(next), async () => {
      const row = old
        ? await tx.salesCustomer.update({ where: { id: old.id }, data: next })
        : await tx.salesCustomer.create({ data: { name: cleanCustomerName(s.name), key: customerKey(s.name), ...next } });
      shops.set(row.key, row);
    });
  }

  // Two equal amounts of one shop can both be real, so each debt in the file
  // is matched with one debt in the web at most.
  const debts = await tx.salesOpeningDebt.findMany({ where: { year: data.year } });
  for (const u of data.unpaid) {
    const key = customerKey(u.shop);
    const shop = shops.get(key) ?? (await tx.salesCustomer.create({ data: { name: cleanCustomerName(u.shop), key } }));
    shops.set(key, shop);
    const at = debts.findIndex((d) => d.customerId === shop.id && d.amount === u.amount && isoOf(d.date) === (u.date ?? null));
    if (at >= 0) debts.splice(at, 1);
    await put("unpaid", `${u.shop} ${u.date ?? ""}`.trim(), at >= 0 ? `Rp ${u.amount}` : null, `Rp ${u.amount}`, () =>
      tx.salesOpeningDebt.create({ data: { year: data.year, customerId: shop.id, date: u.date ? toDate(u.date) : null, amount: u.amount, note: u.note } }),
    );
  }

  // ---- employees and kas -----------------------------------------------------
  const employees = new Map((await tx.employee.findMany()).map((e) => [nameKey(e.name), e]));
  for (const [i, e] of data.employees.entries()) {
    const old = employees.get(nameKey(e.name));
    const text = (days: number, asOf: string | null) => `${days} days up to ${asOf ?? "-"}`;
    await put("employees", e.name, old ? text(old.openingDays, isoOf(old.openingDate)) : null, text(e.daysWorked, e.asOf), () => {
      const values = { openingDays: e.daysWorked, openingDate: toDate(e.asOf) };
      return old ? tx.employee.update({ where: { id: old.id }, data: values }) : tx.employee.create({ data: { name: e.name, sortOrder: employees.size + i, ...values } });
    });
  }

  if (data.kas !== undefined) {
    const balance = data.kas;
    const openingDate = `${data.year}-01-01`;
    const old = await kasRow(tx);
    const text = (amount: number, date: string | null) => `Rp ${amount} on ${date}`;
    await put("kas", "Kas", old ? text(old.openingBalance, isoOf(old.openingDate)) : null, text(balance, openingDate), () => {
      const values = { openingBalance: balance, openingDate: toDate(openingDate) };
      return old
        ? tx.cashAccount.update({ where: { id: old.id }, data: values })
        : tx.cashAccount.create({ data: { name: "Kas", kind: "KAS", isDefault: true, ...values } });
    });
  }

  // ---- counted stock ------------------------------------------------------------------
  const date = toDate(data.countDate);
  const counted = await tx.materialMovement.findMany({ where: { type: "OPNAME", date } });
  for (const m of data.materials) {
    const row = materials.get(nameKey(m.name));
    if (m.stock === undefined || !row) continue;
    const old = counted.find((c) => c.materialId === row.id);
    const value = m.price === undefined ? null : Math.round(m.price * m.stock);
    const text = (q: number, total: number | null) => `${q} ${m.unit}${total === null ? "" : `, Rp ${total}`}`;
    await put("material stock", m.name, old ? text(Number(old.qty), old.totalPrice) : null, text(m.stock, value), async () => {
      if (old) await tx.materialMovement.delete({ where: { id: old.id } });
      await tx.materialMovement.create({ data: { materialId: row.id, type: "OPNAME", date, qty: m.stock!, totalPrice: value, note: "Stok awal" } });
    });
    // A price only counts together with stock: it is the value of that stock.
    if (m.price !== undefined && m.stock === 0) problems.push(`materials: "${m.name}" has no stock, so its price isn't saved. Record its next purchase.`);
  }

  const countedProducts = await tx.productMovement.findMany({ where: { type: "OPNAME", date } });
  for (const s of data.stock) {
    const at = product(s, "stock");
    if (!at) continue;
    const { label, ...ids } = at;
    const old = countedProducts.find((c) => productKey(c) === productKey(ids));
    await put("product stock", label, old ? `${old.qty} pcs` : null, `${s.qty} pcs`, async () => {
      if (old) await tx.productMovement.delete({ where: { id: old.id } });
      await tx.productMovement.create({ data: { ...ids, date, type: "OPNAME", qty: s.qty, note: "Stok awal" } });
    });
  }

  return { lines, problems };
}
