// The stock materials to choose from in the expense forms (server only), each
// with the brands bought lately, so a brand is tapped instead of typed anew.
import { prisma } from "@/lib/prisma";
import { brandsOf } from "@/lib/cashbook";

export async function loadStockChoices() {
  const rows = await prisma.material.findMany({
    where: { archived: false },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      unit: true,
      movements: {
        where: { type: "BELI", brand: { not: null } },
        orderBy: [{ date: "desc" }, { id: "desc" }],
        take: 30,
        select: { brand: true },
      },
    },
  });
  return rows.map(({ movements, ...m }) => ({ ...m, brands: brandsOf(movements.map((x) => x.brand ?? "")) }));
}
