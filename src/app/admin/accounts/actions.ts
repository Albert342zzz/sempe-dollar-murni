"use server";

// Cash & bank accounts and manual money movements.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { MAX_AMOUNT } from "@/lib/cashbook";
import { maxEntryDate } from "@/lib/sales-month";
import { balances, type AccountKind } from "@/lib/accounts";
import { loadAccounts, loadFlows } from "@/lib/accounts-data";

export type AccountResult = { ok: boolean; error?: string };

const DENIED: AccountResult = { ok: false, error: "Tidak diizinkan." };
const KINDS: AccountKind[] = ["KAS", "BANK", "EWALLET", "LAINNYA"];
const MAX_BALANCE = 100_000_000_000;

const isIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);

function fail(e: unknown): AccountResult {
  console.error("[accounts]", e);
  return { ok: false, error: "Gagal menyimpan. Coba lagi." };
}

function revalidate() {
  revalidatePath("/admin/accounts");
  revalidatePath("/admin/cashbook");
  revalidatePath("/admin/profit");
  // Keep the Google Sheets copies in step.
  after(() => autoPushBooks("KEUANGAN"));
}

function checkDate(date: string): string | null {
  if (!isIsoDate(String(date))) return "Tanggal tidak valid.";
  const max = maxEntryDate();
  if (max && date > max) return "Tanggal tidak boleh di masa depan.";
  return null;
}

// ---- accounts ----------------------------------------------------------------

export type AccountInput = {
  id?: number;
  name: string;
  kind: AccountKind;
  openingBalance: number;
  openingDate: string;
  note: string;
};

export async function saveAccount(input: AccountInput): Promise<AccountResult> {
  if (!(await isAdmin())) return DENIED;
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Nama akun wajib diisi." };
  if (name.length > 60) return { ok: false, error: "Nama terlalu panjang." };
  if (!KINDS.includes(input.kind)) return { ok: false, error: "Jenis akun tidak valid." };
  const opening = Number(input.openingBalance);
  if (!Number.isInteger(opening) || Math.abs(opening) > MAX_BALANCE) return { ok: false, error: "Saldo awal tidak valid." };
  if (!isIsoDate(String(input.openingDate))) return { ok: false, error: "Tanggal saldo awal tidak valid." };
  const note = String(input.note ?? "").trim();
  if (note.length > 200) return { ok: false, error: "Catatan terlalu panjang." };
  try {
    const data = { name, kind: input.kind, openingBalance: opening, openingDate: toDate(input.openingDate), note };
    if (input.id) {
      await prisma.cashAccount.update({ where: { id: Number(input.id) }, data });
    } else {
      const [last, any] = await Promise.all([
        prisma.cashAccount.aggregate({ _max: { sortOrder: true } }),
        prisma.cashAccount.count({ where: { isDefault: true } }),
      ]);
      await prisma.cashAccount.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 10, isDefault: any === 0 } });
    }
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setDefaultAccount(id: number): Promise<AccountResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const account = await prisma.cashAccount.findUnique({ where: { id: Number(id) }, select: { archived: true } });
    if (!account || account.archived) return { ok: false, error: "Akun tidak ditemukan." };
    await prisma.$transaction([
      prisma.cashAccount.updateMany({ where: { isDefault: true }, data: { isDefault: false } }),
      prisma.cashAccount.update({ where: { id: Number(id) }, data: { isDefault: true } }),
    ]);
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// Unused accounts are deleted; used ones are archived (hidden from pickers).
export async function removeAccount(id: number, restore = false): Promise<AccountResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const account = await prisma.cashAccount.findUnique({
      where: { id: Number(id) },
      include: { _count: { select: { transactions: true, transfersIn: true, expenses: true, payments: true, purchases: true } } },
    });
    if (!account) return { ok: false, error: "Akun tidak ditemukan." };
    if (restore) {
      await prisma.cashAccount.update({ where: { id: account.id }, data: { archived: false } });
    } else {
      if (account.isDefault) return { ok: false, error: "Akun utama tidak bisa dihapus. Jadikan akun lain sebagai utama dulu." };
      const used = Object.values(account._count).some((n) => n > 0) || account.openingBalance !== 0;
      if (used) await prisma.cashAccount.update({ where: { id: account.id }, data: { archived: true } });
      else await prisma.cashAccount.delete({ where: { id: account.id } });
    }
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---- transactions ------------------------------------------------------------

