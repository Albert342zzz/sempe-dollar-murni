"use server";

// Finished goods: goods in, damaged goods, stock counts (opname), packing into
// another size, and the leftover that is not packed yet.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { maxEntryDate } from "@/lib/sales-month";
import { todayWib } from "@/lib/materials";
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
    await prisma.$transaction([
      ...(input.type === "OPNAME"
        ? [prisma.productMovement.deleteMany({ where: { date, type: "OPNAME", OR: data.map((d) => ({ flavorId: d.flavorId, sizeId: d.sizeId })) } })]
        : []),
      prisma.productMovement.createMany({ data }),
    ]);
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
};

// Both sides are what the owner counted. Their weights are not compared: a
// carton is never exactly its label, and some product breaks.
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
    const side = (rows: Packed[], type: "KEMAS_KELUAR" | "KEMAS_MASUK") => rows.map((p) => ({ date, flavorId, sizeId: p.sizeId, type, qty: p.qty }));
    await prisma.$transaction(async (tx) => {
      const { id: repackId } = await tx.repack.create({ data: { date, flavorId, note } });
      await tx.productMovement.createMany({ data: [...side(from, "KEMAS_KELUAR"), ...side(to, "KEMAS_MASUK")].map((m) => ({ ...m, repackId })) });
      await tx.leftoverMovement.createMany({ data: leftoverRows(leftoverUsedKg, leftoverKg).map((qtyKg) => ({ date, flavorId, qtyKg, repackId })) });
    });
    revalidate();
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
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menghapus. Coba lagi." };
  }
}

// "Cocokkan sisa": the owner weighed what is really there today.
export async function adjustLeftover(flavorId: string, actualKg: number): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  if (!validKg(actualKg)) return { ok: false, error: "Berat tidak valid." };
  try {
    const now = await prisma.leftoverMovement.aggregate({ where: { flavorId: String(flavorId) }, _sum: { qtyKg: true } });
    const qtyKg = round3(actualKg - Number(now._sum.qtyKg ?? 0));
    if (qtyKg === 0) return { ok: false, error: "Sudah cocok, tidak ada yang perlu diubah." };
    await prisma.leftoverMovement.create({ data: { flavorId: String(flavorId), date: new Date(`${todayWib()}T00:00:00Z`), qtyKg, note: "Dicocokkan" } });
    revalidate();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menyimpan. Coba lagi." };
  }
}
