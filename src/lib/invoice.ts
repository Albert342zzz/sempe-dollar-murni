// The invoice for one receipt ("Nota"): what the shop ordered, how much of it
// is paid, and what else the shop still owes. Pure (no database), so the
// numbers can be tested; invoice-data.ts loads it, InvoiceImage draws it.

export type InvoiceLine = { name: string; size: string; qty: number; unitPrice: number; amount: number };

// Another unpaid receipt (or opening balance) of the same shop.
export type OtherDebt = { label: string; date: string | null; remaining: number };

export type InvoiceData = {
  code: string; // "ID Nota", e.g. "2026-12-003"
  date: string | null; // YYYY-MM-DD
  customer: string;
  customerContact: string;
  lines: InvoiceLine[];
  debt: number; // left unpaid at the sale ("piutang awal")
  paidLater: number; // debt payments recorded since
  note: string;
  otherDebts: OtherDebt[]; // still unpaid, this receipt excluded
  asOf: string; // the day the status is shown for (YYYY-MM-DD, WIB)
};

export type InvoiceSummary = {
  total: number;
  paid: number;
  remaining: number;
  paidOff: boolean;
  otherTotal: number;
  // Everything the shop still has to pay, this receipt included.
  owedAll: number;
};

export function invoiceSummary(d: InvoiceData): InvoiceSummary {
  const total = d.lines.reduce((s, l) => s + l.amount, 0);
  const remaining = Math.max(0, Math.min(d.debt, total) - d.paidLater);
  const otherTotal = d.otherDebts.reduce((s, o) => s + Math.max(0, o.remaining), 0);
  return {
    total,
    paid: total - remaining,
    remaining,
    paidOff: remaining === 0,
    otherTotal,
    owedAll: remaining + otherTotal,
  };
}

// At most this many other unpaid receipts are listed; the rest are summed up.
export const MAX_OTHER_DEBTS = 5;

// A4 paper at 150 dpi (210 x 297 mm). Font sizes in InvoiceImage are chosen
// for this scale: 25px here prints as about 12pt.
export const PAGE = { width: 1240, height: 1754 } as const;

// Heights in px, measured on rendered invoices. Each page has a fixed height,
// so anything estimated too low would be cut off: text that may wrap is
// counted on the generous side, and every page keeps some spare room.
const H = {
  header: 311, // first page: brand, address, title, number, date, divider
  contHeader: 160, // later pages: short header and divider
  contExtraLine: 30, // and each further line of a long shop name
  billTo: 152,
  billToExtraLine: 50, // a shop name too long for one line
  contactLine: 34,
  tableHead: 72,
  row: 69,
  rowWrapped: 100, // flavor + size on two lines
  total: 121,
  paidOff: 83,
  unpaid: 136,
  debtsBox: 244,
  debtRow: 58,
  debtMore: 50,
  note: 76,
  noteLine: 35,
  thanks: 170, // thank-you lines + bottom band
  continued: 120, // "bersambung" line + bottom band (pages before the last)
  pageNo: 40, // "Halaman 1 dari 2"
  spare: 40,
};

const lineCount = (text: string, perLine: number) => Math.max(1, Math.ceil(text.length / perLine));

// Flavor + size that likely needs two lines in the "Pesanan" column.
export const rowWraps = (l: Pick<InvoiceLine, "name" | "size">) => `${l.name} ${l.size}`.length > 30;
const rowHeight = (l: InvoiceLine) => (rowWraps(l) ? H.rowWrapped : H.row);

// Everything after the order table, kept together on the last page.
function closingHeight(d: InvoiceData): number {
  const s = invoiceSummary(d);
  let h = H.total + (s.paidOff ? H.paidOff : H.unpaid);
  if (d.otherDebts.length) {
    const shown = Math.min(d.otherDebts.length, MAX_OTHER_DEBTS);
    h += H.debtsBox + shown * H.debtRow + (d.otherDebts.length > shown ? H.debtMore : 0);
  }
  const note = d.note.trim();
  if (note) h += H.note + lineCount(note, 75) * H.noteLine;
  return h + H.thanks;
}

export type InvoicePage = {
  page: number; // 1-based
  count: number;
  rows: { no: number; line: InvoiceLine }[];
  first: boolean;
  last: boolean;
};

// Split the invoice over A4 pages. The first page carries the full header and
// "Kepada", later pages a short header. Order rows fill the pages in order;
// the closing part (total, payment, other debts, note, thanks) stays together
// on the last page, which holds no rows at all when the table filled the page
// before it.
export function paginate(d: InvoiceData): InvoicePage[] {
  const rows = d.lines.map((line, i) => ({ no: i + 1, line }));
  const firstTop =
    H.header +
    H.billTo +
    (lineCount(d.customer, 45) - 1) * H.billToExtraLine +
    (d.customerContact ? lineCount(d.customerContact, 90) * H.contactLine : 0);
  const contTop = H.contHeader + (lineCount(`Kepada ${d.customer}`, 45) - 1) * H.contExtraLine;
  const closing = closingHeight(d);
  const pages: Omit<InvoicePage, "count">[] = [];

  let i = 0;
  // A page always takes some rows or the closing part, so this ends; the cap
  // only guards against a bug turning into an endless loop.
  while (pages.length < 50) {
    const first = pages.length === 0;
    const room = PAGE.height - H.spare - H.pageNo - (first ? firstTop : contTop);
    const rest = rows.slice(i);
    const restHeight = (rest.length ? H.tableHead : 0) + rest.reduce((t, r) => t + rowHeight(r.line), 0);

    if (restHeight + closing <= room) {
      pages.push({ page: pages.length + 1, rows: rest, first, last: true });
      break;
    }
    // Fill this page with rows, leaving room for the "bersambung" line.
    let used = H.tableHead + H.continued;
    const take: typeof rows = [];
    while (i < rows.length && used + rowHeight(rows[i].line) <= room) {
      used += rowHeight(rows[i].line);
      take.push(rows[i++]);
    }
    pages.push({ page: pages.length + 1, rows: take, first, last: false });
  }
  return pages.map((p) => ({ ...p, count: pages.length }));
}

// A safe file name: "Invoice-2026-12-003-Toko-Lezat.png", with "-hal-2" for
// page 2 of a longer invoice.
export function invoiceFileName(d: Pick<InvoiceData, "code" | "customer">, page = 1, count = 1): string {
  const part = (s: string) =>
    s
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 100); // a shop's name is at most that long
  const name = ["Invoice", part(d.code) || "nota", part(d.customer)].filter(Boolean).join("-");
  return count > 1 ? `${name}-hal-${page}.png` : `${name}.png`;
}

// "17 Desember 2026"
export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
