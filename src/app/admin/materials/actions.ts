"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { anyCase } from "@/lib/database-provider";
import { isAdmin } from "@/lib/require-admin";
import { saveOnce } from "@/lib/save-once";
import { loadHppData } from "@/lib/hpp-data";
import { inStockUnit, PRICE_ALERT, priceImpact, type ProductImpact } from "@/lib/hpp";
import type { Prisma } from "@/generated/prisma/client";
import {
  MATERIAL_UNITS,
  formatDay,
  isIsoDate,
  deepestShortage,
  replayMovements,
  toMovement,
  todayWib,
  type MaterialCategory,
  type MovementType,
} from "@/lib/materials";

export type MaterialResult = { ok: boolean; error?: string };

export type MaterialInput = {
  name: string;
  category: MaterialCategory;
  unit: string;
  minStock: number;
  packName?: string; // "karung"
  packSize?: number | null; // material units per pack
  pieceGrams?: number | null; // weight of one piece, see inStockUnit
};

export type PurchaseImpact = {
  name: string;
  unit: string;
  date: string;
  before: number; // average unit price before the purchase
  after: number; // unit price paid
  change: number;
  products: ProductImpact[];
};

// After a purchase: when its price moved notably, which products it affects.
export async function purchaseImpact(materialId: number): Promise<PurchaseImpact | null> {
  if (!(await isAdmin())) return null;
  try {
    const data = await loadHppData();
    const m = data.materials.find((x) => x.id === materialId);
    const b = m?.lastBuy;
    if (!m || !b || b.before === null || b.before <= 0) return null;
    const change = b.price / b.before - 1;
    if (Math.abs(change) < PRICE_ALERT) return null;
    return {
      name: m.name,
      unit: m.unit,
      date: b.date,
      before: b.before,
      after: b.price,
      change,
      products: priceImpact(m.id, b.before, data),
    };
  } catch (e) {
    console.error("[materials] impact", e);
    return null;
  }
}

export type OpeningStock = { qty: number; totalPrice: number | null };

export type MovementInput = {
  type: MovementType;
  date: string;
  qty: number;
  totalPrice: number | null;
  brand: string;
  supplier: string;
  note: string;
  requestKey?: string; // new ones: the same for every try (lib/save-once.ts)
};

const DENIED: MaterialResult = { ok: false, error: "Tidak diizinkan." };
const FAILED: MaterialResult = { ok: false, error: "Gagal menyimpan. Coba lagi." };
const MAX_QTY = 1_000_000_000;
const MAX_PRICE = 2_000_000_000; // fits a Postgres integer
const CATEGORIES = ["BAHAN", "KEMASAN"];
const TYPES = ["BELI", "PAKAI", "RUSAK", "OPNAME"];

// Thrown inside transactions to roll back with a message for the admin.
class UserError extends Error {}

function fail(e: unknown): MaterialResult {
  if (e instanceof UserError) return { ok: false, error: e.message };
  console.error("[materials]", e);
  return FAILED;
}

function revalidate(id?: number) {
  revalidatePath("/admin/materials");
  if (id) revalidatePath(`/admin/materials/${id}`);
  // Prices feed HPP, the shopping estimate and the dashboard alert.
  revalidatePath("/admin/recipes");
  revalidatePath("/admin/shopping");
  revalidatePath("/admin");
  revalidatePath("/admin/cashbook"); // purchases are spending in the cash book
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN", "HPP"));
}

const validQty = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_QTY;

const validPrice = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_PRICE;

const text = (v: unknown) => String(v ?? "").trim().slice(0, 120) || null;

function checkMaterial(input: MaterialInput): string | null {
  const name = String(input.name ?? "").trim();
  if (!name) return "Nama wajib diisi.";
  if (name.length > 60) return "Nama terlalu panjang.";
  if (!CATEGORIES.includes(input.category)) return "Kategori tidak valid.";
  if (!MATERIAL_UNITS.includes(input.unit)) return "Satuan tidak valid.";
  if (!validQty(input.minStock)) return "Stok minimum tidak valid.";
  const packName = String(input.packName ?? "").trim();
  const packSize = input.packSize ?? null;
  if (packName.length > 20) return "Nama kemasan terlalu panjang.";
  if (packName && (!validQty(packSize) || packSize < 0.001)) return `Isi per ${packName} harus lebih dari 0.`;
  if (!packName && packSize) return "Isi nama kemasannya (mis. karung).";
  const grams = input.pieceGrams ?? null;
  if (grams !== null && !(Number.isFinite(grams) && grams > 0 && grams <= 1_000_000)) return "Berat per satuan tidak valid.";
  return null;
}

