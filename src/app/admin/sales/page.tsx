import { prisma } from "@/lib/prisma";
import { undatedLast } from "@/lib/database-provider";
import { SIZE_CODES } from "@/lib/sales-codes";
import { ALLOW_FUTURE_ENTRY, currentYearMonth, isDateInMonth, isFutureMonth, isValidYearMonth } from "@/lib/sales-month";
import { monthReports } from "@/lib/sales-entries";
import { customerKey } from "@/lib/sales-customers";
import SalesEntryManager, { type Receipt, type ReceiptLine } from "@/components/Admin/SalesEntryManager";
import SheetSyncPanel from "@/components/Admin/SheetSyncPanel";
import NotaScreen from "@/components/Admin/NotaScreen";
import { isSheetsConfigured, serviceAccountEmail, spreadsheetUrl } from "@/lib/google-sheets";
import { isDemoMode } from "@/lib/demo/guard";
import { priceNote, shopPriceList, type PriceList, type ShopTags } from "@/lib/price-tiers";
import { waPhone, type ShopLast } from "@/lib/nota";
import { todayWib } from "@/lib/materials";
import { isPhotoReadingOn } from "@/lib/nota-photo/config";

export const dynamic = "force-dynamic";

const RECENT_DAYS = 120;

export default async function SalesEntryPage({
  searchParams,
}: {
  searchParams: Promise<{ y?: string; m?: string; d?: string; baru?: string }>;
}) {
  const params = await searchParams;
  const year = Number(params.y);
  const month = Number(params.m);
  const requested = isValidYearMonth(year, month) ? { year, month } : currentYearMonth();
  // Sales can't be recorded ahead of time (unless temporarily allowed for testing).
  const ym = !ALLOW_FUTURE_ENTRY && isFutureMonth(requested) ? currentYearMonth() : requested;
  const initialDate = params.d && isDateInMonth(params.d, ym) ? params.d : undefined;

  const [flavors, sizes, prices, reports, customers, sheet, tiers, recent] = await Promise.all([
    prisma.flavor.findMany({ select: { id: true, name: true, accent: true }, orderBy: { createdAt: "asc" } }),
    prisma.size.findMany({ select: { label: true }, orderBy: [{ price: "asc" }, { id: "asc" }] }),
    prisma.flavorPrice.findMany({ select: { flavorId: true, price: true, size: { select: { label: true } } } }),
    monthReports(ym),
    prisma.salesCustomer.findMany({
      select: { name: true, contact: true, tierId: true, prices: { select: { flavorId: true, price: true, size: { select: { label: true } } } } },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    prisma.salesSpreadsheet.findUnique({ where: { year: ym.year } }),
    // Only groups that have shops matter here.
    prisma.priceTier.findMany({
      where: { customers: { some: {} } },
      select: { id: true, name: true, prices: { select: { flavorId: true, price: true, size: { select: { label: true } } } } },
    }),
    // Phone screen: each shop's latest order of the last months ("Ulangi").
    prisma.salesReceipt.findMany({
      where: { customer: { not: "" }, date: { gte: new Date(Date.parse(`${todayWib()}T00:00:00Z`) - RECENT_DAYS * 86_400_000) } },
      select: { customer: true, date: true, records: { select: { flavor: true, size: true, qty: true, amount: true }, orderBy: { id: "asc" } } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 500,
    }),
  ]);

  const reportIds = reports.map((r) => r.id);
  const [receiptRows, looseRows] = reportIds.length
    ? await Promise.all([
        prisma.salesReceipt.findMany({
          where: { reportId: { in: reportIds } },
          include: {
            records: { orderBy: { id: "asc" } },
            payments: { orderBy: [{ date: "asc" }, { id: "asc" }] },
          },
          orderBy: [{ date: "asc" }, { id: "asc" }],
        }),
        prisma.salesRecord.findMany({
          where: { reportId: { in: reportIds }, receiptId: null },
          orderBy: { id: "asc" },
        }),
      ])
    : [[], []];

  const flavorIdByName = new Map(flavors.map((f) => [f.name, f.id]));
  const toLine = (r: { id: number; flavor: string; size: string; qty: number; unitPrice: number; amount: number }): ReceiptLine => ({
    id: r.id,
    flavor: r.flavor,
    flavorId: flavorIdByName.get(r.flavor) ?? null,
    size: r.size,
    qty: r.qty,
    unitPrice: r.unitPrice,
    amount: r.amount,
  });

  // Numbered 1..n by date, like the "No." column in the owner's sheet.
  const receipts: Receipt[] = undatedLast(receiptRows).map((r, i) => ({
    id: r.id,
    no: i + 1,
    code: r.code,
    date: r.date ? r.date.toISOString().slice(0, 10) : null,
    customer: r.customer,
    note: r.note,
    debt: r.debt,
    payments: r.payments.map((p) => ({
      id: p.id,
      date: p.date.toISOString().slice(0, 10),
      amount: p.amount,
      method: p.method,
      note: p.note,
    })),
    lines: r.records.map(toLine),
  }));

  const priceMap: Record<string, number> = {};
  for (const p of prices) priceMap[`${p.flavorId}|${p.size.label}`] = p.price;
  // Each shop's own prices, keyed by the normalised shop name: its price
  // group's ("golongan harga") with its special prices ("harga khusus") on top.
  type Row = { flavorId: string; price: number; size: { label: string } };
  const toList = (rows: Row[]): PriceList => Object.fromEntries(rows.map((p) => [`${p.flavorId}|${p.size.label}`, p.price]));
  const tierById = new Map(tiers.map((t) => [t.id, { name: t.name, list: toList(t.prices) }]));
  const customerPrices: Record<string, PriceList> = {};
  const priceNotes: Record<string, string> = {};
  const shopTags: Record<string, ShopTags> = {};
  for (const c of customers) {
    const tier = c.tierId ? tierById.get(c.tierId) : undefined;
    const special = toList(c.prices);
    const list = shopPriceList(tier?.list, special);
    const note = priceNote(tier ? tier.name : null, c.prices.length);
    if (list) {
      customerPrices[customerKey(c.name)] = list;
      shopTags[customerKey(c.name)] = { special, tier: tier ?? null };
    }
    if (note) priceNotes[customerKey(c.name)] = note;
  }

  const shopLasts: ShopLast[] = [];
  const seenShops = new Set<string>();
  for (const r of recent) {
    const k = customerKey(r.customer);
    if (!k || seenShops.has(k) || !r.records.length) continue;
    seenShops.add(k);
    shopLasts.push({
      name: r.customer,
      date: r.date ? r.date.toISOString().slice(0, 10) : null,
      total: r.records.reduce((s, x) => s + x.amount, 0),
      lines: r.records.map((x) => ({ flavorId: flavorIdByName.get(x.flavor) ?? null, size: x.size, qty: x.qty })),
    });
  }
  const shopPhones: Record<string, string> = {};
  for (const c of customers) {
    const phone = waPhone(c.contact);
    if (phone) shopPhones[customerKey(c.name)] = phone;
  }

  // Catalog sizes first, then packagings that are only sold (e.g. "FBM").
  const sizeLabels = sizes.map((s) => s.label);
  for (const c of SIZE_CODES) if (!sizeLabels.includes(c.label)) sizeLabels.push(c.label);

  return (
    <div className="p-4 md:p-8">
      {/* Phones and tablets: the simple screen, made for older users. */}
      <div className="lg:hidden">
        <h1 className="sr-only">Nota Penjualan</h1>
        <NotaScreen
          // ?baru=<token> ("Catat" → Penjualan): a fresh screen with a new nota.
          token={String(params.baru ?? "")}
          year={ym.year}
          month={ym.month}
          receipts={receipts}
          flavors={flavors}
          sizes={sizeLabels}
          catalogSizes={sizes.map((s) => s.label)}
          prices={priceMap}
          customers={customers.map((c) => c.name)}
          customerPrices={customerPrices}
          priceNotes={priceNotes}
          shopTags={shopTags}
          photoOn={isPhotoReadingOn()}
          shopLasts={shopLasts}
          shopPhones={shopPhones}
          autoSync={!!sheet && isSheetsConfigured()}
          initialDate={initialDate}
        />
      </div>

      {/* Desktop: the full table view. */}
      <div className="hidden lg:block">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-ink">Nota Penjualan</h1>
        <p className="text-sm text-ink/60">
          Catat penjualan per nota langsung di web. Semua nota satu bulan menjadi laporan bulan itu.
        </p>
      </div>
      <SalesEntryManager
        key={`${ym.year}-${ym.month}`}
        year={ym.year}
        month={ym.month}
        receipts={receipts}
        looseLines={looseRows.map(toLine)}
        flavors={flavors}
        sizes={sizeLabels}
        prices={priceMap}
        customers={customers.map((c) => c.name)}
        customerPrices={customerPrices}
        priceNotes={priceNotes}
        shopTags={shopTags}
        reportId={reports[0]?.id ?? null}
        extraReports={Math.max(0, reports.length - 1)}
        autoSync={!!sheet && isSheetsConfigured()}
        initialDate={initialDate}
        shopPhones={shopPhones}
        sheetPanel={
          <SheetSyncPanel
            key="sheets"
            year={ym.year}
            month={ym.month}
            configured={isSheetsConfigured()}
            serviceEmail={serviceAccountEmail()}
            sheet={
              sheet
                ? {
                    url: spreadsheetUrl(sheet.spreadsheetId),
                    lastPushedAt: sheet.lastPushedAt?.toISOString() ?? null,
                    lastPushError: sheet.lastPushError,
                  }
                : null
            }
            demo={isDemoMode()}
          />
        }
      />
      </div>
    </div>
  );
}
