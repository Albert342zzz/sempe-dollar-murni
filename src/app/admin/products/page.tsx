import { prisma } from "@/lib/prisma";
import PriceMatrix from "@/components/Admin/PriceMatrix";
import PriceBook, { type TierInfo } from "@/components/Admin/PriceTiers";
import FlavorManager from "@/components/Admin/FlavorManager";
import PriceHistory from "@/components/Admin/PriceHistory";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

const HISTORY_LIMIT = 1000;

export default async function AdminProductsPage() {
  const [flavorRows, sizeRows, flavorPriceRows, tierRows, history] = await Promise.all([
    prisma.flavor.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.size.findMany({ orderBy: [{ price: "asc" }, { id: "asc" }] }),
    prisma.flavorPrice.findMany(),
    prisma.priceTier.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: { prices: true, _count: { select: { customers: true } } },
    }),
    prisma.priceLog.findMany({ orderBy: [{ changedAt: "desc" }, { id: "asc" }], take: HISTORY_LIMIT }),
  ]);

  const flavors = flavorRows.map((f) => ({
    id: f.id,
    name: f.name,
    description: f.description,
    accent: f.accent,
    image: f.image,
  }));
  const sizes = sizeRows.map((s) => ({ id: s.id, label: s.label }));

  // Bangun matriks harga: flavorId -> sizeId -> harga.
  const matrix: Record<string, Record<number, number>> = {};
  for (const fp of flavorPriceRows) {
    (matrix[fp.flavorId] ??= {})[fp.sizeId] = fp.price;
  }
  const generalPrices = Object.fromEntries(flavorPriceRows.map((p) => [`${p.flavorId}|${p.sizeId}`, p.price]));
  const tiers: TierInfo[] = tierRows.map((t) => ({
    id: t.id,
    name: t.name,
    shops: t._count.customers,
    prices: Object.fromEntries(t.prices.map((p) => [`${p.flavorId}|${p.sizeId}`, p.price])),
  }));

  return (
    <AdminPage
      title="Produk"
      description={<>Kelola rasa Sempe dan harga jualnya: harga umum dan harga per golongan toko.</>}
      short="Harga jual dan daftar rasa."
    >
      <PriceBook
        flavors={flavors}
        sizes={sizes}
        generalPrices={generalPrices}
        tiers={tiers}
        general={<PriceMatrix flavors={flavors} sizes={sizes} matrix={matrix} />}
      />
      <PriceHistory rows={history.map((h) => ({ ...h, changedAt: h.changedAt.toISOString() }))} flavors={flavors} limit={HISTORY_LIMIT} />
      <FlavorManager flavors={flavors} />
    </AdminPage>
  );
}