function packData(input: MaterialInput) {
  const packName = String(input.packName ?? "").trim().toLowerCase();
  return { packName, packSize: packName ? input.packSize ?? null : null, pieceGrams: input.pieceGrams ?? null };
}

// Usage made by a production run or a repack changes only together with it.
async function fromProduction(id: number): Promise<boolean> {
  const m = await prisma.materialMovement.findUnique({ where: { id }, select: { productionId: true, repackId: true } });
  return !!(m?.productionId || m?.repackId);
}
const PRODUCTION_OWNED: MaterialResult = {
  ok: false,
  error: "Pemakaian ini tercatat otomatis. Ubah atau hapus lewat Catat Produksi atau Ubah kemasan di Stok Barang Jadi.",
};

function checkMovement(input: MovementInput): string | null {
  if (!TYPES.includes(input.type)) return "Jenis catatan tidak valid.";
  if (!isIsoDate(String(input.date))) return "Tanggal tidak valid.";
  if (input.date > todayWib()) return "Tanggal tidak boleh di masa depan.";
  if (!validQty(input.qty)) return "Jumlah tidak valid.";
  if (input.type !== "OPNAME" && input.qty < 0.001) {
    return "Jumlah harus lebih dari 0.";
  }
  if (input.type === "BELI" && input.totalPrice === null) {
    return "Total harga wajib diisi.";
  }
  if (input.totalPrice !== null && !validPrice(input.totalPrice)) {
    return "Total harga tidak valid.";
  }
  return null;
}

