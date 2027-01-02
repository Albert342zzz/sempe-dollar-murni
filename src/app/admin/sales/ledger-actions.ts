"use server";

// Piutang payments, opening balances ("saldo awal") and the shop list.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { SpecialChange } from "@/lib/special-prices";
import { logPrices } from "@/lib/price-log";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/require-admin";
import { Refused, saveOnce } from "@/lib/save-once";
import { asDate } from "@/lib/sales-entries";
import { cleanCustomerName, customerIdFor, customerKey } from "@/lib/sales-customers";
import { checkPayment, paidSum, PAYMENT_METHODS } from "@/lib/sales-ledger";
import { isValidYearMonth, maxEntryDate } from "@/lib/sales-month";
import { autoPushYears } from "@/lib/sales-sheet-sync";

export type LedgerState = { ok: boolean; error?: string };

const denied: LedgerState = { ok: false, error: "Tidak diizinkan." };
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function done(...years: number[]): LedgerState {
  revalidatePath("/admin/sales", "layout");
  revalidatePath("/admin");
  after(() => autoPushYears(...years));
  return { ok: true };
}

// ---- payments ----------------------------------------------------------------

export type PaymentInput = {
  receiptId?: number;
  openingDebtId?: number;
  date: string;
  amount: number;
  method: string;
  note?: string;
  requestKey?: string; // the same for every try (lib/save-once.ts)
};

export async function addPayment(input: PaymentInput): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const date = String(input.date ?? "");
  const amount = Number(input.amount);
  const method = PAYMENT_METHODS.includes(input.method as (typeof PAYMENT_METHODS)[number]) ? input.method : "Lainnya";
  const note = String(input.note ?? "").trim().slice(0, 200);

  if (!input.receiptId && !input.openingDebtId) return { ok: false, error: "Pilih nota yang dibayar." };

  let ownYear = 0;
  const saved = await saveOnce(
    { key: input.requestKey, action: "addPayment", content: [input.receiptId, input.openingDebtId, date, amount, method, note] },
    async (tx) => {
      // The debt stays locked until the payment is saved, so two phones paying
      // it at the same moment can't both see the full amount still open.
      let target: { receiptId?: number; openingDebtId?: number };
      let debt: number, paid: number, earliest: string | null;
      if (input.receiptId) {
        const id = Number(input.receiptId);
        await tx.$queryRaw`SELECT id FROM "SalesReceipt" WHERE id = ${id} FOR UPDATE`;
        const r = await tx.salesReceipt.findUnique({
          where: { id },
          include: { payments: { select: { amount: true } }, report: { select: { periodYear: true } } },
        });
        if (!r) throw new Refused("Nota sudah tidak ada. Muat ulang halaman.");
        target = { receiptId: r.id };
        debt = r.debt;
        paid = paidSum(r.payments);
        earliest = iso(r.date);
        ownYear = r.report.periodYear;
      } else {
        const id = Number(input.openingDebtId);
        await tx.$queryRaw`SELECT id FROM "SalesOpeningDebt" WHERE id = ${id} FOR UPDATE`;
        const o = await tx.salesOpeningDebt.findUnique({ where: { id }, include: { payments: { select: { amount: true } } } });
        if (!o) throw new Refused("Saldo awal sudah tidak ada. Muat ulang halaman.");
        target = { openingDebtId: o.id };
        debt = o.amount;
        paid = paidSum(o.payments);
        earliest = iso(o.date);
        ownYear = o.year;
      }

      const error = checkPayment({ amount, date }, Math.max(0, debt - paid), earliest, maxEntryDate());
      if (error) throw new Refused(error);
      await tx.salesPayment.create({ data: { ...target, date: asDate(date), amount, method, note } });
    },
  );
  if (!saved.ok) return saved;
  const paidIn = Number(date.slice(0, 4));
  return done(ownYear || paidIn, paidIn);
}

export async function deletePayment(id: number): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const p = await prisma.salesPayment.findUnique({
    where: { id: Number(id) },
    include: { receipt: { select: { report: { select: { periodYear: true } } } }, openingDebt: { select: { year: true } } },
  });
  if (!p) return { ok: false, error: "Pembayaran sudah tidak ada." };
  await prisma.salesPayment.delete({ where: { id: p.id } });
  return done(p.receipt?.report.periodYear ?? p.openingDebt?.year ?? p.date.getUTCFullYear(), p.date.getUTCFullYear());
}

// ---- opening balances ----------------------------------------------------------

export type OpeningDebtInput = {
  id?: number;
  year: number;
  customer: string;
  date?: string; // original receipt date, optional
  amount: number;
  note?: string;
  requestKey?: string; // new ones: the same for every try (lib/save-once.ts)
};

