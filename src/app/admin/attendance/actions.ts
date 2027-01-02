"use server";

// Employees, their daily attendance (Masuk / Ijin) and their wages.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { autoPushBooks } from "@/lib/book-sheets-sync";
import { WAGE_KEY } from "@/lib/cashbook";
import { formatRupiah } from "@/lib/flavors";
import { Refused, saveOnce } from "@/lib/save-once";
import { prisma } from "@/lib/prisma";
import { anyCase } from "@/lib/database-provider";
import { isAdmin } from "@/lib/require-admin";
import { maxEntryDate } from "@/lib/sales-month";
import { isIsoDate, NOTE_MAX, OPENING_MAX, STATUSES, WAGE_MAX, WAGE_PAID, wageNote, wageOn, type AttendanceStatus } from "@/lib/attendance";

export type AttendanceResult = { ok: boolean; error?: string; count?: number };

const DENIED: AttendanceResult = { ok: false, error: "Tidak diizinkan." };
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
const cleanName = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");

function fail(e: unknown): AttendanceResult {
  console.error("[attendance]", e);
  return { ok: false, error: "Gagal menyimpan. Coba lagi." };
}

function checkDate(date: unknown): string | null {
  if (!isIsoDate(date)) return "Tanggal tidak valid.";
  const max = maxEntryDate();
  if (max && date > max) return "Tanggal tidak boleh di masa depan.";
  return null;
}

const done = (count?: number): AttendanceResult => {
  revalidatePath("/admin/attendance", "layout");
  return { ok: true, count };
};

// ---- employees ---------------------------------------------------------------

export type EmployeeInput = {
  id?: number;
  name: string;
  openingDays: number; // days worked up to and including openingDate
  openingDate: string | null;
  // Daily wage from a date on; null: no wage. Left out: unchanged.
  wage?: { amount: number; from: string } | null;
};

export async function saveEmployee(input: EmployeeInput): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: "Nama wajib diisi." };
  if (name.length > 60) return { ok: false, error: "Nama terlalu panjang." };
  const openingDays = Number(input.openingDays ?? 0);
  if (!Number.isInteger(openingDays) || openingDays < 0 || openingDays > OPENING_MAX) {
    return { ok: false, error: "Jumlah hari masuk tidak valid." };
  }
  const openingDate = input.openingDate ? String(input.openingDate) : null;
  if (openingDays > 0 && !openingDate) return { ok: false, error: "Isi tanggal hitungan awalnya." };
  if (openingDate) {
    const bad = checkDate(openingDate);
    if (bad) return { ok: false, error: bad };
  }
  const wage = input.wage;
  if (wage) {
    if (!Number.isInteger(wage.amount) || wage.amount < 1 || wage.amount > WAGE_MAX) return { ok: false, error: "Gaji per hari tidak valid." };
    if (!isIsoDate(wage.from)) return { ok: false, error: "Tanggal mulai gajinya tidak valid." };
  }
  const opening = { openingDays, openingDate: openingDate ? toDate(openingDate) : null };
  const id = input.id ? Number(input.id) : undefined;
  try {
    const same = await prisma.employee.findFirst({
      where: { active: true, name: anyCase(name), ...(id ? { NOT: { id } } : {}) },
      select: { id: true },
    });
    if (same) return { ok: false, error: `"${name}" sudah ada di daftar.` };
    await prisma.$transaction(async (tx) => {
      let employeeId = id;
      if (id) {
        await tx.employee.update({ where: { id }, data: { name, ...opening } });
      } else {
        const last = await tx.employee.aggregate({ _max: { sortOrder: true } });
        const made = await tx.employee.create({ data: { name, ...opening, sortOrder: (last._max.sortOrder ?? 0) + 10 } });
        employeeId = made.id;
      }
      if (wage === undefined || !employeeId) return;
      // The new wage holds from its date on, so later ones make way.
      await tx.employeeWage.deleteMany({ where: { employeeId, ...(wage ? { startDate: { gte: toDate(wage.from) } } : {}) } });
      if (wage) await tx.employeeWage.create({ data: { employeeId, startDate: toDate(wage.from), amount: wage.amount } });
    });
    return done();
  } catch (e) {
    return fail(e);
  }
}

