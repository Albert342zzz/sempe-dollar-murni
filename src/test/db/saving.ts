// The save actions of the admin, on the data the reading tests left behind:
// what is saved, what is refused, and two phones saving at the same moment.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { adjustKas, saveOpening, saveTransaction } from "@/app/admin/accounts/actions";
import { cancelWages, markAllPresent, payWages, saveEmployee, setAttendance } from "@/app/admin/attendance/actions";
import { deleteExpense, moveCategory, saveCategory, saveExpense } from "@/app/admin/cashbook/actions";
import { reorderGalleryImages } from "@/app/admin/gallery/actions";
import { addMaterial, addMovement, deleteMaterial, updateMaterial } from "@/app/admin/materials/actions";
import { deleteProduction, saveProduction } from "@/app/admin/production-log/actions";
import { createPriceTier, deletePriceTier, savePricePaste, saveTierPrices, updateFlavorPrices } from "@/app/admin/products/actions";
import { saveGasBatches, savePackaging, saveRecipe, saveSharedCost } from "@/app/admin/recipes/actions";
import { deleteReceipt, saveReceipt, type ReceiptInput } from "@/app/admin/sales/actions";
import { addPayment, deleteCustomer, mergeCustomer, saveCustomer, saveCustomerPrices, saveOpeningDebt } from "@/app/admin/sales/ledger-actions";
import { saveSeasonPlan } from "@/app/admin/season/actions";
import { adjustLeftover, deleteRepack, saveRepack, saveStockEntry } from "@/app/admin/stock/actions";
import { inviteUser } from "@/app/admin/users/actions";
import { adminEmail } from "@/lib/admin-access";
import { savePhotoOutcome, saveRating } from "@/lib/ai/feedback";
import { backupTables, dump, resetSequences, restore } from "@/lib/backup/database";
import { parseBackup } from "@/lib/backup/format";
import { applyOpening } from "@/lib/opening/apply";
import { parseOpening } from "@/lib/opening/schema";
import { receiptStamp } from "@/lib/nota";
import { leftoverNow } from "@/lib/packing-data";
import { perBatch, sharedPerBatch } from "@/lib/hpp";
import { loadGasPrice, loadSharedCosts } from "@/lib/hpp-data";
import { loadFlows } from "@/lib/kas-data";
import { replayMovements, toMovement } from "@/lib/materials";
import { loadProfitYear } from "@/lib/profit-data";
import { loadStockLedger } from "@/lib/product-stock-data";
import { replaceMonth } from "@/lib/sales-entries";
import { stillAdmin } from "@/lib/session-check";
import { record } from "./record";

const TODAY = "2026-11-18";
const ok = { ok: true };
let size: Record<string, number>;

beforeAll(async () => {
  size = Object.fromEntries((await prisma.size.findMany()).map((s) => [s.label, s.id]));
  // A save that fails says why in the log; the tests expect some to fail.
  vi.spyOn(console, "error").mockImplementation(() => {});
  await prisma.sharedCost.deleteMany(); // the demo's gas and wages, so a run costs what its test says
});

const nota = (over: Partial<ReceiptInput> = {}): ReceiptInput => ({
  year: 2026, month: 11, date: TODAY, customer: "Toko Uji Coba", debt: 0,
  lines: [{ flavorId: "wijen", sizeLabel: "250gr", qty: 4, unitPrice: 15_000 }],
  ...over,
});
const receipt = (id?: number) => prisma.salesReceipt.findUniqueOrThrow({ where: { id }, include: { records: true, payments: true, customerRef: true } });

