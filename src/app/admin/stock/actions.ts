"use server";

// Finished goods: goods in, damaged goods, stock counts (opname), packing into
// another size, and the leftover that is not packed yet.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { Refused, saveOnce } from "@/lib/save-once";
import { maxEntryDate } from "@/lib/sales-month";
import { replayMovements, todayWib, toMovement } from "@/lib/materials";
import { packagingUse, type StockMaterial } from "@/lib/production";
import { checkPacked, leftoverRows, round3, validKg, type Packed } from "@/lib/packing";
import type { StockEntryType } from "@/lib/product-stock";

export type StockResult = { ok: boolean; error?: string };

const DENIED: StockResult = { ok: false, error: "Tidak diizinkan." };
const TYPES: StockEntryType[] = ["MASUK", "RUSAK", "OPNAME"];
const MAX_QTY = 1_000_000;

const isIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function revalidate() {
  revalidatePath("/admin/stock");
  revalidatePath("/admin/production-log");
  revalidatePath("/admin/profit");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN"));
}

// Packing takes packaging out of the material stock.
function revalidateMaterials() {
  revalidatePath("/admin/materials", "layout");
  revalidatePath("/admin/recipes");
  revalidatePath("/admin/shopping");
  revalidatePath("/admin/season");
  revalidatePath("/admin");
}

function checkDate(date: string): string | null {
  const max = maxEntryDate();
  if (!isIsoDate(String(date))) return "Tanggal tidak valid.";
  if (max && date > max) return "Tanggal tidak boleh di masa depan.";
  return null;
}

export type StockEntryInput = {
  date: string;
  type: StockEntryType;
  note: string;
  items: { flavorId: string; sizeId: number; qty: number }[];
  requestKey?: string; // the same for every try (lib/save-once.ts)
};

// One movement per product. An opname replaces that day's earlier count of the
// same product, so counting twice doesn't double up.
export async function saveStockEntry(input: StockEntryInput): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  const dateError = checkDate(input.date);
  if (dateError) return { ok: false, error: dateError };
  if (!TYPES.includes(input.type)) return { ok: false, error: "Jenis tidak valid." };
  const note = String(input.note ?? "").trim();
  if (note.length > 200) return { ok: false, error: "Catatan terlalu panjang." };
  // A count of 0 is a real opname; goods in / damaged need a quantity.
  const items = (Array.isArray(input.items) ? input.items : []).filter((i) => i && (input.type === "OPNAME" || Number(i.qty) > 0));
  if (!items.length) return { ok: false, error: "Isi jumlah minimal satu produk." };
  if (items.length > 500) return { ok: false, error: "Terlalu banyak produk." };
  const seen = new Set<string>();
  for (const i of items) {
    const qty = Number(i.qty);
    if (!Number.isInteger(qty) || qty < 0 || qty > MAX_QTY) return { ok: false, error: "Jumlah tidak valid." };
    const key = `${i.flavorId}|${i.sizeId}`;
    if (seen.has(key)) return { ok: false, error: "Produk dobel." };
    seen.add(key);
  }
  try {
    const date = new Date(`${input.date}T00:00:00Z`);
    const data = items.map((i) => ({ date, flavorId: String(i.flavorId), sizeId: Number(i.sizeId), type: input.type, qty: Number(i.qty), note }));
    const saved = await saveOnce({ key: input.requestKey, action: "saveStockEntry", content: data }, async (tx) => {
      if (input.type === "OPNAME") {
        await tx.productMovement.deleteMany({ where: { date, type: "OPNAME", OR: data.map((d) => ({ flavorId: d.flavorId, sizeId: d.sizeId })) } });
      }
      await tx.productMovement.createMany({ data });
    });
    if (!saved.ok) return saved;
    revalidate();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
}

export async function deleteStockMovement(id: number): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    // Rows of a production run or a repack go only together with it.
    const removed = await prisma.productMovement.deleteMany({ where: { id: Number(id), productionId: null, repackId: null } });
    if (!removed.count) return { ok: false, error: "Catatan ini tidak bisa dihapus sendiri." };
    revalidate();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menghapus. Coba lagi." };
  }
}

// ---- packing into another size -------------------------------------------------

export type RepackInput = {
  date: string;
  flavorId: string;
  from: Packed[]; // packages opened
  to: Packed[]; // packages filled
  leftoverUsedKg: number;
  leftoverKg: number; // new, too little to pack
  note: string;
  requestKey?: string; // the same for every try (lib/save-once.ts)
};

