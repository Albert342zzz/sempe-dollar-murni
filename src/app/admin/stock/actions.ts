"use server";

// Finished goods: goods in, damaged goods and stock counts (opname).

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { maxEntryDate } from "@/lib/sales-month";
import type { StockMoveType } from "@/lib/product-stock";

export type StockResult = { ok: boolean; error?: string };

const DENIED: StockResult = { ok: false, error: "Tidak diizinkan." };
const TYPES: StockMoveType[] = ["MASUK", "RUSAK", "OPNAME"];
const MAX_QTY = 1_000_000;

const isIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function revalidate() {
  revalidatePath("/admin/stock");
  revalidatePath("/admin/profit");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN"));
}

export type StockEntryInput = {
  date: string;
  type: StockMoveType;
  note: string;
  items: { flavorId: string; sizeId: number; qty: number }[];
};

// One movement per product. An opname replaces that day's earlier count of the
// same product, so counting twice doesn't double up.
export async function saveStockEntry(input: StockEntryInput): Promise<StockResult> {
  if (!(await isAdmin())) return DENIED;
  const max = maxEntryDate();
  if (!isIsoDate(String(input.date))) return { ok: false, error: "Tanggal tidak valid." };
  if (max && input.date > max) return { ok: false, error: "Tanggal tidak boleh di masa depan." };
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
    await prisma.productMovement.deleteMany({ where: { id: Number(id) } });
    revalidate();
    return { ok: true };
  } catch (e) {
    console.error("[stock]", e);
    return { ok: false, error: "Gagal menghapus. Coba lagi." };
  }
}
