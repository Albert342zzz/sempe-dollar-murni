// Reading the month labels of hand-kept workbooks. Pure.
//
// People write a month in many ways: a full or short Indonesian or English
// name, apostrophes or quotes before a 2- or 4-digit year, a day or a date
// range in front, typos like a zero for the "o" of "okt", sometimes no year.
// And Excel "helps": a label like "jan 14" typed into a cell becomes the
// date 14 January, so the year ends up in the day.

export type CellLike = { t?: string; v?: unknown; w?: string };

export type ParsedLabel = {
  year: number | null; // null: no year written (filled in from the rows around it)
  month: number;
  how: "text" | "excel-date" | "no-year";
  // A date cell can mean either: "jan 14" that Excel made into 14 January
  // (year = 2000 + day, in `year`), or a real date like 10 April 2024 (its own
  // year, here). The rows around it decide (see readBlock).
  dateYear?: number;
};

// Month names by their first letters, longest first so "mar" doesn't catch "mart".
const MONTHS: [RegExp, number][] = [
  [/^jan/, 1],
  [/^feb|^peb/, 2],
  [/^mar|^mrt/, 3],
  [/^apr/, 4],
  [/^mei|^may/, 5],
  [/^jun/, 6],
  [/^jul/, 7],
  [/^ag|^aug/, 8],
  [/^sep/, 9],
  [/^okt|^oct/, 10],
  [/^nov|^nop/, 11],
  [/^des|^dec/, 12],
];

// Excel's day count starts on 30 Dec 1899.
function fromExcelSerial(serial: number): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function monthOfWord(word: string): number | null {
  for (const [re, m] of MONTHS) if (re.test(word)) return m;
  return null;
}

const toYear = (digits: string) => (digits.length === 2 ? 2000 + Number(digits) : Number(digits));

export function parseMonthLabel(cell: CellLike | undefined): ParsedLabel | null {
  if (!cell) return null;

  // A real date in the cell: Excel turned "month yy" into "day yy of month".
  if (cell.t === "n" && typeof cell.v === "number" && cell.v > 20_000 && cell.v < 80_000) {
    const d = fromExcelSerial(cell.v);
    return { year: 2000 + d.day, month: d.month, how: "excel-date", dateYear: d.year };
  }
  if (cell.v instanceof Date) {
    return { year: 2000 + cell.v.getUTCDate(), month: cell.v.getUTCMonth() + 1, how: "excel-date", dateYear: cell.v.getUTCFullYear() };
  }

  const raw = String(cell.w ?? cell.v ?? "").toLowerCase();
  // A zero typed for the letter o ("0kt"), then split into words and numbers.
  const text = raw.replace(/0(?=kt)/g, "o");
  const word = text.match(/[a-z]{3,}/g)?.map(monthOfWord).find((m) => m !== null) ?? null;
  if (!word) return null;

  // The year is the last number in the label; a day in front comes before it.
  const numbers = text.match(/\d{4}|\d{1,2}/g) ?? [];
  const last = numbers[numbers.length - 1];
  const after = last !== undefined && text.lastIndexOf(last) > text.search(/[a-z]{3,}/);
  if (last && after && (last.length === 4 || last.length === 2)) {
    const year = toYear(last);
    if (year >= 1990 && year <= 2100) return { year, month: word, how: "text" };
  }
  return { year: null, month: word, how: "no-year" };
}