// Both sides are what the owner counted. Their weights are not compared: a
// carton is never exactly its label, and some product breaks. The new packages
// take their packaging out of stock; what was opened is not put back.
export async function saveRepack(input: RepackInput): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  const dateError = checkDate(input.date);
  if (dateError) return { ok: false, error: dateError };
  const from = checkPacked(input.from);
  const to = checkPacked(input.to);
  if (typeof from === "string") return { ok: false, error: from };
  if (typeof to === "string") return { ok: false, error: to };
  const { leftoverUsedKg, leftoverKg } = input;
  if (!validKg(leftoverUsedKg) || !validKg(leftoverKg)) return { ok: false, error: "Berat sisa tidak valid." };
  if (!from.length && !leftoverUsedKg) return { ok: false, error: "Isi kemasan yang dibuka dulu." };
  if (!to.length && !leftoverKg) return { ok: false, error: "Isi hasil kemasan barunya dulu." };
  const note = String(input.note ?? "").trim();
  if (note.length > 200) return { ok: false, error: "Catatan terlalu panjang." };
  try {
    const flavorId = String(input.flavorId);
    const date = new Date(`${input.date}T00:00:00Z`);
    const [flavor, items] = await Promise.all([
      prisma.flavor.findUnique({ where: { id: flavorId }, select: { name: true } }),
      prisma.packagingItem.findMany({ where: { sizeId: { in: to.map((p) => p.sizeId) } }, orderBy: { id: "asc" } }),
    ]);
    if (!flavor) return { ok: false, error: "Rasa tidak ditemukan." };
    const packaging = new Map(to.map((p) => [p.sizeId, items.filter((i) => i.sizeId === p.sizeId).map((i) => ({ materialId: i.materialId, qty: Number(i.qty), unit: i.unit }))]));
    const ids = [...new Set(items.map((i) => i.materialId))].sort((a, b) => a - b);
    const side = (rows: Packed[], type: "KEMAS_KELUAR" | "KEMAS_MASUK") => rows.map((p) => ({ date, flavorId, sizeId: p.sizeId, type, qty: p.qty }));
    const content = [input.date, flavorId, from, to, leftoverUsedKg, leftoverKg, note];
    const saved = await saveOnce({ key: input.requestKey, action: "saveRepack", content }, async (tx) => {
      const { id: repackId } = await tx.repack.create({ data: { date, flavorId, note } });
      await tx.productMovement.createMany({ data: [...side(from, "KEMAS_KELUAR"), ...side(to, "KEMAS_MASUK")].map((m) => ({ ...m, repackId })) });
      await tx.leftoverMovement.createMany({ data: leftoverRows(leftoverUsedKg, leftoverKg).map((qtyKg) => ({ date, flavorId, qtyKg, repackId })) });
      if (!ids.length) return;
      await tx.$queryRaw`SELECT id FROM "Material" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
      const materials = await tx.material.findMany({ where: { id: { in: ids } }, include: { movements: true } });
      const stock = new Map<number, StockMaterial>(
        materials.map((m) => {
          const { stock, avgPrice, countedSince } = replayMovements(m.movements.map(toMovement));
          return [m.id, { id: m.id, name: m.name, unit: m.unit, stock, avgPrice, pack: null, pieceGrams: m.pieceGrams === null ? null : Number(m.pieceGrams), countedSince }];
        }),
      );
      const { rows } = packagingUse(to, packaging, stock, input.date);
      await tx.materialMovement.createMany({
        data: rows.filter((r) => r.qty > 0).map((r) => ({ materialId: r.materialId, type: "PAKAI" as const, date, qty: r.qty, note: `Ubah kemasan ${flavor.name}`, repackId })),
      });
    });
    if (!saved.ok) return saved;
    revalidate();
    revalidateMaterials();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
}

export async function deleteRepack(id: number): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.repack.deleteMany({ where: { id: Number(id) } });
    revalidate();
    revalidateMaterials();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menghapus. Coba lagi." };
  }
}

// "Cocokkan sisa": the owner weighed what is really there today.
export async function adjustLeftover(flavorId: string, actualKg: number, requestKey?: string): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  if (!validKg(actualKg)) return { ok: false, error: "Berat tidak valid." };
  try {
    const id = String(flavorId);
    const saved = await saveOnce({ key: requestKey, action: "adjustLeftover", content: [id, actualKg] }, async (tx) => {
      // One at a time: two counts at once would both record the same difference.
      await tx.$queryRaw`SELECT id FROM "Flavor" WHERE id = ${id} FOR UPDATE`;
      const now = await tx.leftoverMovement.aggregate({ where: { flavorId: id }, _sum: { qtyKg: true } });
      const qtyKg = round3(actualKg - Number(now._sum.qtyKg ?? 0));
      if (qtyKg === 0) throw new Refused("Sudah cocok, tidak ada yang perlu diubah.");
      await tx.leftoverMovement.create({ data: { flavorId: id, date: new Date(`${todayWib()}T00:00:00Z`), qtyKg, note: "Dicocokkan" } });
    });
    if (!saved.ok) return saved;
    revalidate();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
}
