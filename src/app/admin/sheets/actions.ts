"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { DEMO_LOCKED_MESSAGE, isDemoMode } from "@/lib/demo/guard";
import { getSheets, isSheetsConfigured, parseSpreadsheetId, SheetsError } from "@/lib/google-sheets";
import { BOOK_LABEL, pushBook, type BookKind } from "@/lib/book-sheets-sync";

export type BookSheetState = { ok: boolean; message?: string; error?: string };

const KINDS: BookKind[] = ["KEUANGAN", "HPP"];

function check(kind: BookKind, year: number): string | null {
  if (!KINDS.includes(kind)) return "Jenis buku tidak dikenal.";
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return "Tahun tidak valid.";
  return null;
}

const fail = (e: unknown): BookSheetState => {
  if (e instanceof SheetsError) return { ok: false, error: e.message };
  console.error("Google Sheets sync failed", e);
  return { ok: false, error: "Gagal terhubung ke Google Sheets. Coba lagi." };
};

// Connect a file and fill it straight away.
export async function linkBookSheet(kind: BookKind, year: number, link: string): Promise<BookSheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  if (!isSheetsConfigured()) return { ok: false, error: "Google Sheets belum dikonfigurasi di server." };
  const bad = check(kind, Number(year));
  if (bad) return { ok: false, error: bad };
  const spreadsheetId = parseSpreadsheetId(String(link ?? ""));
  if (!spreadsheetId) return { ok: false, error: "Link Google Sheets tidak valid." };

  try {
    const { title } = await getSheets(spreadsheetId); // checks the file is shared with us
    await prisma.bookSpreadsheet.upsert({
      where: { kind_year: { kind, year: Number(year) } },
      create: { kind, year: Number(year), spreadsheetId },
      update: { spreadsheetId, lastPushedAt: null, lastPushError: null },
    });
    await pushBook(kind, Number(year));
    revalidatePath("/admin/sheets");
    return { ok: true, message: `Terhubung ke "${title}" dan sudah diisi.` };
  } catch (e) {
    revalidatePath("/admin/sheets");
    return fail(e);
  }
}

export async function unlinkBookSheet(kind: BookKind, year: number): Promise<BookSheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  if (isDemoMode()) return { ok: false, error: DEMO_LOCKED_MESSAGE };
  const bad = check(kind, Number(year));
  if (bad) return { ok: false, error: bad };
  await prisma.bookSpreadsheet.deleteMany({ where: { kind, year: Number(year) } });
  revalidatePath("/admin/sheets");
  return { ok: true };
}

export async function pushBookSheet(kind: BookKind, year: number): Promise<BookSheetState> {
  if (!(await isAdmin())) return { ok: false, error: "Tidak diizinkan." };
  const bad = check(kind, Number(year));
  if (bad) return { ok: false, error: bad };
  try {
    await pushBook(kind, Number(year));
    revalidatePath("/admin/sheets");
    return { ok: true, message: `Google Sheets ${BOOK_LABEL[kind]} ${year} diperbarui.` };
  } catch (e) {
    return fail(e);
  }
}
