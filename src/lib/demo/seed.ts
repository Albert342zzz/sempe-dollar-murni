// Wipes the demo database and fills it with the fake data from ./data.
// DESTRUCTIVE: only call after the guards in ./guard have passed
// (the CLI in prisma/seed-demo.ts and the /api/demo/reset route do this).
// Gallery images are left alone: they come from /public and nobody can edit
// them in demo mode.

import type { PrismaClient } from "@/generated/prisma/client";
import { flavors, sizes, priceBySize } from "@/lib/flavors";
import { WAGE_KEY } from "@/lib/cashbook";
import { GAS_KEY, GAS_NAME } from "@/lib/gas-cost";
import { inStockUnit } from "@/lib/hpp";
import { GENERAL_TIER_LABEL } from "@/lib/price-tiers";
import { LEBARAN, defaultStart, seasonYear } from "@/lib/season";
import { demoAiCalls } from "./ai-calls";
import { buildDemoData } from "./data";

// What a batch costs besides its ingredients; the wages come from Absensi.
// Gas: the price of a bottle comes from its purchases in the cash book.
const GAS_PRICE = 20_000;
const GAS_BATCHES = 2;
const WAGE = 60_000;
const WAGE_PER_BATCH = 140_000; // 5 people a day, about 2 batches
const SHARED_PER_BATCH = GAS_PRICE / GAS_BATCHES + WAGE_PER_BATCH;

const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function wipeDemo(db: PrismaClient) {
  // Children before parents (several relations are onDelete: Restrict).
  await db.archiveMonth.deleteMany(); // made-up archive only (see seedArchive)
  await db.archiveCost.deleteMany(); // the same, see seedCosts
  await db.reminderSkip.deleteMany();
  await db.savedRequest.deleteMany();
  await db.expense.deleteMany(); // categories stay: they come with the migration
  await db.attendance.deleteMany();
  await db.employee.deleteMany();
  await db.cashTransaction.deleteMany();
  await db.productMovement.deleteMany();
  await db.leftoverMovement.deleteMany();
  await db.repack.deleteMany();
  await db.customerPrice.deleteMany();
  await db.recipeItem.deleteMany();
  await db.recipe.deleteMany();
  await db.sharedCost.deleteMany();
  await db.packagingItem.deleteMany();
  await db.materialMovement.deleteMany();
  await db.production.deleteMany();
  await db.seasonPlan.deleteMany();
  await db.material.deleteMany();
  await db.orderItem.deleteMany();
  await db.order.deleteMany();
  await db.salesPayment.deleteMany();
  await db.salesOpeningDebt.deleteMany();
  await db.salesRecord.deleteMany();
  await db.salesReceipt.deleteMany();
  await db.salesReport.deleteMany();
  await db.salesCustomer.deleteMany();
  await db.siteEvent.deleteMany();
  await db.aiCall.deleteMany();
  await db.userInvite.deleteMany();
  await db.userProfile.deleteMany();
  await db.faq.deleteMany();
  await db.outlet.deleteMany();
  await db.priceLog.deleteMany();
  await db.flavorPrice.deleteMany();
  await db.flavor.deleteMany();
  await db.size.deleteMany();
  await db.cashAccount.deleteMany(); // after everything that points at an account
}