export async function saveOpeningDebt(input: OpeningDebtInput): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const year = Number(input.year);
  if (!isValidYearMonth(year, 1)) return { ok: false, error: "Tahun tidak valid." };
  const customerId = await customerIdFor(String(input.customer ?? ""));
  if (!customerId) return { ok: false, error: "Isi nama toko atau pemiliknya." };
  const amount = Number(input.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 10_000_000_000) return { ok: false, error: "Nominal harus angka bulat lebih dari 0." };
  const date = String(input.date ?? "").trim();
  if (date && !isIsoDate(date)) return { ok: false, error: "Tanggal nota tidak valid." };
  // It is owed when the year starts, so the receipt is from before that.
  if (date && date >= `${year}-01-01`) return { ok: false, error: `Tanggal nota harus sebelum 1 Januari ${year}.` };
  const note = String(input.note ?? "").trim().slice(0, 200);
  const data = { year, customerId, amount, date: date ? asDate(date) : null, note };

  if (input.id) {
    const id = Number(input.id);
    // Locked like in addPayment: no payment can come in between check and save.
    const saved = await prisma.$transaction(async (tx): Promise<{ error: string } | { oldYear: number }> => {
      await tx.$queryRaw`SELECT id FROM "SalesOpeningDebt" WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.salesOpeningDebt.findUnique({ where: { id }, include: { payments: { select: { amount: true } } } });
      if (!existing) return { error: "Saldo awal sudah tidak ada." };
      const paid = paidSum(existing.payments);
      if (amount < paid) return { error: `Sudah dibayar ${paid.toLocaleString("id-ID")}; nominal tidak boleh kurang dari itu.` };
      await tx.salesOpeningDebt.update({ where: { id }, data });
      return { oldYear: existing.year };
    });
    return "error" in saved ? { ok: false, error: saved.error } : done(year, saved.oldYear);
  }
  const saved = await saveOnce({ key: input.requestKey, action: "saveOpeningDebt", content: data }, async (tx) => {
    await tx.salesOpeningDebt.create({ data });
  });
  if (!saved.ok) return saved;
  return done(year);
}

export async function deleteOpeningDebt(id: number): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const o = await prisma.salesOpeningDebt.findUnique({ where: { id: Number(id) }, include: { payments: { select: { date: true } } } });
  if (!o) return { ok: false, error: "Saldo awal sudah tidak ada." };
  await prisma.salesOpeningDebt.delete({ where: { id: o.id } }); // payments cascade
  return done(o.year, ...o.payments.map((p) => p.date.getUTCFullYear()));
}

// ---- shop list -------------------------------------------------------------

// Years whose book shows the shop (its receipts and opening balances).
async function shopYears(customerId: number): Promise<number[]> {
  const [reports, openings] = await Promise.all([
    prisma.salesReport.findMany({ where: { receipts: { some: { customerId } } }, select: { periodYear: true }, distinct: ["periodYear"] }),
    prisma.salesOpeningDebt.findMany({ where: { customerId }, select: { year: true }, distinct: ["year"] }),
  ]);
  return [...reports.map((r) => r.periodYear), ...openings.map((o) => o.year)];
}

export type CustomerInput = { id?: number; name: string; contact?: string; note?: string; tierId?: number | null };

export async function saveCustomer(input: CustomerInput): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const name = cleanCustomerName(String(input.name ?? ""));
  if (!name) return { ok: false, error: "Isi nama toko atau pemiliknya." };
  const key = customerKey(name);
  const contact = String(input.contact ?? "").trim().slice(0, 200);
  const note = String(input.note ?? "").trim().slice(0, 300);
  // Price group: undefined keeps the current one, null = general prices.
  let tierId: number | null | undefined = undefined;
  if (input.tierId === null) tierId = null;
  else if (input.tierId !== undefined) {
    const tier = await prisma.priceTier.findUnique({ where: { id: Number(input.tierId) }, select: { id: true } });
    if (!tier) return { ok: false, error: "Golongan harga sudah tidak ada. Muat ulang halaman." };
    tierId = tier.id;
  }
  const clash = await prisma.salesCustomer.findUnique({ where: { key }, select: { id: true } });
  if (clash && clash.id !== Number(input.id)) {
    return { ok: false, error: `Toko "${name}" sudah ada di daftar. Pakai "Gabungkan" kalau keduanya toko yang sama.` };
  }

  if (input.id) {
    const id = Number(input.id);
    const existing = await prisma.salesCustomer.findUnique({ where: { id } });
    if (!existing) return { ok: false, error: "Toko sudah tidak ada." };
    // A rename also updates the name written on its receipts.
    await prisma.$transaction([
      prisma.salesCustomer.update({ where: { id }, data: { name, key, contact, note, tierId } }),
      prisma.salesReceipt.updateMany({ where: { customerId: id }, data: { customer: name } }),
    ]);
    return done(...(existing.name !== name ? await shopYears(id) : []));
  }
  await prisma.salesCustomer.create({ data: { name, key, contact, note, tierId: tierId ?? null } });
  return done();
}

// Two entries for the same shop (typo, old name): move everything to one.
export async function mergeCustomer(sourceId: number, targetId: number): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  if (Number(sourceId) === Number(targetId)) return { ok: false, error: "Pilih toko lain sebagai tujuan." };
  const [source, target] = await Promise.all([
    prisma.salesCustomer.findUnique({ where: { id: Number(sourceId) } }),
    prisma.salesCustomer.findUnique({ where: { id: Number(targetId) } }),
  ]);
  if (!source || !target) return { ok: false, error: "Toko sudah tidak ada. Muat ulang halaman." };
  const years = await shopYears(source.id);
  await prisma.$transaction([
    prisma.salesReceipt.updateMany({ where: { customerId: source.id }, data: { customerId: target.id, customer: target.name } }),
    prisma.salesOpeningDebt.updateMany({ where: { customerId: source.id }, data: { customerId: target.id } }),
    // Special prices move along, unless the target already has its own.
    prisma.$executeRaw`
      INSERT INTO "CustomerPrice" ("customerId", "flavorId", "sizeId", "price")
      SELECT t."id", s."flavorId", s."sizeId", s."price"
      FROM "CustomerPrice" s JOIN "SalesCustomer" t ON t."id" = ${target.id}
      WHERE s."customerId" = ${source.id} AND NOT EXISTS (
        SELECT 1 FROM "CustomerPrice" o
        WHERE o."customerId" = t."id" AND o."flavorId" = s."flavorId" AND o."sizeId" = s."sizeId")`,
    prisma.salesCustomer.delete({ where: { id: source.id } }),
  ]);
  return done(...years);
}

export async function deleteCustomer(id: number): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const c = await prisma.salesCustomer.findUnique({
    where: { id: Number(id) },
    include: { _count: { select: { receipts: true, openingDebts: true } } },
  });
  if (!c) return { ok: false, error: "Toko sudah tidak ada." };
  if (c._count.receipts || c._count.openingDebts) {
    return { ok: false, error: "Toko ini sudah punya nota atau saldo awal. Gabungkan ke toko lain kalau ingin menghapusnya." };
  }
  await prisma.salesCustomer.delete({ where: { id: c.id } });
  return done();
}

// ---- special prices per shop ("harga khusus") --------------------------------

export type CustomerPriceInput = SpecialChange;

// Only the given prices change (null = back to the normal price), so two admins
// working on the same shop do not undo each other.
export async function saveCustomerPrices(customerId: number, prices: CustomerPriceInput[]): Promise<LedgerState> {
  if (!(await isAdmin())) return denied;
  const id = Number(customerId);
  const list = Array.isArray(prices) ? prices : [];
  if (list.length > 2000) return { ok: false, error: "Terlalu banyak harga." };
  for (const p of list) {
    if (p.price !== null && (!Number.isInteger(p.price) || p.price < 0 || p.price > 2_000_000_000)) {
      return { ok: false, error: "Ada harga yang tidak valid." };
    }
  }
  const shop = await prisma.salesCustomer.findUnique({ where: { id }, select: { name: true } });
  if (!shop) return { ok: false, error: "Toko sudah tidak ada. Muat ulang halaman." };
  const seen = new Set<string>();
  const rows = list.filter((p) => {
    const k = `${p.flavorId}|${p.sizeId}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "SalesCustomer" WHERE id = ${id} FOR UPDATE`;
      const before = await tx.customerPrice.findMany({ where: { customerId: id } });
      const changed = rows.map((p) => ({ customerId: id, flavorId: String(p.flavorId), sizeId: Number(p.sizeId), price: p.price }));
      const isChanged = (b: { flavorId: string; sizeId: number }) => changed.some((c) => c.flavorId === b.flavorId && c.sizeId === b.sizeId);
      const set = changed.flatMap((c) => (c.price === null ? [] : [{ ...c, price: c.price }]));
      const after = [...before.filter((b) => !isChanged(b)), ...set];
      if (changed.length) await tx.customerPrice.deleteMany({ where: { customerId: id, OR: changed.map(({ flavorId, sizeId }) => ({ flavorId, sizeId })) } });
      await tx.customerPrice.createMany({ data: set });
      await logPrices(tx, "TOKO", shop.name, before, after);
    });
  } catch (e) {
    console.error("[customer prices]", e);
    return { ok: false, error: "Gagal menyimpan. Pastikan rasa dan ukurannya masih ada." };
  }
  revalidatePath("/admin/sales", "layout");
  revalidatePath("/admin/products");
  return { ok: true };
}
