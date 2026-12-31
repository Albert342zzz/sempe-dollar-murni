"use server";

// The Kas page: opening balance, other money in/out, and corrections.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { Refused, saveOnce } from "@/lib/save-once";
import { MAX_AMOUNT } from "@/lib/cashbook";
import { maxEntryDate } from "@/lib/sales-month";
import { kasAt } from "@/lib/kas";
import { kasRow, loadFlows, loadKasOpening } from "@/lib/kas-data";
import { ADJUSTMENT } from "@/lib/profit-data";

export type KasResult = { ok: boolean; error?: string };

const DENIED: KasResult = { ok: false, error: "Tidak diizinkan." };
const NO_OPENING: KasResult = { ok: false, error: "Isi saldo awal Kas dulu." };
const MAX_BALANCE = 2_000_000_000; // fits a Postgres integer

const isIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);

function fail(e: unknown): KasResult {
  console.error("[kas]", e);
  return { ok: false, error: "Gagal menyimpan. Coba lagi." };
}

function revalidate() {
  revalidatePath("/admin");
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

// ---- opening balance ---------------------------------------------------------

export async function saveOpening(balance: number, date: string): Promise<KasResult> {
  if (!(await isAdmin())) return DENIED;
  const openingBalance = Number(balance);
  if (!Number.isInteger(openingBalance) || Math.abs(openingBalance) > MAX_BALANCE) return { ok: false, error: "Saldo awal tidak valid." };
  if (!isIsoDate(String(date))) return { ok: false, error: "Tanggal saldo awal tidak valid." };
  try {
    const data = { openingBalance, openingDate: toDate(date) };
    const row = await kasRow();
    if (row) await prisma.cashAccount.update({ where: { id: row.id }, data });
    else await prisma.cashAccount.create({ data: { name: "Kas", kind: "KAS", isDefault: true, ...data } });
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---- other money in and out ----------------------------------------------------

export type TransactionInput = {
  date: string;
  type: "MASUK" | "KELUAR";
  amount: number;
  label: string;
  note: string;
  requestKey?: string; // the same for every try (lib/save-once.ts)
};

export async function saveTransaction(input: TransactionInput): Promise<KasResult> {
  if (!(await isAdmin())) return DENIED;
  const dateError = checkDate(input.date);
  if (dateError) return { ok: false, error: dateError };
  if (!["MASUK", "KELUAR"].includes(input.type)) return { ok: false, error: "Jenis tidak valid." };
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) return { ok: false, error: "Jumlah uang tidak valid." };
  const label = String(input.label ?? "").trim().replace(/\s+/g, " ");
  const note = String(input.note ?? "").trim();
  if (label.length > 80 || note.length > 200) return { ok: false, error: "Keterangan terlalu panjang." };
  try {
    const row = await kasRow();
    if (!row) return NO_OPENING;
    // Earlier money is already inside the opening balance; it would not count.
    if (input.date < row.openingDate.toISOString().slice(0, 10)) return { ok: false, error: "Tanggal sebelum saldo awal Kas." };
    const data = { date: toDate(input.date), type: input.type, accountId: row.id, amount, label, note };
    const saved = await saveOnce({ key: input.requestKey, action: "saveTransaction", content: data }, async (tx) => {
      await tx.cashTransaction.create({ data });
    });
    if (!saved.ok) return saved;
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTransaction(id: number): Promise<KasResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.cashTransaction.deleteMany({ where: { id: Number(id) } });
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// "Cocokkan Kas": records the difference between the money that is really
// there and the app's Kas at the end of `date`.
export async function adjustKas(date: string, actual: number, requestKey?: string): Promise<KasResult> {
  if (!(await isAdmin())) return DENIED;
  const dateError = checkDate(date);
  if (dateError) return { ok: false, error: dateError };
  const counted = Number(actual);
  if (!Number.isInteger(counted) || Math.abs(counted) > MAX_BALANCE) return { ok: false, error: "Jumlah uang tidak valid." };
  try {
    const [row, opening] = await Promise.all([kasRow(), loadKasOpening()]);
    if (!row || !opening) return NO_OPENING;
    const saved = await saveOnce({ key: requestKey, action: "adjustKas", content: [date, counted] }, async (tx) => {
      // One at a time: two counts at once would both record the same difference.
      await tx.$queryRaw`SELECT id FROM "CashAccount" WHERE id = ${row.id} FOR UPDATE`;
      const current = kasAt(opening, await loadFlows(opening.date), date);
      if (current === null) throw new Refused("Tanggal sebelum saldo awal Kas.");
      const diff = counted - current;
      if (diff === 0) throw new Refused("Sudah cocok, tidak ada yang perlu disesuaikan.");
      if (Math.abs(diff) > MAX_AMOUNT) throw new Refused("Selisih terlalu besar. Cek saldo awal Kas.");
      await tx.cashTransaction.create({
        data: {
          date: toDate(date),
          type: diff > 0 ? "MASUK" : "KELUAR",
          accountId: row.id,
          amount: Math.abs(diff),
          label: ADJUSTMENT,
          note: `Uang dihitung ${counted.toLocaleString("id-ID")}`,
        },
      });
    });
    if (!saved.ok) return saved;
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