export async function seedDemo(db: PrismaClient, now = new Date()) {
  const data = buildDemoData(now);
  await wipeDemo(db);

  // Catalog: the real flavor list and default prices (public info anyway).
  await db.flavor.createMany({
    // The lists show flavors in the order they were made: a millisecond apart.
    data: flavors.map((f, i) => ({ id: f.id, name: f.name, description: f.description, accent: f.accent, image: f.image, createdAt: new Date(now.getTime() + i) })),
  });
  await db.size.createMany({ data: sizes.map((label) => ({ label, price: priceBySize[label] ?? 0 })) });
  const sizeRows = await db.size.findMany();
  const sizeId = new Map(sizeRows.map((s) => [s.label, s.id]));
  await db.flavorPrice.createMany({
    data: flavors.flatMap((f) => sizeRows.map((s) => ({ flavorId: f.id, sizeId: s.id, price: s.price }))),
  });

  // Shop list from the names on the demo receipts.
  const shopNames = [...new Set(data.salesReports.flatMap((r) => r.receipts.map((rc) => rc.customer)).filter(Boolean))];
  await db.salesCustomer.createMany({ data: shopNames.map((name) => ({ name, key: name.toLowerCase() })) });
  const shops = await db.salesCustomer.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } });
  const shopId = new Map(shops.map((s) => [s.name, s.id]));
  const today = now.toISOString().slice(0, 10);
  let receiptNo = 0;

  for (const r of data.salesReports) {
    const report = await db.salesReport.create({
      data: {
        filename: r.filename,
        uploadedAt: r.uploadedAt,
        periodMonth: r.periodMonth,
        periodYear: r.periodYear,
        totalAmount: r.totalAmount,
        totalQty: r.totalQty,
        validRows: r.validRows,
        skippedRows: 0,
        skippedRowNums: [],
        aiSummary: r.aiSummary,
      },
    });
    // Every 6th receipt of this month is left unpaid (fully or 60%), like shops that pay later.
    const current = r === data.salesReports.at(-1);
    const totals = r.receipts.map((_, i) => r.records.filter((x) => x.receipt === i).reduce((s, x) => s + x.amount, 0));
    const debts = r.receipts.map((_, i) => (current && ++receiptNo % 6 === 0 ? (receiptNo % 12 === 0 ? totals[i] : Math.round(totals[i] * 0.6)) : 0));
    const prefix = `${r.periodYear}-${String(r.periodMonth).padStart(2, "0")}-`;
    await db.salesReceipt.createMany({
      data: r.receipts.map((rc, i) => ({
        reportId: report.id,
        code: prefix + String(i + 1).padStart(3, "0"),
        date: rc.date ? asDate(rc.date) : null,
        customer: rc.customer,
        customerId: shopId.get(rc.customer) ?? null,
        debt: debts[i],
        note: debts[i] ? "Bayar tempo" : "",
      })),
    });
    const receipts = await db.salesReceipt.findMany({
      where: { reportId: report.id },
      select: { id: true, date: true, debt: true },
      orderBy: { id: "asc" },
    });
    // Older unpaid receipts got paid since: in full, or half as an installment.
    const payments = receipts
      .filter((rc) => rc.debt > 0 && rc.date && rc.date.getTime() < now.getTime() - 14 * 86_400_000)
      .map((rc, i) => {
        const date = new Date(Math.min(rc.date!.getTime() + 10 * 86_400_000, asDate(today).getTime()));
        return { receiptId: rc.id, date, amount: i % 2 === 0 ? rc.debt : Math.round(rc.debt / 2), method: i % 3 === 0 ? "Transfer" : "Tunai" };
      });
    if (payments.length) await db.salesPayment.createMany({ data: payments });
    await db.salesRecord.createMany({
      data: r.records.map(({ receipt, ...rec }) => ({
        ...rec,
        reportId: report.id,
        receiptId: receipt !== undefined ? receipts[receipt]?.id ?? null : null,
      })),
    });
  }

  // One shop still owed money from before the year started.
  const firstShop = shops[0];
  if (firstShop) {
    const year = now.getUTCFullYear();
    const opening = await db.salesOpeningDebt.create({
      data: { year, customerId: firstShop.id, date: asDate(`${year - 1}-12-15`), amount: 750_000, note: "Nota lama dari buku tahun lalu" },
    });
    await db.salesPayment.create({
      data: { openingDebtId: opening.id, date: asDate(`${year}-01-01` > today ? today : `${year}-01-01`), amount: 250_000, method: "Tunai" },
    });
  }

  await db.aiCall.createMany({ data: demoAiCalls(now) });
  await db.userProfile.createMany({ data: data.users });
  await db.userInvite.createMany({ data: data.invites });

  for (const o of data.orders) {
    await db.order.create({
      data: {
        customerName: o.customerName,
        phone: o.phone,
        userId: o.userId,
        status: o.status,
        total: o.total,
        createdAt: o.createdAt,
        items: { create: o.items },
      },
    });
  }

  const materialId = new Map<string, number>();
  // How some materials are bought, so stock also shows in packs.
  const packs: Record<string, [string, number]> = {
    "Tepung Tapioka": ["karung", 25],
    "Tepung Terigu": ["karung", 25],
    "Gula Pasir": ["karung", 50],
    "Minyak Goreng": ["jerigen", 18],
    "Mentega": ["dus", 15],
    "Pouch Kecil": ["pak", 100],
    "Label Stiker": ["rol", 500],
  };
  for (const m of data.materials) {
    const [packName, packSize] = packs[m.name] ?? ["", null];
    const row = await db.material.create({
      data: { name: m.name, category: m.category, unit: m.unit, minStock: m.minStock, packName, packSize, pieceGrams: m.pieceGrams },
    });
    materialId.set(m.name, row.id);
    await db.materialMovement.createMany({
      data: m.movements.map((mv) => ({ ...mv, materialId: row.id, date: asDate(mv.date) })),
    });
  }

  const idOf = (name: string) => {
    const id = materialId.get(name);
    if (id === undefined) throw new Error(`Demo seed: unknown material "${name}"`);
    return id;
  };

  for (const r of data.recipes) {
    await db.recipe.create({
      data: {
        flavorId: r.flavorId,
        yieldKg: r.yieldKg,
        otherCost: r.otherCost,
        items: { create: r.items.map((it) => ({ materialId: idOf(it.material), qty: it.qty, unit: it.unit })) },
      },
    });
  }

  await db.sharedCost.create({ data: { key: GAS_KEY, name: GAS_NAME, amount: 0, batches: GAS_BATCHES } });

  await db.packagingItem.createMany({
    data: data.packaging.map((p) => {
      const id = sizeId.get(p.sizeLabel);
      if (id === undefined) throw new Error(`Demo seed: unknown size "${p.sizeLabel}"`);
      return { sizeId: id, materialId: idOf(p.material), qty: p.qty, unit: p.unit };
    }),
  });

  await seedCashBook(db, now);
  await seedFinance(db, now, shops);
  await seedArchive(db, now, data.salesReports);
  await seedSeason(db, now, data);
  await seedCosts(db, now);

  await db.siteEvent.createMany({ data: data.events });
  await db.faq.createMany({ data: data.faqs.map((f, i) => ({ ...f, sortOrder: i })) });
  await db.outlet.createMany({ data: data.outlets });

  return {
    reports: data.salesReports.length,
    orders: data.orders.length,
    materials: data.materials.length,
    events: data.events.length,
  };
}

