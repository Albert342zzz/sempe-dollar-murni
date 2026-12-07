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
  await db.material.deleteMany();
  await db.orderItem.deleteMany();
  await db.order.deleteMany();
  await db.salesRecord.deleteMany();
  await db.salesReceipt.deleteMany();
  await db.salesReport.deleteMany();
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
    const receipts = r.receipts.length
      ? await db.salesReceipt.createManyAndReturn({
          data: r.receipts.map((rc) => ({ reportId: report.id, date: rc.date ? asDate(rc.date) : null, customer: rc.customer })),
          select: { id: true },
        })
      : [];
    await db.salesRecord.createMany({
      data: r.records.map(({ receipt, ...rec }) => ({
        ...rec,
        reportId: report.id,
        receiptId: receipt !== undefined ? receipts[receipt]?.id ?? null : null,
      })),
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
  for (const m of data.materials) {
    const row = await db.material.create({
      data: { name: m.name, category: m.category, unit: m.unit, minStock: m.minStock },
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
