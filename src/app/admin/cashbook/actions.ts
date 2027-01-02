"use server";

// Cash book: daily spending and its categories.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { anyCase } from "@/lib/database-provider";
import { isAdmin } from "@/lib/require-admin";
import { saveOnce } from "@/lib/save-once";
import { GAS_NAME, isGasPurchase } from "@/lib/gas-cost";
import { MATERIAL_KEY, MAX_AMOUNT, MAX_QTY, WAGE_KEY, type ExpenseGroup } from "@/lib/cashbook";
import { maxEntryDate } from "@/lib/sales-month";

export type CashResult = { ok: boolean; error?: string };

const DENIED: CashResult = { ok: false, error: "Tidak diizinkan." };
const WAGES_ELSEWHERE = "Upah karyawan dibayar dari Absensi, lalu masuk Buku Kas sendiri.";
const GROUPS: ExpenseGroup[] = ["USAHA", "RUMAH"];

const isIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function fail(e: unknown): CashResult {
  console.error("[cashbook]", e);
  return { ok: false, error: "Gagal menyimpan. Coba lagi." };
}

// `gas`: its price is part of the HPP.
function revalidate(gas = false) {
  revalidatePath("/admin/cashbook");
  if (gas) {
    for (const page of ["recipes", "production-log", "profit", "season"]) revalidatePath(`/admin/${page}`);
  }
  // Keep the Google Sheets copies in step.
  after(() => (gas ? autoPushBooks("KEUANGAN", "HPP") : autoPushBooks("KEUANGAN")));
}

// ---- entries -----------------------------------------------------------------

export type ExpenseInput = {
  id?: number;
  date: string;
  categoryId: number;
  name: string;
  qty: number | null;
  unitPrice: number | null;
  amount: number;
  note: string;
  requestKey?: string; // new ones: the same for every try (lib/save-once.ts)
};

function checkExpense(input: ExpenseInput): string | null {
  const max = maxEntryDate();
  if (!isIsoDate(String(input.date))) return "Tanggal tidak valid.";
  if (max && input.date > max) return "Tanggal tidak boleh di masa depan.";
  if (!String(input.name ?? "").trim()) return "Nama pengeluaran wajib diisi.";
  if (String(input.name).trim().length > 120) return "Nama terlalu panjang.";
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) return "Jumlah uang tidak valid.";
  if (input.qty !== null && !(Number.isFinite(input.qty) && input.qty > 0 && input.qty <= MAX_QTY)) {
    return "Jumlah barang tidak valid.";
  }
  if (
    input.unitPrice !== null &&
    !(Number.isInteger(input.unitPrice) && input.unitPrice >= 0 && input.unitPrice <= MAX_AMOUNT)
  ) {
    return "Harga satuan tidak valid.";
  }
  if (String(input.note ?? "").length > 200) return "Catatan terlalu panjang.";
  return null;
}

export async function saveExpense(input: ExpenseInput): Promise<CashResult> {
  if (!(await isAdmin())) return DENIED;
  const error = checkExpense(input);
  if (error) return { ok: false, error };
  let gas = false;
  try {
    const category = await prisma.expenseCategory.findUnique({
      where: { id: Number(input.categoryId) },
      select: { id: true, archived: true, key: true },
    });
    if (!category) return { ok: false, error: "Kategori tidak ditemukan." };
    const isGas = category.key === MATERIAL_KEY && isGasPurchase(input.name);
    if (isGas && input.qty === null) return { ok: false, error: "Isi berapa tabung gasnya, supaya harga per tabungnya bisa masuk HPP." };
    gas = isGas;
    const data = {
      date: new Date(`${input.date}T00:00:00Z`),
      categoryId: category.id,
      name: isGas ? GAS_NAME : input.name.trim().replace(/\s+/g, " "),
      qty: input.qty,
      unitPrice: input.unitPrice,
      amount: input.amount,
      note: String(input.note ?? "").trim(),
    };
    if (input.id) {
      const found = await prisma.expense.findUnique({ where: { id: Number(input.id) }, select: { id: true, categoryId: true, name: true } });
      if (!found) return { ok: false, error: "Catatan sudah tidak ada. Muat ulang halaman." };
      if (category.key === WAGE_KEY && found.categoryId !== category.id) return { ok: false, error: WAGES_ELSEWHERE };
      await prisma.expense.update({ where: { id: found.id }, data });
      gas ||= isGasPurchase(found.name);
    } else {
      if (category.key === WAGE_KEY) return { ok: false, error: WAGES_ELSEWHERE };
      if (category.archived) return { ok: false, error: "Kategori ini sudah diarsipkan." };
      const saved = await saveOnce({ key: input.requestKey, action: "saveExpense", content: data }, async (tx) => {
        await tx.expense.create({ data });
      });
      if (!saved.ok) return saved;
    }
  } catch (e) {
    return fail(e);
  }
  revalidate(gas);
  return { ok: true };
}