// A Lebaran target partly reached, and the last weeks of production behind it.
// The runs don't take from the material stock: the demo's stock levels are
// chosen to show every status. Each run is packed in two sizes; what is left
// over is packed with the next run of that flavor. Made-up numbers.
export async function seedSeason(db: PrismaClient, now: Date, data: ReturnType<typeof buildDemoData>) {
  const today = now.toISOString().slice(0, 10);
  const year = seasonYear(today);
  if (year === null) return;
  const lebaran = LEBARAN[year];
  const start = defaultStart(lebaran);
  const picked = flavors.slice(0, 5);
  await db.seasonPlan.create({
    data: {
      year,
      lebaran: asDate(lebaran),
      start: asDate(start),
      targets: picked.map((f, i) => ({ flavorId: f.id, target: [120, 60, 50, 40, 30][i], before: today > start ? [35, 20, 12, 10, 4][i] : 0 })),
    },
  });

  // Price per unit of the latest purchase.
  const price = new Map(
    data.materials.map((m) => {
      const buy = m.movements.findLast((mv) => mv.totalPrice && mv.qty > 0);
      return [m.name, buy ? buy.totalPrice! / buy.qty : 0];
    }),
  );
  const unit = new Map(data.materials.map((m) => [m.name, m]));
  const sizeRows = await db.size.findMany();
  const carton = sizeRows.find((s) => s.label.startsWith("3kg"));
  const bag = sizeRows.find((s) => s.label === "250gr");
  const kept = new Map<string, number>(); // flavor -> leftover kg
  const kg = (n: number) => Math.round(n * 10) / 10;
  for (let back = 27; back >= 1; back--) {
    const date = new Date(asDate(today).getTime() - back * 86_400_000);
    if (date.getUTCDay() === 0) continue; // closed on Sundays
    const f = picked[[0, 1, 0, 2, 0, 3, 4][back % 7]];
    const recipe = data.recipes.find((r) => r.flavorId === f.id);
    if (!recipe) continue;
    const batches = 1 + (back % 3);
    const cost = recipe.items.reduce((s, it) => s + (inStockUnit(it.qty, it.unit, unit.get(it.material) ?? it) ?? 0) * (price.get(it.material) ?? 0), 0);
    const outputKg = kg(recipe.yieldKg * batches * (0.95 + (back % 4) / 50));
    const old = kept.get(f.id) ?? 0;
    const cartons = carton ? Math.floor(((outputKg + old) * 0.6) / 3) : 0;
    const bags = bag ? Math.floor((outputKg + old - cartons * 3 - 0.3) / 0.25) : 0;
    const left = kg(outputKg + old - cartons * 3 - bags * 0.25);
    kept.set(f.id, left);
    await db.production.create({
      data: {
        date,
        flavorId: f.id,
        flavorName: f.name,
        batches,
        outputKg,
        materialCost: Math.round(cost * batches),
        otherCost: (recipe.otherCost + SHARED_PER_BATCH) * batches,
        packed: {
          create: [
            ...(carton && cartons ? [{ date, flavorId: f.id, sizeId: carton.id, type: "MASUK" as const, qty: cartons, note: "Hasil produksi" }] : []),
            ...(bag && bags ? [{ date, flavorId: f.id, sizeId: bag.id, type: "MASUK" as const, qty: bags, note: "Hasil produksi" }] : []),
          ],
        },
        leftovers: { create: [-old, left].filter((q) => q !== 0).map((qtyKg) => ({ date, flavorId: f.id, qtyKg })) },
      },
    });
  }

  // One change of package: cartons opened because small bags were asked for.
  if (carton && bag) {
    const date = new Date(asDate(today).getTime() - 3 * 86_400_000);
    const flavorId = picked[0].id;
    await db.repack.create({
      data: {
        date,
        flavorId,
        note: "Permintaan kemasan kecil",
        packed: {
          create: [
            { date, flavorId, sizeId: carton.id, type: "KEMAS_KELUAR", qty: 5 },
            { date, flavorId, sizeId: bag.id, type: "KEMAS_MASUK", qty: 58 },
          ],
        },
        leftovers: { create: [{ date, flavorId, qtyKg: 0.4 }] },
      },
    });
  }
}