export type TransactionInput = {
  id?: number;
  date: string;
  type: "MASUK" | "KELUAR" | "TRANSFER";
  accountId: number;
  toAccountId: number | null;
  amount: number;
  label: string;
  note: string;
};

export async function saveTransaction(input: TransactionInput): Promise<AccountResult> {
  if (!(await isAdmin())) return DENIED;
  const dateError = checkDate(input.date);
  if (dateError) return { ok: false, error: dateError };
  if (!["MASUK", "KELUAR", "TRANSFER"].includes(input.type)) return { ok: false, error: "Jenis tidak valid." };
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) return { ok: false, error: "Jumlah uang tidak valid." };
  const transfer = input.type === "TRANSFER";
  const toAccountId = transfer ? Number(input.toAccountId) : null;
  if (transfer && (!toAccountId || toAccountId === Number(input.accountId))) return { ok: false, error: "Pilih akun tujuan yang berbeda." };
  const label = String(input.label ?? "").trim().replace(/\s+/g, " ");
  const note = String(input.note ?? "").trim();
  if (label.length > 80 || note.length > 200) return { ok: false, error: "Keterangan terlalu panjang." };
  try {
    const ids = [Number(input.accountId), ...(toAccountId ? [toAccountId] : [])];
    const found = await prisma.cashAccount.count({ where: { id: { in: ids } } });
    if (found !== ids.length) return { ok: false, error: "Akun tidak ditemukan." };
    const data = { date: toDate(input.date), type: input.type, accountId: Number(input.accountId), toAccountId, amount, label, note };
    if (input.id) await prisma.cashTransaction.update({ where: { id: Number(input.id) }, data });
    else await prisma.cashTransaction.create({ data });
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTransaction(id: number): Promise<AccountResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.cashTransaction.deleteMany({ where: { id: Number(id) } });
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// "Sesuaikan saldo": records the difference between the counted balance and
// the app's balance at the end of `date`.
export async function adjustBalance(accountId: number, date: string, actual: number): Promise<AccountResult> {
  if (!(await isAdmin())) return DENIED;
  const dateError = checkDate(date);
  if (dateError) return { ok: false, error: dateError };
  if (!Number.isInteger(Number(actual)) || Math.abs(Number(actual)) > MAX_BALANCE) return { ok: false, error: "Saldo tidak valid." };
  try {
    const accounts = await loadAccounts();
    const account = accounts.find((a) => a.id === Number(accountId));
    if (!account) return { ok: false, error: "Akun tidak ditemukan." };
    if (date < account.openingDate) return { ok: false, error: "Tanggal sebelum saldo awal akun." };
    const flows = await loadFlows(account.openingDate);
    const current = balances(accounts, flows, date).get(account.id) ?? 0;
    const diff = Number(actual) - current;
    if (diff === 0) return { ok: false, error: "Saldo sudah sama, tidak ada yang disesuaikan." };
    if (Math.abs(diff) > MAX_AMOUNT) return { ok: false, error: "Selisih terlalu besar. Cek saldo awal akun." };
    await prisma.cashTransaction.create({
      data: {
        date: toDate(date),
        type: diff > 0 ? "MASUK" : "KELUAR",
        accountId: account.id,
        amount: Math.abs(diff),
        label: "Penyesuaian saldo",
        note: `Saldo dihitung ${actual.toLocaleString("id-ID")}`,
      },
    });
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
