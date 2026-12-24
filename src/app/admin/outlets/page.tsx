import { prisma } from "@/lib/prisma";
import OutletManager from "@/components/Admin/OutletManager";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export default async function OutletsPage() {
  const outlets = await prisma.outlet.findMany({ orderBy: { id: "asc" } });

  return (
    <AdminPage
      title={<>Cabang &amp; Toko</>}
      description={<>Kelola daftar toko pada section &quot;Temukan Produk Kami di&quot; di halaman Kontak. Jika kosong, section-nya otomatis disembunyikan.</>}
      short="Toko yang tampil di website."
    >
      <OutletManager
        outlets={outlets.map((o) => ({
          id: o.id,
          name: o.name,
          address: o.address,
        }))}
      />
    </AdminPage>
  );
}