// Archive ("arsip pembukuan lama"): made-up monthly totals for the years before
// the demo's sales reports, so the yearly charts and Rekap's "Arsip lama" tab
// have something to show. Growth, a December and pre-Lebaran peak, some noise.
// Deterministic, so every reset matches. Never real numbers.
export async function seedArchive(db: PrismaClient, now: Date, reports: { periodYear: number; periodMonth: number }[]) {
  const first = reports.reduce((m, r) => Math.min(m, r.periodYear * 12 + r.periodMonth - 1), now.getUTCFullYear() * 12 + now.getUTCMonth());
  const start = (now.getUTCFullYear() - 7) * 12; // January, seven years back
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const share = { "150gr": 0.12, "230gr": 0.2, "250gr": 0.1, "350gr": 0.3, "500gr": 0.12, "700gr": 0.08, "3kg (kaleng)": 0.08 };
  const rows = [];
  for (let k = start; k < first; k++) {
    const year = Math.floor(k / 12);
    const month = (k % 12) + 1;
    const growth = 1 + 0.12 * (year - Math.floor(start / 12));
    const season = month === 12 || month === 3 || month === 4 ? 1.35 : 1;
    const sales = Math.round((18_000_000 * growth * season * (0.85 + rand() * 0.3)) / 1000) * 1000;
    const pcs = Math.round(sales / 42_000);
    const sizeQty = Object.fromEntries(Object.entries(share).map(([s, p]) => [s, Math.max(0, Math.round(pcs * p * (0.8 + rand() * 0.4)))]));
    const part = (p: number) => Math.round((sales * p * (0.85 + rand() * 0.3)) / 1000) * 1000;
    const batches = Math.max(1, Math.round(pcs / 40));
    rows.push({
      year,
      month,
      sales,
      costs: { bahanBaku: part(0.42), transportasi: part(0.04), rumahTangga: part(0.1), listrikAir: part(0.03), lainLain: part(0.05) },
      sizeQty,
      production: { materialKg: batches * 20, batches, weightKg: Math.round(pcs * 0.38), bySize: sizeQty },
      source: "Contoh (data demo)",
    });
  }
  await db.archiveMonth.createMany({ data: rows });
}

