import { prisma } from "@/lib/prisma";
import OrderManager from "@/components/Admin/OrderManager";
import { getFlavor } from "@/lib/flavors";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const orders = await prisma.order.findMany({
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });

  const data = orders.map((o) => ({
    id: o.id,
    customerName: o.customerName,
    phone: o.phone,
    status: o.status as "BARU" | "DIPROSES" | "SELESAI" | "DIBATALKAN",
    total: o.total,
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((it) => ({
      flavorName: getFlavor(it.flavorId)?.name ?? it.flavorId,
      sizeLabel: it.sizeLabel,
      qty: it.qty,
    })),
  }));

  return (
    <AdminPage
      title="Pesanan"
      description={<>Kelola pesanan masuk dan perbarui statusnya.</>}
      short="Pesanan yang masuk dari website."
    >
      <OrderManager orders={data} />
    </AdminPage>
  );
}
