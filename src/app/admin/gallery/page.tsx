import { prisma } from "@/lib/prisma";
import { galleryImageUrl } from "@/lib/gallery";
import GalleryManager from "@/components/Admin/GalleryManager";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export default async function AdminGalleryPage() {
  const images = await prisma.galleryImage.findMany({
    select: { id: true, alt: true, updatedAt: true }, // not `data`: the photos themselves
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });

  const items = images.map((img) => ({
    id: img.id,
    url: galleryImageUrl(img.id, img.updatedAt),
    alt: img.alt,
  }));

  return (
    <AdminPage
      title="Galeri"
      description={<>Kelola foto yang tampil di halaman Galeri — tambah, ganti, urutkan, atau hapus.</>}
      short="Foto yang tampil di website."
    >
      <GalleryManager images={items} />
    </AdminPage>
  );
}