describe("saving the same form twice", () => {
  const key = () => randomUUID();
  const count = async () => ({
    receipts: await prisma.salesReceipt.count(), payments: await prisma.salesPayment.count(), debts: await prisma.salesOpeningDebt.count(),
    expenses: await prisma.expense.count(), kas: await prisma.cashTransaction.count(), materials: await prisma.materialMovement.count(),
    products: await prisma.productMovement.count(), leftovers: await prisma.leftoverMovement.count(),
    runs: await prisma.production.count(), repacks: await prisma.repack.count(),
  });

  it("records it once, also when both tries arrive together", async () => {
    const category = await prisma.expenseCategory.findFirstOrThrow({ where: { archived: false } });
    const material = await prisma.material.findFirstOrThrow({ where: { archived: false } });
    await saveOpening(1_000_000, "2026-01-01");
    const owed = await saveReceipt(nota({ customer: "Toko Dua Kali", debt: 60_000 }));
    const item = { flavorId: "wijen", sizeId: size["250gr"], qty: 3 };
    const forms: [string, (requestKey: string) => Promise<{ ok: boolean; id?: number }>][] = [
      ["receipts", (requestKey) => saveReceipt(nota({ customer: "Toko Tekan Dua Kali", requestKey }))],
      ["payments", (requestKey) => addPayment({ receiptId: owed.id, date: TODAY, amount: 10_000, method: "Tunai", requestKey })],
      ["debts", (requestKey) => saveOpeningDebt({ year: 2026, customer: "Toko Dua Kali", amount: 5_000, requestKey })],
      ["expenses", (requestKey) => saveExpense({ date: TODAY, categoryId: category.id, name: "bensin", qty: null, unitPrice: null, amount: 20_000, note: "", requestKey })],
      ["kas", (requestKey) => saveTransaction({ date: TODAY, type: "MASUK", amount: 7_000, label: "Modal", note: "", requestKey })],
      ["kas", (requestKey) => adjustKas(TODAY, 123_456, requestKey)],
      ["materials", (requestKey) => addMovement(material.id, { type: "BELI", date: TODAY, qty: 2, totalPrice: 10_000, brand: "", supplier: "", note: "", requestKey })],
      ["products", (requestKey) => saveStockEntry({ date: TODAY, type: "MASUK", note: "", items: [item], requestKey })],
      ["leftovers", (requestKey) => adjustLeftover("wijen", 77.5, requestKey)],
      ["runs", (requestKey) => saveProduction({ date: TODAY, flavorId: "wijen", batches: 0.01, packed: [], leftoverKg: 0.1, leftoverUsedKg: 0, outputKg: null, requestKey })],
      ["repacks", (requestKey) => saveRepack({ date: TODAY, flavorId: "wijen", from: [{ sizeId: item.sizeId, qty: 1 }], to: [], leftoverUsedKg: 0, leftoverKg: 0.2, note: "", requestKey })],
    ];
    for (const [table, save] of forms) {
      const k = key();
      const before = await count();
      const [a, b] = await Promise.all([save(k), save(k)]);
      const later = await save(k);
      expect([a, b, later], `${table}: ${JSON.stringify([a, b, later])}`).toMatchObject([ok, ok, ok]);
      expect([b.id, later.id]).toEqual([a.id, a.id]);
      expect((await count())[table as keyof typeof before], table).toBe(before[table as keyof typeof before] + 1);
    }
  });

  it("refuses a used key with something else in it, and frees the key of a refused save", async () => {
    const owed = await saveReceipt(nota({ customer: "Toko Kunci", debt: 60_000 }));
    const pay = (amount: number, requestKey: string) => addPayment({ receiptId: owed.id, date: TODAY, amount, method: "Tunai", requestKey });
    const k = key();
    expect((await pay(99_000, k)).ok).toBe(false); // more than is owed: nothing saved
    expect(await pay(10_000, k)).toMatchObject(ok);
    expect(await pay(20_000, k)).toMatchObject({ ok: false, error: expect.stringContaining("sebelumnya sudah tersimpan") });
    expect((await pay(5_000, "bukan-kunci")).ok).toBe(false);
    expect((await receipt(owed.id)).payments).toMatchObject([{ amount: 10_000 }]);

    // The question about a twin saves nothing, so "yes" may use the same key.
    const twin = key();
    expect(await saveReceipt(nota({ customer: "Toko Kunci", requestKey: twin }))).toMatchObject({ ok: false, duplicate: true });
    expect(await saveReceipt(nota({ customer: "Toko Kunci", requestKey: twin, allowDuplicate: true }))).toMatchObject(ok);
  });

  it("never takes more than is owed from two phones at the same moment", async () => {
    await saveOpeningDebt({ year: 2026, customer: "Toko Saldo Awal", amount: 50_000 });
    const opening = await prisma.salesOpeningDebt.findFirstOrThrow({ orderBy: { id: "desc" } });
    for (let i = 0; i < 10; i++) {
      const owed = await saveReceipt(nota({ customer: `Toko Rebutan ${i}`, debt: 60_000 }));
      const both = await Promise.all([key(), key()].map((requestKey) => addPayment({ receiptId: owed.id, date: TODAY, amount: 60_000, method: "Tunai", requestKey })));
      expect(both.filter((r) => r.ok)).toHaveLength(1);
      // Nor may an edit lower the debt under a payment that comes in meanwhile.
      const edited = await saveReceipt(nota({ customer: `Toko Rebutan Ubah ${i}`, debt: 60_000 }));
      await Promise.all([
        addPayment({ receiptId: edited.id, date: TODAY, amount: 60_000, method: "Tunai" }),
        saveReceipt(nota({ id: edited.id, customer: `Toko Rebutan Ubah ${i}`, debt: 10_000 })),
      ]);
      const after = await receipt(edited.id);
      expect(after.payments.reduce((s, p) => s + p.amount, 0)).toBeLessThanOrEqual(after.debt);
    }
    const both = await Promise.all([1, 2].map(() => addPayment({ openingDebtId: opening.id, date: TODAY, amount: 50_000, method: "Tunai" })));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });
});