// "Hapus" for someone who stopped working: their history is kept (inactive),
// unless they were never marked at all.
export async function removeEmployee(id: number): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const used = await prisma.attendance.count({ where: { employeeId: Number(id) } });
    if (used) await prisma.employee.update({ where: { id: Number(id) }, data: { active: false } });
    else await prisma.employee.delete({ where: { id: Number(id) } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function restoreEmployee(id: number): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    await prisma.employee.update({ where: { id: Number(id) }, data: { active: true } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

// Deletes an inactive employee together with all their attendance.
export async function purgeEmployee(id: number): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const { count } = await prisma.employee.deleteMany({ where: { id: Number(id), active: false } });
    if (!count) return { ok: false, error: "Nonaktifkan karyawan dulu sebelum dihapus permanen." };
    return done();
  } catch (e) {
    return fail(e);
  }
}

// ---- attendance --------------------------------------------------------------

// status null clears the day.
export async function setAttendance(
  employeeId: number,
  date: string,
  status: AttendanceStatus | null,
  note = "",
): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const bad = checkDate(date);
  if (bad) return { ok: false, error: bad };
  if (status !== null && !STATUSES.includes(status)) return { ok: false, error: "Status tidak valid." };
  const text = status === "IJIN" ? String(note ?? "").trim().replace(/\s+/g, " ") : "";
  if (text.length > NOTE_MAX) return { ok: false, error: "Keterangan terlalu panjang." };
  try {
    const key = { employeeId: Number(employeeId), date: toDate(date) };
    return await prisma.$transaction(async (tx) => {
      // Waits for a payment of this employee that is being saved (payWages).
      await tx.$queryRaw`SELECT id FROM "Employee" WHERE id = ${key.employeeId} FOR UPDATE`;
      if (status !== "MASUK" && (await tx.attendance.count({ where: { ...key, wageExpenseId: { not: null } } }))) {
        return { ok: false, error: WAGE_PAID };
      }
      if (status === null) await tx.attendance.deleteMany({ where: key });
      else await tx.attendance.upsert({ where: { employeeId_date: key }, create: { ...key, status, note: text }, update: { status, note: text } });
      return done();
    });
  } catch (e) {
    return fail(e);
  }
}

// Marks every active employee not yet filled in that day as Masuk.
export async function markAllPresent(date: string): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const bad = checkDate(date);
  if (bad) return { ok: false, error: bad };
  try {
    const day = toDate(date);
    const open = await prisma.employee.findMany({
      where: { active: true, attendance: { none: { date: day } } },
      select: { id: true },
    });
    const { count } = await prisma.attendance.createMany({
      data: open.map((e) => ({ employeeId: e.id, date: day, status: "MASUK" as const })),
      skipDuplicates: true,
    });
    return done(count);
  } catch (e) {
    return fail(e);
  }
}

// ---- wages -------------------------------------------------------------------

export type PayWagesInput = {
  from: string; // days worked from … to …, both included
  to: string;
  employeeIds: number[];
  date: string; // the day the money was paid: the date in the cash book
  expected: number; // the total shown on the button
  requestKey?: string; // the same for every try (lib/save-once.ts)
};

function paidDone(): AttendanceResult {
  revalidatePath("/admin/cashbook");
  revalidatePath("/admin/accounts");
  revalidatePath("/admin/profit");
  revalidatePath("/admin");
  after(() => autoPushBooks("KEUANGAN")); // keep the Google Sheets copy in step
  return done();
}

