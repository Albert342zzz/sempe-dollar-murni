import ExpenseMobile from "@/components/Admin/ExpenseMobile";
import { entryCategories, sortCategories, suggestions } from "@/lib/cashbook";
import { todayWib } from "@/lib/materials";
import { prisma } from "@/lib/prisma";
import { isDateInMonth, maxEntryDate, monthOf } from "@/lib/sales-month";

export const dynamic = "force-dynamic";

// "Catat pengeluaran", from the phone's "Catat" button, the home and Buku Kas.
// ?baru=<token>: a fresh screen; ?d=2027-01-31: the date to start with.
export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ baru?: string | string[]; d?: string | string[] }> }) {
  const { baru, d } = await searchParams;
  const [categories, recent, materials] = await Promise.all([
    prisma.expenseCategory.findMany(),
    prisma.expense.findMany({
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 500,
      select: { name: true, categoryId: true, unitPrice: true, amount: true },
    }),
    prisma.material.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, unit: true } }),
  ]);
  const max = maxEntryDate();
  const asked = typeof d === "string" && isDateInMonth(d, monthOf(d)) && (!max || d <= max) ? d : todayWib();
  return (
    <div className="p-4 md:max-w-xl md:p-8">
      <h1 className="sr-only">Catat Pengeluaran</h1>
      <ExpenseMobile
        key={String(baru ?? "")}
        categories={entryCategories(sortCategories(categories))}
        suggestions={suggestions(recent)}
        materials={materials}
        defaultDate={asked}
        maxDate={max}
      />
    </div>
  );
}
