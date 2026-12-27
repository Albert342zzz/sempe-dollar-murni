// Writing the price history (server only). Call it in the same transaction as
// the price change, so the history can't miss one.

import type { Prisma } from "@/generated/prisma/client";
import { diffPrices, type PriceListKind, type PriceRow } from "@/lib/price-history";

// Names are copied, so the history still reads well after a flavor, group or
// shop is renamed or removed.
export async function logPrices(tx: Prisma.TransactionClient, kind: PriceListKind, listName: string, before: PriceRow[], after: PriceRow[]): Promise<void> {
  const changes = diffPrices(before, after, kind);
  if (!changes.length) return;
  const [flavors, sizes] = await Promise.all([
    tx.flavor.findMany({ select: { id: true, name: true } }),
    tx.size.findMany({ select: { id: true, label: true } }),
  ]);
  const flavor = new Map(flavors.map((f) => [f.id, f.name]));
  const size = new Map(sizes.map((s) => [s.id, s.label]));
  const changedAt = new Date(); // one moment for the whole save
  await tx.priceLog.createMany({
    data: changes.map((c) => ({
      changedAt,
      kind,
      listName,
      flavorId: c.flavorId,
      flavorName: flavor.get(c.flavorId) ?? c.flavorId,
      sizeLabel: size.get(c.sizeId) ?? "?",
      oldPrice: c.oldPrice,
      newPrice: c.newPrice,
    })),
  });
}
