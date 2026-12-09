"use server";

// Employees, daily attendance, and writing the day's wages to the cash book.

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { MAX_AMOUNT } from "@/lib/cashbook";
import { maxEntryDate } from "@/lib/sales-month";
import { dayWage, STATUS_ORDER, wageNote, wageRef, type AttendanceStatus } from "@/lib/attendance";

export type AttendanceResult = { ok: boolean; error?: string; recorded?: number };

const DENIED: AttendanceResult = { ok: false, error: "Tidak diizinkan." };
const WAGE_KEY = "UPAH";

const isIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);

function fail(e: unknown): AttendanceResult {
  console.error("[attendance]", e);
  return { ok: false, error: "Gagal menyimpan. Coba lagi." };
}

function revalidate() {
  revalidatePath("/admin/attendance");
  revalidatePath("/admin/cashbook");
}

// ---- employees ---------------------------------------------------------------

export type EmployeeInput = { id?: number; name: string; dailyWage: number; active: boolean; note: string };

export async function saveEmployee(input: EmployeeInput): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  const wage = Number(input.dailyWage);
  if (!name) return { ok: false, error: "Nama wajib diisi." };
  if (name.length > 60) return { ok: false, error: "Nama terlalu panjang." };
  if (!Number.isInteger(wage) || wage < 0 || wage > 10_000_000) return { ok: false, error: "Upah harian tidak valid." };
  const note = String(input.note ?? "").trim();
  if (note.length > 200) return { ok: false, error: "Catatan terlalu panjang." };
  try {
    const data = { name, dailyWage: wage, active: !!input.active, note };
    if (input.id) {
      await prisma.employee.update({ where: { id: Number(input.id) }, data });
    } else {
      const last = await prisma.employee.aggregate({ _max: { sortOrder: true } });
      await prisma.employee.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 10 } });
    }
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// Employees with attendance history are only deactivated, so old wages stay explainable.
export async function deleteEmployee(id: number): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  try {
    const used = await prisma.attendance.count({ where: { employeeId: Number(id) } });
    if (used) await prisma.employee.update({ where: { id: Number(id) }, data: { active: false } });
    else await prisma.employee.delete({ where: { id: Number(id) } });
    revalidate();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---- attendance --------------------------------------------------------------

export async function setAttendance(employeeId: number, date: string, status: AttendanceStatus | null): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  if (!isIsoDate(String(date))) return { ok: false, error: "Tanggal tidak valid." };
  const max = maxEntryDate();
  if (max && date > max) return { ok: false, error: "Tanggal tidak boleh di masa depan." };
  if (status !== null && !STATUS_ORDER.includes(status)) return { ok: false, error: "Status tidak valid." };
  try {
    const where = { employeeId_date: { employeeId: Number(employeeId), date: toDate(date) } };
    if (status === null) await prisma.attendance.deleteMany({ where: where.employeeId_date });
    else await prisma.attendance.upsert({ where, create: { ...where.employeeId_date, status }, update: { status } });
    revalidatePath("/admin/attendance");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---- wages → cash book -------------------------------------------------------

async function writeWages(dates: string[]): Promise<number> {
  const category = await prisma.expenseCategory.findUnique({ where: { key: WAGE_KEY }, select: { id: true } });
  if (!category) throw new Error("NO_WAGE_CATEGORY");
  const marks = await prisma.attendance.findMany({
    where: { date: { in: dates.map(toDate) } },
    select: { date: true, status: true, employee: { select: { id: true, dailyWage: true } } },
  });
  let written = 0;
  for (const date of dates) {
    const day = marks.filter((m) => m.date.toISOString().slice(0, 10) === date);
    const wages = new Map(day.map((m) => [m.employee.id, m.employee.dailyWage]));
    const w = dayWage(
      day.map((m) => ({ employeeId: m.employee.id, status: m.status })),
      (id) => wages.get(id) ?? 0,
    );
    const ref = wageRef(date);
    if (w.total <= 0) {
      await prisma.expense.deleteMany({ where: { ref } });
      continue;
    }
    const data = {
      date: toDate(date),
      categoryId: category.id,
      name: "Upah karyawan",
      qty: w.workers,
      unitPrice: null,
      amount: Math.min(w.total, MAX_AMOUNT),
      note: `Dari absensi: ${wageNote(w.full, w.half)}`,
    };
    await prisma.expense.upsert({ where: { ref }, create: { ...data, ref }, update: data });
    written++;
  }
  return written;
}

// Writes (or updates) the wage entry of each given day; a day with no paid
// attendance removes its old entry.
export async function recordWages(dates: string[]): Promise<AttendanceResult> {
  if (!(await isAdmin())) return DENIED;
  const max = maxEntryDate();
  const list = [...new Set((Array.isArray(dates) ? dates : []).map(String))];
  if (!list.length || list.length > 31 || !list.every(isIsoDate)) return { ok: false, error: "Tanggal tidak valid." };
  if (max && list.some((d) => d > max)) return { ok: false, error: "Tanggal tidak boleh di masa depan." };
  try {
    const recorded = await writeWages(list);
    revalidate();
    return { ok: true, recorded };
  } catch (e) {
    if (e instanceof Error && e.message === "NO_WAGE_CATEGORY") {
      return { ok: false, error: "Kategori \"Upah Karyawan\" tidak ditemukan di Buku Kas." };
    }
    return fail(e);
  }
}
