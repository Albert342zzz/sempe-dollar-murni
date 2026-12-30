"use server";

// Employees and their daily attendance (Masuk / Ijin).

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { anyCase } from "@/lib/database-provider";
import { isAdmin } from "@/lib/require-admin";
import { maxEntryDate } from "@/lib/sales-month";
import { isIsoDate, NOTE_MAX, OPENING_MAX, STATUSES, type AttendanceStatus } from "@/lib/attendance";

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
  revalidatePath("/admin/attendance");
  return { ok: true, count };
};

// ---- employees ---------------------------------------------------------------

export type EmployeeInput = {
  id?: number;
  name: string;
  openingDays: number; // days worked up to and including openingDate
  openingDate: string | null;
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
  const opening = { openingDays, openingDate: openingDate ? toDate(openingDate) : null };
  const id = input.id ? Number(input.id) : undefined;
  try {
    const same = await prisma.employee.findFirst({
      where: { active: true, name: anyCase(name), ...(id ? { NOT: { id } } : {}) },
      select: { id: true },
    });
    if (same) return { ok: false, error: `"${name}" sudah ada di daftar.` };
    if (id) {
      await prisma.employee.update({ where: { id }, data: { name, ...opening } });
    } else {
      const last = await prisma.employee.aggregate({ _max: { sortOrder: true } });
      await prisma.employee.create({ data: { name, ...opening, sortOrder: (last._max.sortOrder ?? 0) + 10 } });
    }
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
    if (status === null) await prisma.attendance.deleteMany({ where: key });
    else await prisma.attendance.upsert({ where: { employeeId_date: key }, create: { ...key, status, note: text }, update: { status, note: text } });
    return done();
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
