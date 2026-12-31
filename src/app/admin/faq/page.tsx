import { prisma } from "@/lib/prisma";
import FaqManager from "@/components/Admin/FaqManager";
import AdminPage from "@/components/Admin/ui/AdminPage";

export const dynamic = "force-dynamic";

export default async function FaqAdminPage() {
  const faqs = await prisma.faq.findMany({
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });

  return (
    <AdminPage
      title="FAQ"
      description={<>Kelola pertanyaan yang sering diajukan. Tampil sebagai accordion di halaman Kontak; jika kosong, section-nya otomatis disembunyikan. Gunakan panah untuk mengatur urutan.</>}
      short="Pertanyaan yang tampil di website."
    >
      <FaqManager
        faqs={faqs.map((f) => ({
          id: f.id,
          question: f.question,
          answer: f.answer,
        }))}
      />
    </AdminPage>
  );
}