// Cost history for the yearly HPP chart: four months a year, before the demo's
// own production. Made-up numbers from the public default prices, with a year
// missing on purpose to show a gap.
export async function seedCosts(db: PrismaClient, now: Date) {
  const thisYear = now.getUTCFullYear();
  const start = thisYear - 9;
  const names = flavors.slice(0, 5).map((f) => f.name);
  const packs = ["3kg (karton)", "3kg (kaleng)"];
  const materials = { "Tepung Tapioka": 12500, "Tepung Terigu": 11000, "Gula Pasir": 17000, "Telur Ayam": 28000, "Wijen Putih": 45000 };
  let seed = 23;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const near = (n: number, step: number) => Math.round((n * (0.97 + rand() * 0.06)) / step) * step;
  const rows = [];
  for (let year = start; year < thisYear; year++) {
    if (year === start + 4) continue;
    const level = 0.6 + (0.38 * (year - start)) / (thisYear - start);
    for (const month of [2, 5, 8, 11]) {
      rows.push({
        year,
        month,
        products: names.flatMap((flavor, i) =>
          packs.map((size) => {
            const price = priceBySize[size] * (1 + i * 0.04) * level;
            return { flavor, size, hpp: near(price * 0.7, 100), price: Math.round(price / 1000) * 1000 };
          }),
        ),
        materials: Object.entries(materials).map(([name, price]) => ({ name, unit: "kg", price: near(price * level, 50) })),
        source: "Contoh (data demo)",
      });
    }
  }
  await db.archiveCost.createMany({ data: rows });
}