describe("receipts and piutang", () => {
  it("saves, edits, numbers, asks about a twin and deletes", async () => {
    const first = await saveReceipt(nota({ debt: 20_000, note: "tempo 😀 é" }));
    expect(first).toMatchObject(ok);
    const saved = await receipt(first.id);
    expect(saved).toMatchObject({ customer: "Toko Uji Coba", debt: 20_000, note: "tempo 😀 é" });
    expect(saved.date?.toISOString()).toBe("2026-11-18T00:00:00.000Z");
    expect(saved.code).toMatch(/^2026-11-\d{3}$/);

    // The same shop typed differently is the same shop, and this is a twin.
    expect(await saveReceipt(nota({ customer: "toko  uji COBA" }))).toMatchObject({ ok: false, duplicate: true });
    const second = await saveReceipt(nota({ customer: "toko  uji COBA", allowDuplicate: true }));
    expect((await receipt(second.id)).customerId).toBe(saved.customerId);

    expect(await addPayment({ receiptId: first.id, date: TODAY, amount: 12_500, method: "Tunai" })).toMatchObject(ok);
    expect((await addPayment({ receiptId: first.id, date: TODAY, amount: 12_500, method: "Tunai" })).ok).toBe(false); // more than is owed
    expect((await saveReceipt(nota({ id: first.id, debt: 1_000 }))).ok).toBe(false); // less than was paid
    expect(await saveReceipt(nota({ id: first.id, debt: 20_000, lines: [{ flavorId: "keju", sizeLabel: "500gr", qty: 2, unitPrice: 30_000 }] }))).toMatchObject(ok);
    expect(await receipt(first.id)).toMatchObject({ code: saved.code, records: [{ flavor: "Keju", size: "500gr", qty: 2, amount: 60_000 }], payments: [{ amount: 12_500 }] });

    expect(await deleteReceipt(second.id!)).toMatchObject(ok);
    expect(await prisma.salesRecord.count({ where: { receiptId: second.id } })).toBe(0);
  });

  it("gives receipts saved at the same moment different numbers, in a new month too", async () => {
    vi.setSystemTime(new Date("2026-12-02T05:00:00Z"));
    const at = { month: 12, date: "2026-12-01" };
    const all = await Promise.all(Array.from({ length: 5 }, (_, i) => saveReceipt(nota({ ...at, customer: `Toko Serentak ${i}` }))));
    expect(all.every((r) => r.ok)).toBe(true);
    const codes = (await prisma.salesReceipt.findMany({ where: { report: { periodYear: 2026, periodMonth: 12 } } })).map((r) => r.code);
    expect(new Set(codes).size).toBe(5);

    // Two phones, the same receipt: one is saved, the other one asks.
    const twins = await Promise.all([1, 2].map(() => saveReceipt(nota({ ...at, customer: "Toko Kembar Baru" }))));
    expect(twins.filter((r) => r.ok)).toHaveLength(1);
    expect(twins.filter((r) => r.duplicate)).toHaveLength(1);
    await prisma.salesReport.deleteMany({ where: { periodYear: 2026, periodMonth: 12 } });
    vi.setSystemTime(new Date("2026-11-18T05:00:00Z"));
  });

  it("replaces a month and keeps the payments of the same receipts", async () => {
    const line = { flavor: "Wijen", size: "250gr", qty: 2, unitPrice: 15_000, amount: 30_000 };
    const month = {
      filename: "uji.xlsx", skippedRowNums: [3, 8], aiSummary: "ringkas",
      receipts: [
        { date: "2025-01-04", customer: "Toko A", debt: 30_000, code: "2025-01-001" },
        { date: null, customer: "Toko B", debt: 0, code: "2025-01-002" },
      ],
      records: [{ ...line, receipt: 0 }, { ...line, receipt: 1 }, { ...line, receipt: 1, flavor: "Keju" }, line],
    };
    const ym = { year: 2025, month: 1 };
    await prisma.salesReport.deleteMany({ where: { periodYear: 2025, periodMonth: 1 } });
    await replaceMonth(ym, month);
    const owed = await prisma.salesReceipt.findFirstOrThrow({ where: { code: "2025-01-001" } });
    expect(await addPayment({ receiptId: owed.id, date: "2025-01-20", amount: 10_000, method: "Transfer" })).toMatchObject(ok);
    const again = await replaceMonth(ym, { ...month, receipts: [...month.receipts].reverse(), records: month.records.map((r) => ("receipt" in r ? { ...r, receipt: 1 - r.receipt! } : r)) });
    expect(again.droppedPayments).toBe(0);
    const stored = await prisma.salesReport.findUniqueOrThrow({
      where: { id: again.reportId },
      include: { records: { orderBy: { id: "asc" }, include: { receipt: true } }, receipts: { orderBy: { id: "asc" }, include: { payments: true } } },
    });
    expect(stored.skippedRowNums).toEqual([3, 8]);
    expect(stored.receipts.map((r) => [r.customer, r.payments.map((p) => p.amount)])).toEqual([["Toko B", []], ["Toko A", [10_000]]]);
    expect(stored.records.map((r) => r.receipt?.customer ?? null)).toEqual(["Toko A", "Toko B", "Toko B", null]);
  });

  it("keeps shops, their prices and opening balances, also when two are merged", async () => {
    expect(await saveCustomer({ name: "Toko Lama", contact: "0800" })).toMatchObject(ok);
    expect(await saveCustomer({ name: "Toko Baru" })).toMatchObject(ok);
    expect((await saveCustomer({ name: "TOKO  lama" })).ok).toBe(false);
    const id = async (key: string) => (await prisma.salesCustomer.findUniqueOrThrow({ where: { key } })).id;
    const [old, now] = [await id("toko lama"), await id("toko baru")];
    expect(await saveCustomerPrices(old, [{ flavorId: "wijen", sizeId: size["250gr"], price: 14_000 }, { flavorId: "keju", sizeId: size["250gr"], price: 14_500 }])).toMatchObject(ok);
    expect(await saveCustomerPrices(now, [{ flavorId: "wijen", sizeId: size["250gr"], price: 13_000 }])).toMatchObject(ok);
    // Two admins at once: each changes one price, both stay.
    const both = await Promise.all([
      saveCustomerPrices(old, [{ flavorId: "pisang", sizeId: size["250gr"], price: 12_000 }]),
      saveCustomerPrices(old, [{ flavorId: "mocha", sizeId: size["250gr"], price: 12_500 }]),
    ]);
    expect(both).toMatchObject([ok, ok]);
    expect(await prisma.customerPrice.count({ where: { customerId: old } })).toBe(4);
    expect(await saveCustomerPrices(old, [{ flavorId: "pisang", sizeId: size["250gr"], price: null }, { flavorId: "mocha", sizeId: size["250gr"], price: null }])).toMatchObject(ok);
    expect(await prisma.priceLog.count({ where: { kind: "TOKO", listName: "Toko Lama", newPrice: null } })).toBe(2);
    expect(await saveOpeningDebt({ year: 2026, customer: "Toko Lama", date: "2025-12-20", amount: 75_000, note: "" })).toMatchObject(ok);
    expect((await deleteCustomer(old)).ok).toBe(false); // it has a balance
    expect(await mergeCustomer(old, now)).toMatchObject(ok);
    const prices = await prisma.customerPrice.findMany({ where: { customerId: now }, orderBy: { flavorId: "asc" } });
    expect(prices.map((p) => [p.flavorId, p.price])).toEqual([["keju", 14_500], ["wijen", 13_000]]);
    expect(await prisma.salesOpeningDebt.count({ where: { customerId: now } })).toBe(1);
  });
});

