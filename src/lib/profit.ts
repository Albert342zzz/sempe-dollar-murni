// Monthly profit and loss (periodic method)
// (client-safe, no prisma):
//
//   Laba usaha = penjualan − biaya usaha + kenaikan nilai stok
//   Sisa       = laba usaha + pemasukan lain − pengeluaran lain − rumah tangga
//
// "Biaya usaha" is everything spent for the business that month (cash book
// USAHA categories and material purchases). Whatever of it is still in stock
// at the end of the month isn't a cost yet, hence the stock change.

import { replayMovements, type Movement } from "@/lib/materials";

export type CostLine = { label: string; amount: number };

export type MonthFigures = {
  month: number;
  sales: number;
  business: CostLine[]; // cash book USAHA categories + material purchases
  household: CostLine[]; // cash book RUMAH categories
  otherIn: number; // Kas & Bank: other income
  otherOut: number; // Kas & Bank: other spending
  materialOpen: number;
  materialClose: number;
  goodsOpen: number;
  goodsClose: number;
};

export type MonthResult = MonthFigures & {
  businessTotal: number;
  householdTotal: number;
  stockChange: number;
  operating: number;
  net: number;
};

const sum = (lines: CostLine[]) => lines.reduce((s, l) => s + l.amount, 0);

export function monthResult(f: MonthFigures): MonthResult {
  const businessTotal = sum(f.business);
  const householdTotal = sum(f.household);
  const stockChange = f.materialClose - f.materialOpen + (f.goodsClose - f.goodsOpen);
  const operating = f.sales - businessTotal + stockChange;
  return { ...f, businessTotal, householdTotal, stockChange, operating, net: operating + f.otherIn - f.otherOut - householdTotal };
}

// Value of the raw material stock at the start of `day`, at each material's
// average price then. An opname dated `day` counts (it is the opening count).
export function materialValueAt(byMaterial: Movement[][], day: string) {
  let value = 0;
  let unvalued = 0;
  for (const movements of byMaterial) {
    const upto = movements.filter((m) => m.date < day || (m.date === day && m.type === "OPNAME"));
    if (!upto.length) continue;
    const { stock, avgPrice } = replayMovements(upto);
    if (stock <= 0) continue;
    if (avgPrice === null) unvalued++;
    else value += stock * avgPrice;
  }
  return { value: Math.round(value), unvalued };
}