export async function deleteExpense(id: number): Promise<CashResult> {
  if (!(await isAdmin())) return DENIED;
  let gas = false;
  try {
    const found = await prisma.expense.findUnique({ where: { id: Number(id) }, select: { name: true } });
    gas = !!found && isGasPurchase(found.name);
    await prisma.expense.deleteMany({ where: { id: Number(id) } });
  } catch (e) {
    return fail(e);
  }
  revalidate(gas);
  return { ok: true };
}

// ---- categories --------------------------------------------------------------

export type CategoryInput = {
  id?: number;
  name: string;
  group: ExpenseGroup;
  hint: string;
  archived?: boolean;
};

export async function saveCategory(input: CategoryInput): Promise<CashResult> {
  if (!(await isAdmin())) return DENIED;
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 60) return { ok: false, error: "Nama kategori wajib diisi (maks. 60 huruf)." };
  if (!GROUPS.includes(input.group)) return { ok: false, error: "Kelompok tidak valid." };
  const hint = String(input.hint ?? "").trim().slice(0, 120);
  try {
    const clash = await prisma.expenseCategory.findFirst({
      where: {
        name: anyCase(name),
        ...(input.id ? { id: { not: Number(input.id) } } : {}),
      },
      select: { id: true },
    });
    if (clash) return { ok: false, error: "Nama kategori sudah dipakai." };
    if (input.id) {
      const current = await prisma.expenseCategory.findUnique({ where: { id: Number(input.id) } });
      if (!current) return { ok: false, error: "Kategori sudah tidak ada." };
      // Stock purchases always land in the material category, so it stays active.
      const archived = current.key ? false : !!input.archived;
      await prisma.expenseCategory.update({
        where: { id: current.id },
        data: { name, group: current.key ? current.group : input.group, hint, archived },
      });
    } else {
      const last = await prisma.expenseCategory.aggregate({ _max: { sortOrder: true } });
      await prisma.expenseCategory.create({
        data: { name, group: input.group, hint, sortOrder: (last._max.sortOrder ?? 0) + 10 },
      });
    }
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

// Only unused, non-system categories can be deleted; others are archived.
export async function deleteCategory(id: number): Promise<CashResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const c = await prisma.expenseCategory.findUnique({
      where: { id: Number(id) },
      select: { id: true, key: true, _count: { select: { expenses: true } } },
    });
    if (!c) return { ok: true };
    if (c.key) return { ok: false, error: "Kategori bawaan tidak bisa dihapus." };
    if (c._count.expenses > 0) {
      return { ok: false, error: "Kategori sudah punya catatan. Arsipkan saja." };
    }
    await prisma.expenseCategory.delete({ where: { id: c.id } });
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}

// Move a category one place up or down within its group.
export async function moveCategory(id: number, direction: -1 | 1): Promise<CashResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const c = await prisma.expenseCategory.findUnique({ where: { id: Number(id) } });
    if (!c) return { ok: true };
    const list = await prisma.expenseCategory.findMany({
      where: { group: c.group },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    const i = list.findIndex((x) => x.id === c.id);
    const j = i + (direction === -1 ? -1 : 1);
    if (j < 0 || j >= list.length) return { ok: true };
    [list[i], list[j]] = [list[j], list[i]];
    await prisma.$transaction(
      list.map((x, k) =>
        prisma.expenseCategory.update({ where: { id: x.id }, data: { sortOrder: (k + 1) * 10 } })
      )
    );
  } catch (e) {
    return fail(e);
  }
  revalidate();
  return { ok: true };
}