// Cash book: everyday spending from the start of last month until today, made-up
// sample entries. Deterministic, so every reset matches.
async function seedCashBook(db: PrismaClient, now: Date) {
  const categories = await db.expenseCategory.findMany();
  const byName = (name: string) => categories.find((c) => c.name === name)?.id;
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];

  const today = now.toISOString().slice(0, 10);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const rows: {
    date: Date;
    categoryId: number;
    name: string;
    qty?: number;
    unitPrice?: number;
    amount: number;
    note?: string;
  }[] = [];
  const add = (date: Date, category: string, name: string, amount: number, extra: Partial<(typeof rows)[number]> = {}) => {
    const categoryId = byName(category);
    if (categoryId) rows.push({ date, categoryId, name, amount, ...extra });
  };

  for (let d = start; d.toISOString().slice(0, 10) <= today; d = new Date(d.getTime() + 86_400_000)) {
    const sunday = d.getUTCDay() === 0;
    const day = d.getUTCDate();
    if (!sunday) {
      // Wages come from the attendance (seedFinance).
      const gas = 4 + Math.floor(rand() * 8);
      add(d, "Bahan Baku & Produksi", GAS_NAME, gas * GAS_PRICE, { qty: gas, unitPrice: GAS_PRICE });
      if (rand() < 0.3) add(d, "Bahan Baku & Produksi", "kelapa", 40 * 4_000, { qty: 40, unitPrice: 4_000 });
      if (rand() < 0.2) add(d, "Bahan Baku & Produksi", "telur", 200_000);
    }
    add(d, "Rumah Tangga", pick(["belanja", "makan", "jajan"]), 10_000 * (2 + Math.floor(rand() * 12)));
    if (rand() < 0.4) add(d, "Rumah Tangga", pick(["belanja", "air minum"]), 10_000 * (3 + Math.floor(rand() * 10)));
    if (day % 7 === 3) add(d, "Transportasi", "bensin", 100_000 + 50_000 * Math.floor(rand() * 3));
    if (day === 20) add(d, "Listrik & Air", "listrik", 500_000);
    if (day === 21) add(d, "Listrik & Air", "air", 150_000);
    if (day === 14) add(d, "Lain-lain", "perlengkapan", 100_000);
  }
  await db.expense.createMany({ data: rows });
}

