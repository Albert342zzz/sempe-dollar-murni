// Counts the records the "Persiapan buku" steps look at (server only).

import { prisma } from "@/lib/prisma";
import { isSheetsConfigured } from "@/lib/google-sheets";
import { paidSum } from "@/lib/sales-ledger";
import { setupSteps, type SetupStep } from "@/lib/book-setup";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function loadSetupSteps(year: number): Promise<SetupStep[]> {
  // A count on the last day of the old year or the first day of the new one.
  const counted = { gte: day(`${year - 1}-12-31`), lte: day(`${year}-01-01`) };
  const [kasRows, materials, materialsCounted, productsCounted, openingDebts, carriedReceipts, employees, priced, flavors, sizes, shops, salesSheet, books] =
    await Promise.all([
      prisma.cashAccount.count({ where: { archived: false } }),
      prisma.material.count({ where: { archived: false } }),
      prisma.materialMovement.findMany({
        where: { type: "OPNAME", date: counted, material: { archived: false } },
        select: { materialId: true },
        distinct: ["materialId"],
      }),
      prisma.productMovement.findMany({
        where: { type: "OPNAME", date: counted },
        select: { flavorId: true, sizeId: true },
        distinct: ["flavorId", "sizeId"],
      }),
      prisma.salesOpeningDebt.count({ where: { year } }),
      prisma.salesReceipt.findMany({
        where: { debt: { gt: 0 }, date: { lt: day(`${year}-01-01`) } },
        select: { debt: true, payments: { select: { amount: true } } },
      }),
      prisma.employee.count({ where: { active: true } }),
      prisma.flavorPrice.count({ where: { price: { gt: 0 } } }),
      prisma.flavor.count(),
      prisma.size.count(),
      prisma.salesCustomer.count(),
      prisma.salesSpreadsheet.count({ where: { year } }),
      prisma.bookSpreadsheet.findMany({ where: { year }, select: { kind: true } }),
    ]);

  return setupSteps(year, {
    kasOpening: kasRows > 0,
    materials,
    materialsCounted: materialsCounted.length,
    productsCounted: productsCounted.length,
    openingDebts,
    // Older receipts still owed carry over into the new year by themselves.
    carriedReceipts: carriedReceipts.filter((r) => r.debt > paidSum(r.payments)).length,
    employees,
    priced,
    combinations: flavors * sizes,
    shops,
    sheetsConfigured: isSheetsConfigured(),
    salesSheet: salesSheet > 0,
    financeSheet: books.some((b) => b.kind === "KEUANGAN"),
    hppSheet: books.some((b) => b.kind === "HPP"),
  });
}