describe("stock and production", () => {
  const buy = { type: "BELI" as const, brand: "", supplier: "", note: "" };

  it("never lets a typed usage take the stock below zero, also with two phones at once", async () => {
    expect(await addMaterial({ name: "Tepung Uji", category: "BAHAN", unit: "kg", minStock: 1.5 }, null)).toMatchObject(ok);
    expect((await addMaterial({ name: "tepung UJI", category: "BAHAN", unit: "kg", minStock: 0 }, null)).ok).toBe(false);
    const { id } = await prisma.material.findUniqueOrThrow({ where: { name: "Tepung Uji" } });
    expect(await addMovement(id, { ...buy, date: "2026-11-01", qty: 10.125, totalPrice: 101_250 })).toMatchObject(ok);
    const use = { ...buy, type: "PAKAI" as const, date: "2026-11-02", qty: 6.05, totalPrice: null };
    const both = await Promise.all([addMovement(id, use), addMovement(id, use)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const rows = await prisma.materialMovement.findMany({ where: { materialId: id }, orderBy: { id: "asc" } });
    expect(rows.map((r) => r.qty.toString())).toEqual(["10.125", "6.05"]);
    expect((await deleteMaterial(id)).ok).toBe(false); // it has a history
  });

  it("records a production without enough ingredients, and the purchase after it", async () => {
    expect(await addMaterial({ name: "Gula Uji", category: "BAHAN", unit: "kg", minStock: 0 }, null)).toMatchObject(ok);
    const { id } = await prisma.material.findUniqueOrThrow({ where: { name: "Gula Uji" } });
    const stock = async () => replayMovements((await prisma.materialMovement.findMany({ where: { materialId: id } })).map(toMovement)).stock;
    expect(await saveRecipe("keju", { yieldKg: 1, otherCost: 0, items: [{ materialId: id, qty: 2, unit: "kg" }] })).toMatchObject(ok);
    const run = { date: TODAY, flavorId: "keju", batches: 3, packed: [], leftoverKg: 0.5, leftoverUsedKg: 0, outputKg: null };
    expect(await saveProduction(run)).toMatchObject(ok); // never bought
    expect(await stock()).toBe(-6);
    const made = await prisma.production.findFirstOrThrow({ orderBy: { id: "desc" } });
    expect(made).toMatchObject({ materialCost: 0, costComplete: false });
    // Less than what is short: the purchase is saved all the same.
    expect(await addMovement(id, { ...buy, date: TODAY, qty: 4, totalPrice: 40_000 })).toMatchObject(ok);
    expect(await stock()).toBe(-2);
    // Saving the run again takes the price that is known now.
    expect(await saveProduction({ ...run, id: made.id, batches: 4 })).toMatchObject(ok);
    expect(await stock()).toBe(-4);
    expect(await prisma.production.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ materialCost: 80_000, costComplete: true });
    expect(await deleteProduction(made.id)).toMatchObject(ok);
    expect(await stock()).toBe(4);
  });

  it("records a production, a repack and a weighing, and undoes them", async () => {
    const material = await prisma.material.findUniqueOrThrow({ where: { name: "Tepung Uji" } });
    const item = (qty: number) => [{ materialId: material.id, qty, unit: "gram" }];
    expect(await saveRecipe("wijen", { yieldKg: 1.4, otherCost: 5_000, items: item(1_000) })).toMatchObject(ok);
    expect(await savePackaging(size["250gr"], item(10))).toMatchObject(ok);
    const before = (await leftoverNow()).get("wijen") ?? 0;
    const run = { date: TODAY, flavorId: "wijen", batches: 2, packed: [{ sizeId: size["250gr"], qty: 10 }], leftoverKg: 0.35, leftoverUsedKg: 0, outputKg: null };
    expect(await saveProduction(run)).toMatchObject(ok);
    const made = await prisma.production.findFirstOrThrow({ orderBy: { id: "desc" }, include: { movements: true, packed: true, leftovers: true } });
    expect(made).toMatchObject({ materialCost: 20_000, otherCost: Math.round((5_000 + sharedPerBatch(await loadSharedCosts())) * 2), costComplete: true, packed: [{ qty: 10 }] });
    expect(made.movements.map((m) => Number(m.qty)).sort()).toEqual([0.1, 2]);
    expect((await leftoverNow()).get("wijen")).toBeCloseTo(before + 0.35, 3);
    expect(await saveProduction({ ...run, id: made.id, batches: 1 })).toMatchObject(ok);

    expect(await saveRepack({ date: TODAY, flavorId: "wijen", from: [{ sizeId: size["500gr"], qty: 2 }], to: [{ sizeId: size["250gr"], qty: 3 }], leftoverUsedKg: 0, leftoverKg: 0.2, note: "uji" })).toMatchObject(ok);
    const repack = await prisma.repack.findFirstOrThrow({ orderBy: { id: "desc" }, include: { packed: true, materials: true } });
    expect(repack.materials.map((m) => Number(m.qty))).toEqual([0.03]);
    expect(await deleteRepack(repack.id)).toMatchObject(ok);
    expect(await prisma.productMovement.count({ where: { repackId: repack.id } })).toBe(0);
    expect(await deleteProduction(made.id)).toMatchObject(ok);
    expect(await prisma.materialMovement.count({ where: { productionId: made.id } })).toBe(0);
    expect(await adjustLeftover("wijen", 1.25)).toMatchObject(ok);
    expect((await leftoverNow()).get("wijen")).toBeCloseTo(1.25, 3);
    // Counting twice on a day keeps the last count.
    for (const qty of [40, 42]) {
      expect(await saveStockEntry({ date: TODAY, type: "OPNAME", note: "", items: [{ flavorId: "keju", sizeId: size["250gr"], qty }] })).toMatchObject(ok);
    }
    expect((await prisma.productMovement.findMany({ where: { type: "OPNAME", date: new Date(TODAY), flavorId: "keju" } })).map((m) => m.qty)).toEqual([42]);
  });
});

describe("prices, cash and people", () => {
  it("changes prices and keeps their history", async () => {
    const price = await prisma.flavorPrice.findFirstOrThrow({ where: { flavorId: "wijen", sizeId: size["250gr"] } });
    const form = new FormData();
    form.set(`price_wijen_${size["250gr"]}`, String(price.price + 500));
    expect(await updateFlavorPrices({ ok: true } as never, form)).toMatchObject(ok);
    expect(await prisma.priceLog.findFirst({ orderBy: { id: "desc" } })).toMatchObject({ kind: "UMUM", flavorId: "wijen", oldPrice: price.price, newPrice: price.price + 500 });
    expect((await createPriceTier("KULAKAN")).ok).toBe(false); // there is a "Kulakan"
    const tier = await createPriceTier("Agen Uji");
    expect(tier).toMatchObject(ok);
    expect(await saveTierPrices(tier.id!, [{ flavorId: "keju", sizeId: size["500gr"], price: 25_000 }])).toMatchObject(ok);
    expect((await saveTierPrices(tier.id!, [{ flavorId: "tidak-ada", sizeId: size["500gr"], price: 25_000 }])).ok).toBe(false);
    expect(await prisma.tierPrice.count({ where: { tierId: tier.id } })).toBe(1); // the refused save changed nothing
    expect(await deletePriceTier(tier.id!)).toMatchObject(ok);
  });

  it("saves a pasted price list, and nothing of one with a mistake", async () => {
    const list = `Harga Eceran\nRasa | 500 gr | Stoples Uji\nKeju, Kopi | 31.000 | 12.000\n\nHarga Grosir Uji\nRasa | 500gr\nKeju | 29.000`;
    const flavors = await prisma.flavor.count();
    const other = await prisma.flavorPrice.findFirstOrThrow({ where: { flavorId: "keju", sizeId: size["250gr"] } });
    expect((await savePricePaste(`${list}\nVanila | 9.000`)).ok).toBe(false);
    expect(await prisma.size.count({ where: { label: "Stoples Uji" } })).toBe(0);

    expect(await savePricePaste(list)).toMatchObject(ok);
    const added = await prisma.size.findUniqueOrThrow({ where: { label: "Stoples Uji" }, include: { prices: true } });
    expect(added.price).toBe(12_000);
    expect(added.prices.length).toBe(flavors); // every flavor can be priced on the page
    expect(added.prices.filter((p) => p.price === 12_000).map((p) => p.flavorId).sort()).toEqual(["keju", "kopi"]);
    expect((await prisma.flavorPrice.findFirstOrThrow({ where: { flavorId: "keju", sizeId: size["500gr"] } })).price).toBe(31_000);
    expect((await prisma.flavorPrice.findFirstOrThrow({ where: { flavorId: "keju", sizeId: size["250gr"] } })).price).toBe(other.price);

    // Again, in other capitals: the same size and group, a new price only.
    expect(await savePricePaste("Harga GROSIR uji\nRasa | stoples uji\nKeju | 11.000")).toMatchObject(ok);
    const tier = await prisma.priceTier.findFirstOrThrow({ where: { name: "Grosir Uji" }, include: { prices: { orderBy: { price: "asc" } } } });
    expect(tier.prices.map((p) => p.price)).toEqual([11_000, 29_000]);
    expect(await prisma.priceLog.count({ where: { listName: "Grosir Uji" } })).toBe(2);

    expect(await deletePriceTier(tier.id)).toMatchObject(ok);
    await prisma.size.delete({ where: { id: added.id } });
  });

  it("writes the cash book and the kas", async () => {
    expect(await saveCategory({ name: "Sewa Uji", group: "USAHA", hint: "" })).toMatchObject(ok);
    expect((await saveCategory({ name: "sewa uji", group: "RUMAH", hint: "" })).ok).toBe(false);
    const category = await prisma.expenseCategory.findFirstOrThrow({ where: { name: "Sewa Uji" } });
    await moveCategory(category.id, -1);
    expect(await saveExpense({ date: TODAY, categoryId: category.id, name: "Sewa", qty: 1.5, unitPrice: 100_000, amount: 150_000, note: "" })).toMatchObject(ok);
    const wages = await prisma.expenseCategory.findUniqueOrThrow({ where: { key: "UPAH" } });
    const wage = { date: TODAY, categoryId: wages.id, name: "Upah", qty: null, unitPrice: null, amount: 50_000, note: "" };
    expect((await saveExpense(wage)).ok).toBe(false); // only from Absensi
    const rent = await prisma.expense.findFirstOrThrow({ where: { categoryId: category.id } });
    expect((await saveExpense({ ...wage, id: rent.id })).ok).toBe(false);
    const old = await prisma.expense.create({ data: { date: new Date(TODAY), categoryId: wages.id, name: "Upah", amount: 40_000 } });
    expect(await saveExpense({ ...wage, id: old.id })).toMatchObject(ok); // one typed before can still be corrected
    await prisma.expense.delete({ where: { id: old.id } });
    expect(await saveOpening(900_000_000, "2026-01-01")).toMatchObject(ok);
    expect(await saveTransaction({ date: TODAY, type: "MASUK", amount: 50_000, label: "Pemasukan lain", note: "" })).toMatchObject(ok);
    expect(await adjustKas(TODAY, 1_234_567)).toMatchObject(ok);
  });

  it("pays each day's wage once, into the cash book", async () => {
    for (const name of ["Uji Satu", "Uji Dua"]) {
      expect(await saveEmployee({ name, openingDays: 0, openingDate: null, wage: { amount: 50_000, from: "2026-11-01" } })).toMatchObject(ok);
    }
    const people = await prisma.employee.findMany({ where: { name: { startsWith: "Uji " } }, orderBy: { id: "asc" } });
    const [one, two] = people.map((p) => p.id);
    expect(await saveEmployee({ id: one, name: "Uji Satu", openingDays: 0, openingDate: null, wage: { amount: 60_000, from: "2026-11-03" } })).toMatchObject(ok);
    for (const day of ["2026-11-02", "2026-11-03"]) expect(await setAttendance(one, day, "MASUK")).toMatchObject(ok);
    expect(await setAttendance(two, "2026-11-03", "MASUK")).toMatchObject(ok);

    const pay = { from: "2026-11-01", to: "2026-11-03", employeeIds: [one, two], date: "2026-11-03", expected: 160_000 };
    expect((await payWages({ ...pay, expected: 150_000, requestKey: crypto.randomUUID() })).ok).toBe(false); // the screen showed something else
    const twice = await Promise.all([payWages({ ...pay, requestKey: crypto.randomUUID() }), payWages({ ...pay, requestKey: crypto.randomUUID() })]);
    expect(twice.filter((r) => r.ok)).toHaveLength(1);
    const paid = await prisma.expense.findMany({ where: { wages: { some: { employeeId: one } } }, include: { category: true, wages: { orderBy: { id: "asc" } } } });
    expect(paid.map((e) => [e.category.key, e.amount, e.wages.map((w) => w.wagePaid)])).toEqual([["UPAH", 160_000, [50_000, 60_000, 50_000]]]);

    expect((await setAttendance(one, "2026-11-02", null)).ok).toBe(false); // paid
    expect(await cancelWages(paid[0].id)).toMatchObject(ok);
    expect((await cancelWages(paid[0].id)).ok).toBe(false);
    expect(await prisma.expense.count({ where: { id: paid[0].id } })).toBe(0);
    expect(await setAttendance(one, "2026-11-02", null)).toMatchObject(ok);
  });

  it("refuses to save over a receipt that another admin changed meanwhile", async () => {
    const base = { year: 2026, month: 11, date: "2026-11-05", customer: "Toko Bersama", lines: [{ flavorId: "wijen", sizeLabel: "250gr", qty: 2, unitPrice: 15_000 }] };
    const { id } = await saveReceipt({ ...base, requestKey: crypto.randomUUID() });
    const r = await prisma.salesReceipt.findUniqueOrThrow({ where: { id }, include: { records: { orderBy: { id: "asc" } } } });
    const seen = receiptStamp({ ...r, date: base.date, lines: r.records });
    expect(await saveReceipt({ ...base, id, seen, note: "admin satu" })).toMatchObject(ok);
    expect((await saveReceipt({ ...base, id, seen, note: "admin dua" })).ok).toBe(false);
    expect((await prisma.salesReceipt.findUniqueOrThrow({ where: { id } })).note).toBe("admin satu");
  });

  it("counts a coconut by the piece and by its weight, and adds electricity to a batch", async () => {
    expect(await addMaterial({ name: "Kelapa Uji", category: "BAHAN", unit: "pcs", minStock: 0 }, { qty: 20, totalPrice: 160_000 })).toMatchObject(ok);
    const { id } = await prisma.material.findUniqueOrThrow({ where: { name: "Kelapa Uji" } });
    const recipe = { yieldKg: 10, otherCost: 0, items: [{ materialId: id, qty: 2, unit: "kg" }] };
    expect((await saveRecipe("cocopandan", recipe)).ok).toBe(false); // how heavy is one?
    expect(await saveRecipe("cocopandan", { ...recipe, items: [{ ...recipe.items[0], pieceGrams: 400 }] })).toMatchObject(ok);
    expect((await updateMaterial(id, { name: "Kelapa Uji", category: "BAHAN", unit: "pcs", minStock: 0, pieceGrams: null })).ok).toBe(false);
    expect(await saveSharedCost({ name: "Listrik Uji", amount: 20_000, batches: 4 })).toMatchObject(ok);
    expect((await saveSharedCost({ name: "listrik uji", amount: 1_000, batches: 1 })).ok).toBe(false);
    expect((await saveSharedCost({ name: "Upah karyawan", amount: 300_000, batches: 6 })).ok).toBe(false); // from Absensi
    const wages = (await loadSharedCosts()).find((c) => c.wages);
    expect(wages?.amount).toBeGreaterThan(0);
    expect(await saveProduction({ date: TODAY, flavorId: "cocopandan", batches: 2, outputKg: 20, leftoverKg: 20, leftoverUsedKg: 0, packed: [], requestKey: crypto.randomUUID() })).toMatchObject(ok);
    const run = await prisma.production.findFirstOrThrow({ where: { flavorId: "cocopandan" }, orderBy: { id: "desc" }, include: { movements: true } });
    expect([run.materialCost, run.otherCost, run.movements.map((m) => Number(m.qty))]).toEqual([80_000, Math.round((5_000 + perBatch(wages!)) * 2), [10]]); // 4 kg = 10 coconuts
  });

  it("takes the latest price of a bottle of gas into the HPP", async () => {
    const category = await prisma.expenseCategory.findUniqueOrThrow({ where: { key: "BAHAN" } });
    const gas = async () => (await loadSharedCosts()).filter((c) => /gas/i.test(c.name)).map((c) => [c.amount, c.batches]);
    await prisma.sharedCost.create({ data: { name: "Gas", amount: 600_000, batches: 60 } }); // typed in an older version
    expect(await gas()).toEqual([[600_000, 60]]);
    expect((await saveGasBatches(0)).ok).toBe(false);
    expect(await saveGasBatches(5)).toMatchObject(ok);
    expect(await saveGasBatches(4)).toMatchObject(ok);
    const buy = { date: TODAY, categoryId: category.id, name: " gas ", qty: 6, unitPrice: null, amount: 132_000, note: "" };
    expect((await saveExpense({ ...buy, qty: null })).ok).toBe(false); // how many bottles?
    expect(await saveExpense(buy)).toMatchObject(ok);
    expect(await gas()).toEqual([[22_000, 4]]); // and not the typed one as well
    const bought = await prisma.expense.findFirstOrThrow({ where: { name: "Gas" }, orderBy: { id: "desc" } });
    expect(await saveExpense({ ...buy, id: bought.id, amount: 150_000 })).toMatchObject(ok); // corrected
    expect(await saveExpense({ ...buy, date: "2026-11-01", amount: 60_000 })).toMatchObject(ok); // an older one, entered later
    const other = await prisma.expenseCategory.findFirstOrThrow({ where: { group: "RUMAH" } });
    expect(await saveExpense({ ...buy, categoryId: other.id, qty: null, amount: 9_000 })).toMatchObject(ok); // for the kitchen at home
    expect(await loadGasPrice()).toEqual({ price: 25_000, date: TODAY });
    expect((await saveSharedCost({ name: "Gas elpiji", amount: 20_000, batches: 2 })).ok).toBe(false);
    expect(await deleteExpense(bought.id)).toMatchObject(ok);
    expect((await loadGasPrice())?.price).not.toBe(25_000);
    await prisma.sharedCost.deleteMany({ where: { name: "Gas" } });
  });

  it("keeps attendance, accounts and the season plan", async () => {
    expect(await saveEmployee({ name: "Karyawan Uji", openingDays: 3, openingDate: "2026-11-16" })).toMatchObject(ok);
    expect((await saveEmployee({ name: "KARYAWAN uji", openingDays: 0, openingDate: null })).ok).toBe(false);
    const { id } = await prisma.employee.findFirstOrThrow({ where: { name: "Karyawan Uji" } });
    expect(await setAttendance(id, TODAY, "IJIN", "sakit")).toMatchObject(ok);
    expect(await markAllPresent(TODAY)).toMatchObject(ok);
    expect(await markAllPresent(TODAY)).toMatchObject(ok);
    expect(await prisma.attendance.findMany({ where: { employeeId: id } })).toMatchObject([{ status: "IJIN", note: "sakit" }]);

    await prisma.userProfile.create({ data: { userId: "uji", email: "Uji@Example.com", nickname: "Uji", phone: "", role: "ADMIN" } });
    expect(await stillAdmin("uji@example.com")).toBe(true);
    expect(await stillAdmin("lain@example.com")).toBe(false);
    expect((await inviteUser("UJI@example.com", "ADMIN")).ok).toBe(false);

    const plan = { year: 2027, lebaran: "2027-03-10", start: "2026-11-01", targets: [{ flavorId: "wijen", target: 120, before: 4 }] };
    for (const p of [plan, { ...plan, targets: [{ flavorId: "keju", target: 90, before: 0 }] }]) expect(await saveSeasonPlan(p)).toMatchObject(ok);
    expect((await prisma.seasonPlan.findUniqueOrThrow({ where: { year: 2027 } })).targets).toEqual([{ flavorId: "keju", target: 90, before: 0 }]);
  });

  it("lets admins, invited admins and the first admin in with Google, nobody else", async () => {
    const google = (id: string, email: string, name = "Budi 2") => ({ id, email, name });
    expect(await adminEmail(google("1", "uji@example.com"))).toBe("Uji@Example.com");
    expect(await adminEmail(google("2", "asing@example.com"), "")).toBeNull();
    // There is an admin already, so the setting no longer opens the door.
    expect(await adminEmail(google("2", "asing@example.com"), "asing@example.com")).toBeNull();

    await prisma.userInvite.create({ data: { email: "pelanggan@example.com", role: "USER" } });
    expect(await adminEmail(google("3", "pelanggan@example.com"))).toBeNull();
    expect(await inviteUser("Baru@example.com", "ADMIN")).toMatchObject(ok);
    expect(await adminEmail(google("4", "baru@example.com"))).toBe("baru@example.com");
    expect(await prisma.userProfile.findUnique({ where: { userId: "google:4" } })).toMatchObject({ email: "baru@example.com", nickname: "Budi", phone: "", role: "ADMIN" });
    expect(await prisma.userInvite.count({ where: { email: "baru@example.com" } })).toBe(0);
    expect(await adminEmail(google("4", "baru@example.com"))).toBe("baru@example.com");

    // An empty production database: only the address in the setting gets in.
    const admins = await prisma.userProfile.findMany({ where: { role: "ADMIN" }, select: { id: true } });
    await prisma.userProfile.updateMany({ data: { role: "USER" } });
    expect(await adminEmail(google("4", "baru@example.com"), "")).toBeNull();
    expect(await adminEmail(google("5", "asing@example.com"), "pemilik@example.com")).toBeNull();
    expect(await adminEmail(google("6", "pemilik@example.com", ""), " Pemilik@Example.com ")).toBe("pemilik@example.com");
    expect(await prisma.userProfile.count({ where: { role: "ADMIN" } })).toBe(1);
    await prisma.userProfile.updateMany({ where: { id: { in: admins.map((a) => a.id) } }, data: { role: "ADMIN" } });
  });

  it("keeps photos byte for byte and in the chosen order", async () => {
    const bytes = new Uint8Array(200_000).map((_, i) => (i * 7) % 256);
    for (const sortOrder of [0, 1, 2]) await prisma.galleryImage.create({ data: { data: bytes, mimeType: "image/webp", alt: `foto ${sortOrder}`, sortOrder } });
    const images = await prisma.galleryImage.findMany({ orderBy: { id: "asc" } });
    expect(Buffer.from(images[0].data).equals(Buffer.from(bytes))).toBe(true);
    const order = [images[2].id, images[0].id, images[1].id];
    expect(await reorderGalleryImages(order)).toMatchObject(ok);
    const sorted = await prisma.galleryImage.findMany({ orderBy: { sortOrder: "asc" } });
    expect(sorted.map((i) => i.id)).toEqual(order);
    expect(sorted.every((i) => i.updatedAt.getTime() === images.find((x) => x.id === i.id)!.updatedAt.getTime())).toBe(true);
  });

  it("adds what people thought of an AI answer", async () => {
    const calls = await prisma.aiCall.findMany({ where: { feature: "assistant" }, take: 1 });
    expect(await saveRating(calls[0].id, -1)).toBe(true);
    const photo = await prisma.aiCall.findFirstOrThrow({ where: { feature: "nota-photo" } });
    expect(await savePhotoOutcome(photo.id, { lines: 2 } as never)).toBe(true);
    expect((await prisma.aiCall.findUniqueOrThrow({ where: { id: photo.id } })).outcome).toEqual({ lines: 2 });
  });
});

describe("the whole book", () => {
  it("imports opening data, and changes nothing the second time", async () => {
    const parsed = parseOpening(JSON.parse(readFileSync("docs/examples/opening.json", "utf8")));
    if (!parsed.ok) throw new Error(parsed.problems.join());
    const run = () => prisma.$transaction((tx) => applyOpening(tx, parsed.data, { overwrite: true }), { timeout: 60_000 });
    const first = await run();
    expect(first.lines.some((l) => l.action === "new")).toBe(true);
    record("save-opening-import", first);
    expect((await run()).lines.filter((l) => l.action !== "same")).toEqual([]);
  });

  it("adds up the same after all these changes", async () => {
    record("save-kas-flows", await loadFlows("2025-01-01"));
    for (const year of [2025, 2026, 2027]) record(`save-profit-${year}`, await loadProfitYear(year));
    const { moves, sales } = await loadStockLedger("2027-01-01");
    const sum = (rows: { key: string; qty: number }[]) => Object.fromEntries([...Map.groupBy(rows, (r) => r.key)].map(([k, v]) => [k, v.reduce((t, r) => t + r.qty, 0)]));
    record("save-stock", { moves: sum(moves), sales: sum(sales) });
  });

  it("makes a backup that puts everything back exactly", async () => {
    const make = async () => {
      let text = "";
      await prisma.$transaction(async (tx) => { for await (const part of dump(tx)) text += part; }, { isolationLevel: "RepeatableRead", timeout: 60_000 });
      return text;
    };
    const rowsOf = (text: string) => text.split("\n").slice(1).sort();
    const text = await make();
    const backup = parseBackup(gunzipSync(gzipSync(text)).toString("utf8"));
    expect(backup.total).toBeGreaterThan(3_000);
    // One row of every kind of column, as it stands in the file.
    const row = (table: string) => JSON.parse(backup.rows.get(table)!.at(-1)!) as Record<string, unknown>;
    expect(row("GalleryImage").data).toMatch(/^\\x00070e15/);
    expect(row("Employee")).toMatchObject({ active: true });
    expect(row("Production").date).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(row("SeasonPlan").targets).toBeInstanceOf(Array);
    expect(row("SalesReport").uploadedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?$/);
    expect(typeof row("Expense").amount).toBe("number");

    await prisma.salesReport.deleteMany();
    await prisma.faq.create({ data: { question: "sesudah cadangan", answer: "-" } });
    await prisma.$transaction(async (tx) => { await restore(tx, backup); await resetSequences(tx); }, { timeout: 60_000 });
    expect(rowsOf(await make())).toEqual(rowsOf(text));
    expect(backup.header.tables).toHaveLength(Object.keys(Prisma.ModelName).length);
    // New rows continue after the restored ones.
    expect(await saveReceipt(nota({ customer: "Toko Sesudah Cadangan" }))).toMatchObject(ok);
    expect(await prisma.$transaction((tx) => backupTables(tx))).toEqual(backup.header.tables);
  });
});
