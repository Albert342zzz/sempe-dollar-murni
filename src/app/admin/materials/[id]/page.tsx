import Link from "next/link";
import { notFound } from "next/navigation";
import { FiArrowLeft } from "react-icons/fi";
import { prisma } from "@/lib/prisma";
import {
  materialStatus,
  replayMovements,
  toMovement,
  todayWib,
} from "@/lib/materials";
import MaterialDetail from "@/components/Admin/MaterialDetail";

export const dynamic = "force-dynamic";

export default async function MaterialDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) notFound();

  const m = await prisma.material.findUnique({
    where: { id },
    include: { movements: true },
  });
  if (!m) notFound();

  const { stock, avgPrice, history } = replayMovements(m.movements.map(toMovement));
  const minStock = Number(m.minStock);

  return (
    <div className="md:p-8">
      <Link
        href="/admin/materials"
        className="mb-4 hidden md:inline-flex items-center gap-2 text-sm text-ink/60 transition hover:text-terracotta"
      >
        <FiArrowLeft /> Kembali ke Bahan Baku
      </Link>
      <MaterialDetail
        material={{
          id: m.id,
          name: m.name,
          category: m.category,
          unit: m.unit,
          minStock,
          archived: m.archived,
          packName: m.packName,
          packSize: m.packSize === null ? null : Number(m.packSize),
          pieceGrams: m.pieceGrams === null ? null : Number(m.pieceGrams),
        }}
        stock={stock}
        avgPrice={avgPrice}
        status={materialStatus(stock, minStock)}
        history={[...history].reverse()}
        today={todayWib()}
      />
    </div>
  );
}