async function nameTaken(name: string, exceptId?: number) {
  return prisma.material.findFirst({
    where: {
      name: anyCase(name),
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
}

// Makes a ledger change while holding a lock on the material, then rejects it
// if stock would be negative at any point in the timeline. A material that is
// short already (production may do that) may stay short: a purchase or count that helps must go through.
async function changeLedgerIn(
  tx: Prisma.TransactionClient,
  materialId: number,
  change: (tx: Prisma.TransactionClient) => Promise<unknown>
) {
  await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${materialId} FOR UPDATE`;
  const ledger = async () => (await tx.materialMovement.findMany({ where: { materialId } })).map(toMovement);
  const shortBefore = deepestShortage(await ledger());
  await change(tx);
  const rows = await ledger();
  const { negativeOn } = replayMovements(rows);
  if (negativeOn && deepestShortage(rows) > shortBefore) {
    throw new UserError(
      `Stok tidak cukup: sisa stok menjadi minus pada ${formatDay(negativeOn)}.`
    );
  }
}

const changeLedger = (materialId: number, change: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
  prisma.$transaction((tx) => changeLedgerIn(tx, materialId, change));

function movementData(input: MovementInput) {
  const isBuy = input.type === "BELI";
  return {
    type: input.type,
    date: new Date(`${input.date}T00:00:00Z`),
    qty: input.qty,
    note: text(input.note),
    brand: isBuy ? text(input.brand) : null,
    supplier: isBuy ? text(input.supplier) : null,
    totalPrice: isBuy || input.type === "OPNAME" ? input.totalPrice : null,
  };
}

export async function addMaterial(
  input: MaterialInput,
  opening: OpeningStock | null
): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  const error = checkMaterial(input);
  if (error) return { ok: false, error };
  if (opening && (!validQty(opening.qty) || opening.qty < 0.001)) {
    return { ok: false, error: "Stok awal tidak valid." };
  }
  if (opening && opening.totalPrice !== null && !validPrice(opening.totalPrice)) {
    return { ok: false, error: "Nilai stok awal tidak valid." };
  }

  try {
    const name = input.name.trim();
    if (await nameTaken(name)) return { ok: false, error: "Nama sudah dipakai." };
    await prisma.material.create({
      data: {
        name,
        category: input.category,
        unit: input.unit,
        minStock: input.minStock,
        ...packData(input),
        ...(opening
          ? {
              movements: {
                create: {
                  type: "OPNAME" as const,
                  date: new Date(`${todayWib()}T00:00:00Z`),
                  qty: opening.qty,
                  totalPrice: opening.totalPrice,
                  note: "Stok awal",
                },
              },
            }
          : {}),
      },
    });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

export async function updateMaterial(
  id: number,
  input: MaterialInput
): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  const error = checkMaterial(input);
  if (error) return { ok: false, error };

  try {
    const name = input.name.trim();
    if (await nameTaken(name, id)) return { ok: false, error: "Nama sudah dipakai." };
    const current = await prisma.material.findUniqueOrThrow({
      where: { id },
      include: {
        recipeItems: { select: { unit: true } },
        packagingItems: { select: { unit: true } },
        _count: {
          select: { movements: true, recipeItems: true, packagingItems: true },
        },
      },
    });
    const { movements, recipeItems, packagingItems } = current._count;
    const inUse = movements + recipeItems + packagingItems > 0;
    if (current.unit !== input.unit && inUse) {
      return {
        ok: false,
        error: "Satuan tidak bisa diubah: bahan sudah punya riwayat stok atau dipakai di resep/kemasan.",
      };
    }
    const measured = { unit: input.unit, pieceGrams: input.pieceGrams };
    if ([...current.recipeItems, ...current.packagingItems].some((i) => inStockUnit(1, i.unit, measured) === null)) {
      return { ok: false, error: "Berat per satuan masih dipakai di resep, jadi tidak bisa dikosongkan." };
    }
    await prisma.material.update({
      where: { id },
      data: {
        name,
        category: input.category,
        unit: input.unit,
        minStock: input.minStock,
        ...packData(input),
      },
    });
  } catch (e) {
    return fail(e);
  }
  revalidate(id);
  return { ok: true };
}

export async function setMaterialArchived(
  id: number,
  archived: boolean
): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.material.update({ where: { id }, data: { archived } });
  } catch (e) {
    return fail(e);
  }
  revalidate(id);
  return { ok: true };
}

// Only materials without history can be deleted; the rest are archived.
export async function deleteMaterial(id: number): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const used = await prisma.materialMovement.count({ where: { materialId: id } });
    if (used > 0) {
      return { ok: false, error: "Bahan sudah punya riwayat. Arsipkan saja." };
    }
    const [recipes, packaging] = await Promise.all([
      prisma.recipeItem.count({ where: { materialId: id } }),
      prisma.packagingItem.count({ where: { materialId: id } }),
    ]);
    if (recipes + packaging > 0) {
      return { ok: false, error: "Bahan masih dipakai di resep atau kemasan." };
    }
    await prisma.material.delete({ where: { id } });
  } catch (e) {
    return fail(e);
  }
  // The detail page is left out on purpose: it no longer exists.
  revalidate();
  return { ok: true };
}

export async function addMovement(
  materialId: number,
  input: MovementInput
): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  const error = checkMovement(input);
  if (error) return { ok: false, error };
  try {
    const data = { materialId, ...movementData(input) };
    const saved = await saveOnce({ key: input.requestKey, action: "addMovement", content: data }, (tx) =>
      changeLedgerIn(tx, materialId, () => tx.materialMovement.create({ data }))
    );
    if (!saved.ok) return saved;
  } catch (e) {
    return fail(e);
  }
  revalidate(materialId);
  return { ok: true };
}

export async function updateMovement(
  materialId: number,
  id: number,
  input: MovementInput
): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  const error = checkMovement(input);
  if (error) return { ok: false, error };
  try {
    if (await fromProduction(id)) return PRODUCTION_OWNED;
    await changeLedger(materialId, (tx) =>
      tx.materialMovement.update({
        where: { id, materialId },
        data: movementData(input),
      })
    );
  } catch (e) {
    return fail(e);
  }
  revalidate(materialId);
  return { ok: true };
}

export async function deleteMovement(
  materialId: number,
  id: number
): Promise<MaterialResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    if (await fromProduction(id)) return PRODUCTION_OWNED;
    await changeLedger(materialId, (tx) =>
      tx.materialMovement.delete({ where: { id, materialId } })
    );
  } catch (e) {
    return fail(e);
  }
  revalidate(materialId);
  return { ok: true };
}