// Kas, employees with attendance (and a daily wage line in the cash book),
// finished goods stock, and special prices for two shops. Deterministic.
async function seedFinance(db: PrismaClient, now: Date, shops: { id: number; name: string }[]) {
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const today = now.toISOString().slice(0, 10);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const days: Date[] = [];
  for (let d = start; d.toISOString().slice(0, 10) <= today; d = new Date(d.getTime() + 86_400_000)) days.push(d);

  // Kas: the opening balance and the few entries made on the Kas page itself
  const kas = await db.cashAccount.create({
    data: { name: "Kas", kind: "KAS", openingBalance: 5_000_000, openingDate: start, isDefault: true, sortOrder: 10 },
  });
  await db.cashTransaction.createMany({
    data: days
      .filter((d) => d.getUTCDate() === 28)
      .map((date) => ({ date, type: "KELUAR" as const, accountId: kas.id, amount: 15_000, label: "Biaya admin bank" })),
  });

  // Employees and attendance
  await db.employee.createMany({
    // A–C were already working before (days carried over); D and E are new.
    data: ["Karyawan A", "Karyawan B", "Karyawan C", "Karyawan D", "Karyawan E"].map((name, i) => ({
      name,
      sortOrder: (i + 1) * 10,
      ...(i < 3 ? { openingDays: [240, 185, 96][i], openingDate: new Date(start.getTime() - 86_400_000) } : {}),
    })),
  });
  const people = await db.employee.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } });
  await db.employeeWage.createMany({ data: people.map((p) => ({ employeeId: p.id, startDate: start, amount: WAGE })) });
  const reasons = ["sakit", "acara keluarga", "keperluan pribadi"];
  const marks: { employeeId: number; date: Date; status: "MASUK" | "IJIN"; note: string }[] = [];
  const wageCategory = await db.expenseCategory.findUnique({ where: { key: WAGE_KEY }, select: { id: true } });
  const wages: { date: Date; categoryId: number; name: string; qty: number; unitPrice: number; amount: number; note: string }[] = [];
  for (const d of days) {
    if (d.getUTCDay() === 0) continue; // Sunday off
    const present: string[] = [];
    for (const p of people) {
      const ijin = rand() < 0.06;
      marks.push({ employeeId: p.id, date: d, status: ijin ? "IJIN" : "MASUK", note: ijin ? reasons[Math.floor(rand() * reasons.length)] : "" });
      if (!ijin) present.push(p.name);
    }
    // Today's wages are still to be paid ("Bayar upah").
    if (wageCategory && present.length && d.toISOString().slice(0, 10) !== today) {
      wages.push({ date: d, categoryId: wageCategory.id, name: "Upah karyawan", qty: present.length, unitPrice: WAGE, amount: present.length * WAGE, note: present.join(", ") });
    }
  }
  await db.attendance.createMany({ data: marks });
  await db.expense.createMany({ data: wages });
  if (wageCategory) {
    for (const e of await db.expense.findMany({ where: { categoryId: wageCategory.id }, select: { id: true, date: true } })) {
      await db.attendance.updateMany({ where: { date: e.date, status: "MASUK" }, data: { wagePaid: WAGE, wageExpenseId: e.id } });
    }
  }

  // Finished goods: an opening count, then goods in twice a week.
  const prices = await db.flavorPrice.findMany({ select: { flavorId: true, sizeId: true, price: true } });
  const moves: { date: Date; flavorId: string; sizeId: number; type: "MASUK" | "OPNAME"; qty: number; note: string }[] = prices.map((p) => ({
    date: start,
    flavorId: p.flavorId,
    sizeId: p.sizeId,
    type: "OPNAME",
    qty: 20 + Math.floor(rand() * 60),
    note: "Opname awal",
  }));
  for (const d of days) {
    if (![1, 4].includes(d.getUTCDay())) continue;
    for (const p of prices) {
      if (rand() < 0.5) moves.push({ date: d, flavorId: p.flavorId, sizeId: p.sizeId, type: "MASUK", qty: 10 + Math.floor(rand() * 40), note: "" });
    }
  }
  await db.productMovement.createMany({ data: moves });

  // Special prices for the first two shops: 10% under the list.
  await db.customerPrice.createMany({
    data: shops.slice(0, 2).flatMap((s) => prices.map((p) => ({ customerId: s.id, flavorId: p.flavorId, sizeId: p.sizeId, price: Math.round((p.price * 0.9) / 500) * 500 }))),
  });

  // A "Kulakan" price group (the migration creates it) for the next few shops:
  // 15% under the list. Its old prices went with the flavors above.
  const kulakan = await db.priceTier.upsert({ where: { name: "Kulakan" }, create: { name: "Kulakan", sortOrder: 1 }, update: {} });
  await db.tierPrice.createMany({
    data: prices.map((p) => ({ tierId: kulakan.id, flavorId: p.flavorId, sizeId: p.sizeId, price: Math.round((p.price * 0.85) / 500) * 500 })),
  });
  const labelOf = new Map((await db.size.findMany({ select: { id: true, label: true } })).map((s) => [s.id, s.label]));
  // Price history: three made-up price rises that lead to today's prices.
  const flavorName = new Map(flavors.map((f) => [f.id, f.name]));
  const round500 = (n: number) => Math.round(n / 500) * 500;
  const rise = (daysAgo: number, share: number, kind: "UMUM" | "GOLONGAN", listName: string, pick: (label: string) => boolean, level = 1) =>
    prices.flatMap((p) => {
      const sizeLabel = labelOf.get(p.sizeId) ?? "";
      const newPrice = round500(p.price * level);
      const oldPrice = round500(newPrice * (1 - share));
      return !pick(sizeLabel) || oldPrice === newPrice
        ? []
        : [{ changedAt: new Date(now.getTime() - daysAgo * 86_400_000), kind, listName, flavorId: p.flavorId, flavorName: flavorName.get(p.flavorId) ?? p.flavorId, sizeLabel, oldPrice, newPrice }];
    });
  await db.priceLog.createMany({
    data: [
      ...rise(210, 0.06, "UMUM", GENERAL_TIER_LABEL, (s) => s.startsWith("3kg")),
      ...rise(95, 0.05, "UMUM", GENERAL_TIER_LABEL, (s) => ["250gr", "500gr"].includes(s)),
      ...rise(94, 0.05, "GOLONGAN", "Kulakan", (s) => ["250gr", "500gr"].includes(s), 0.85),
    ],
  });
  await db.salesCustomer.updateMany({ where: { id: { in: shops.slice(2, 6).map((s) => s.id) } }, data: { tierId: kulakan.id } });
}
