// Wipes the demo database and fills it with the fake data from ./data.
// DESTRUCTIVE: only call after the guards in ./guard have passed
// (the CLI in prisma/seed-demo.ts and the /api/demo/reset route do this).
// Gallery images are left alone: they come from /public and nobody can edit
// them in demo mode.

import type { PrismaClient } from "@/generated/prisma/client";
import { flavors, sizes, priceBySize } from "@/lib/flavors";
import { buildDemoData } from "./data";

const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function wipeDemo(db: PrismaClient) {
  // Children before parents (several relations are onDelete: Restrict).
  await db.recipeItem.deleteMany();
  await db.recipe.deleteMany();
  await db.packagingItem.deleteMany();
  await db.materialMovement.deleteMany();
  await db.production.deleteMany();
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
  await db.userInvite.deleteMany();
  await db.userProfile.deleteMany();
  await db.faq.deleteMany();
  await db.outlet.deleteMany();
  await db.flavorPrice.deleteMany();
  await db.flavor.deleteMany();
  await db.size.deleteMany();
}

export async function seedDemo(db: PrismaClient, now = new Date()) {
  const data = buildDemoData(now);
  await wipeDemo(db);

  // Catalog: the real flavor list and default prices (public info anyway).
  await db.flavor.createMany({
    data: flavors.map((f) => ({ id: f.id, name: f.name, description: f.description, accent: f.accent, image: f.image })),
  });
  await db.size.createMany({ data: sizes.map((label) => ({ label, price: priceBySize[label] ?? 0 })) });
  const sizeRows = await db.size.findMany();
  const sizeId = new Map(sizeRows.map((s) => [s.label, s.id]));
  await db.flavorPrice.createMany({
    data: flavors.flatMap((f) => sizeRows.map((s) => ({ flavorId: f.id, sizeId: s.id, price: s.price }))),
  });

  // Shop list from the names on the demo receipts.
  const shopNames = [...new Set(data.salesReports.flatMap((r) => r.receipts.map((rc) => rc.customer)).filter(Boolean))];
  const shops = await db.salesCustomer.createManyAndReturn({
    data: shopNames.map((name) => ({ name, key: name.toLowerCase() })),
    select: { id: true, name: true },
  });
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
    // Every 6th receipt is left unpaid (fully or 60%), like shops that pay later.
    const totals = r.receipts.map((_, i) => r.records.filter((x) => x.receipt === i).reduce((s, x) => s + x.amount, 0));
    const debts = r.receipts.map((_, i) => (++receiptNo % 6 === 0 ? (receiptNo % 12 === 0 ? totals[i] : Math.round(totals[i] * 0.6)) : 0));
    const prefix = `${r.periodYear}-${String(r.periodMonth).padStart(2, "0")}-`;
    const receipts = r.receipts.length
      ? await db.salesReceipt.createManyAndReturn({
          data: r.receipts.map((rc, i) => ({
            reportId: report.id,
            code: prefix + String(i + 1).padStart(3, "0"),
            date: rc.date ? asDate(rc.date) : null,
            customer: rc.customer,
            customerId: shopId.get(rc.customer) ?? null,
            debt: debts[i],
            note: debts[i] ? "Bayar tempo" : "",
          })),
          select: { id: true, date: true, debt: true },
        })
      : [];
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
      data: { name: m.name, category: m.category, unit: m.unit, minStock: m.minStock, packName, packSize },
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

  await db.packagingItem.createMany({
    data: data.packaging.map((p) => {
      const id = sizeId.get(p.sizeLabel);
      if (id === undefined) throw new Error(`Demo seed: unknown size "${p.sizeLabel}"`);
      return { sizeId: id, materialId: idOf(p.material), qty: p.qty, unit: p.unit };
    }),
  });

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