// "Bayar upah": every unpaid day worked in the period becomes one entry in the
// cash book, under "Upah Karyawan".
export async function payWages(input: PayWagesInput): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const bad = checkDate(input.date) ?? checkDate(input.from) ?? checkDate(input.to);
  if (bad) return { ok: false, error: bad };
  const ids = [...new Set((Array.isArray(input.employeeIds) ? input.employeeIds : []).map(Number))].filter(Number.isInteger).sort((a, b) => a - b);
  if (!ids.length || ids.length > 500) return { ok: false, error: "Pilih karyawan yang dibayar." };
  const expected = Number(input.expected);
  try {
    const category = await prisma.expenseCategory.findUnique({ where: { key: WAGE_KEY }, select: { id: true } });
    if (!category) return { ok: false, error: "Kategori Upah Karyawan tidak ada di Buku Kas." };
    const saved = await saveOnce({ key: input.requestKey, action: "payWages", content: [input.from, input.to, ids, input.date, expected] }, async (tx) => {
      // Locked in one order, so two phones can't pay the same day twice.
      for (const id of ids) await tx.$queryRaw`SELECT id FROM "Employee" WHERE id = ${id} FOR UPDATE`;
      const days = await tx.attendance.findMany({
        where: { employeeId: { in: ids }, status: "MASUK", wageExpenseId: null, date: { gte: toDate(input.from), lte: toDate(input.to) } },
        select: { id: true, date: true, employee: { select: { id: true, name: true, sortOrder: true, wages: { select: { startDate: true, amount: true } } } } },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      });
      const byAmount = new Map<number, number[]>(); // wage -> attendance ids
      const people = new Map<number, { name: string; days: number; sortOrder: number }>();
      let total = 0;
      for (const d of days) {
        const wage = wageOn(d.employee.wages.map((w) => ({ from: w.startDate.toISOString().slice(0, 10), amount: w.amount })), d.date.toISOString().slice(0, 10));
        if (wage === null) continue;
        total += wage;
        byAmount.set(wage, [...(byAmount.get(wage) ?? []), d.id]);
        const p = people.get(d.employee.id) ?? { name: d.employee.name, days: 0, sortOrder: d.employee.sortOrder };
        people.set(d.employee.id, { ...p, days: p.days + 1 });
      }
      if (total === 0) throw new Refused("Tidak ada upah yang perlu dibayar. Mungkin sudah dibayar dari HP lain.");
      if (total !== expected) throw new Refused(`Jumlahnya berubah jadi ${formatRupiah(total)}. Periksa lagi, lalu bayar.`);
      const count = [...people.values()].reduce((s, p) => s + p.days, 0);
      const expense = await tx.expense.create({
        data: {
          date: toDate(input.date),
          categoryId: category.id,
          name: "Upah karyawan",
          qty: byAmount.size === 1 ? count : null,
          unitPrice: byAmount.size === 1 ? [...byAmount.keys()][0] : null,
          amount: total,
          note: wageNote([...people].sort(([a, x], [b, y]) => x.sortOrder - y.sortOrder || a - b).map(([, p]) => p)),
        },
      });
      for (const [wagePaid, rows] of byAmount) await tx.attendance.updateMany({ where: { id: { in: rows } }, data: { wagePaid, wageExpenseId: expense.id } });
      return expense.id;
    });
    if (!saved.ok) return saved;
  } catch (e) {
    return fail(e);
  }
  return paidDone();
}

// Takes a payment back: out of the cash book, and its days are unpaid again.
export async function cancelWages(expenseId: number): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const id = Number(expenseId);
  try {
    const gone = await prisma.$transaction(async (tx) => {
      const { count } = await tx.attendance.updateMany({ where: { wageExpenseId: id }, data: { wagePaid: null, wageExpenseId: null } });
      if (count) await tx.expense.deleteMany({ where: { id } });
      return count === 0;
    });
    if (gone) return { ok: false, error: "Pembayaran ini sudah dibatalkan." };
  } catch (e) {
    return fail(e);
  }
  return paidDone();
}
