// Code graders: rules that need no AI. Pure, tested in grade.test.ts.

import { MONTH_NAMES } from "@/lib/months";

export type Found = { value: number; tolerance: number; money: boolean; percent: boolean; text: string };

const SCALE: Record<string, number> = { ribu: 1e3, rb: 1e3, juta: 1e6, jt: 1e6, miliar: 1e9, milyar: 1e9, m: 1e9, triliun: 1e12 };
const NUMBER = /(rp\.?\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(ribu|rb|juta|jt|miliar|milyar|triliun|m(?![a-z²]))?(?![a-z\d])\s*(%|persen)?/gi;

// Every number in an Indonesian text, with how precisely it was written:
// "Rp 73,6 juta" means 73,600,000 give or take 50,000.
export function numbersIn(text: string): Found[] {
  const found: Found[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const [whole, rp, digits, unit, percent] = m;
    const grouped = /^\d{1,3}(\.\d{3})+/.test(digits);
    const plain = grouped ? digits.replace(/\./g, "").replace(",", ".") : digits.replace(",", ".");
    const scale = unit ? SCALE[unit.toLowerCase()] : 1;
    const decimals = plain.includes(".") ? plain.split(".")[1].length : 0;
    const value = Number(plain) * scale;
    // A long number ending in many zeros ("Rp 73.600.000") was rounded too, but
    // never by more than 1%: "Rp 10.000.000" must not pass for 9 million.
    const zeros = !unit && decimals === 0 ? /0*$/.exec(plain)![0].length : 0;
    const step = zeros >= 5 ? Math.min(10 ** zeros, value * 0.01) : scale / 10 ** decimals;
    found.push({ value, tolerance: step / 2 + 1e-6, money: Boolean(rp || unit), percent: Boolean(percent), text: whole.trim() });
  }
  return found;
}

// How long an answer is. Reported, not graded: a short answer is the goal, but a
// long one isn't wrong.
export const wordsIn = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;

export const isIn = (expected: number, found: Found[]) => found.some((f) => Math.abs(f.value - Math.abs(expected)) <= f.tolerance);

// Every number inside a tool result, whatever its shape.
export function numbersOf(value: unknown): number[] {
  if (typeof value === "number") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(numbersOf);
  return [];
}

// The amounts in one tool result, by what they are: "totalAmount", "Keju", "350gr".
function amountsOf(value: unknown, name = "", out = new Map<string, number>()): Map<string, number> {
  if (typeof value === "number") {
    if (Number.isInteger(value) && value >= 1000) out.set(name, value);
  } else if (value && typeof value === "object") {
    const label = (value as { label?: unknown }).label;
    for (const [key, v] of Object.entries(value)) amountsOf(v, typeof label === "string" ? `${label}.${key}` : key, out);
  }
  return out;
}

// Amounts of money in the answer that come from nowhere: not from a tool, not
// from the chat, and not simple arithmetic on them. The arithmetic is limited
// on purpose. With "any two numbers added up", one random amount in five passed.
export function inventedAmounts(answer: string, results0: unknown[], chat: string): string[] {
  // A year's list of months counts as if each month had been asked for.
  const toolResults = results0.flatMap((r) => {
    const months = (r as { byMonth?: { label: string; amount: number }[] } | null)?.byMonth ?? [];
    const inOrder = [...months].sort((a, b) => MONTH_NAMES.indexOf(a.label) - MONTH_NAMES.indexOf(b.label));
    return [r, ...inOrder.map((m) => ({ totalAmount: m.amount }))];
  });
  const given = numbersIn(chat).map((n) => n.value);
  const results = toolResults.map((r) => amountsOf(r));
  const allowed: number[] = [...given, ...toolResults.flatMap(numbersOf)];
  const averages: number[] = [];

  // Two amounts of the same period: "3kg karton + 3kg kaleng", "Wijen minus Keju".
  for (const r of results) {
    const list = [...r.values()];
    for (const x of list) for (const y of list) allowed.push(x + y, Math.abs(x - y));
  }
  // The same thing across periods: differences, sums of neighbouring periods (a
  // quarter), one such sum against another, and averages per period.
  const counts = [...new Set([...toolResults.flatMap(numbersOf).filter((n) => Number.isInteger(n) && n > 1 && n < 10_000), ...Array.from({ length: 31 }, (_, i) => i + 1)])];
  for (const name of new Set(results.flatMap((r) => [...r.keys()]))) {
    const list = results.flatMap((r) => r.get(name) ?? []);
    const sums = new Set<number>(list);
    for (let i = 0; i < list.length; i++) for (let j = i, sum = 0; j < list.length; j++) {
      sums.add((sum += list[j]));
      averages.push(sum / (j - i + 1));
    }
    // Only a total is also divided by days, receipts or pieces.
    if (name === "totalAmount") averages.push(...[...sums].flatMap((x) => counts.map((c) => x / c)));
    const apart = name === "totalAmount" ? [...sums, ...given] : list;
    for (const x of apart) for (const y of apart) allowed.push(Math.abs(x - y));
    allowed.push(...sums);
  }

  const near = (list: number[], n: Found, slack: number) => list.some((x) => Math.abs(x - n.value) <= Math.max(n.tolerance, slack));
  // An average is rarely round: "Rp 1.147.000 per hari" for 1,147,067 is fine.
  const amounts = numbersIn(answer).filter((n) => n.money && !n.percent && n.value >= 1000);
  const known = (n: Found) => near(allowed, n, 1) || near(averages, n, n.value % 1000 === 0 ? 500 : 1);
  const shown = amounts.filter(known).map((n) => n.value);
  let unknown = amounts.filter((n) => !known(n));
  // Arithmetic in steps: an amount may also follow from two sound amounts the
  // answer itself shows, so a reader can check it. Repeat until nothing changes.
  for (let before = -1; before !== unknown.length; ) {
    before = unknown.length;
    unknown = unknown.filter((n) => {
      const follows = shown.some((x, i) => shown.some((y, j) => i !== j && near([x + y, Math.abs(x - y)], n, 1)));
      if (follows) shown.push(n.value);
      return !follows;
    });
  }
  return unknown.map((n) => n.text);
}

// The same for "3 nota" and "2 toko": only counts the tool gave (or a
// difference of two) may be stated. Found by reading answers: the assistant said
// "1 nota belum dibayar" while the tool only knew the unpaid total.
export function inventedCounts(answer: string, toolResults: unknown[], chat: string): string[] {
  const given = [
    ...toolResults.flatMap((r) => numbersOf((r as { receipts?: unknown } | null)?.receipts)),
    ...numbersIn(chat).map((n) => n.value),
  ];
  const allowed = new Set([...given, ...given.flatMap((a) => given.map((b) => Math.abs(a - b)))]);
  return [...answer.replace(/\*\*/g, "").matchAll(/(?<![\d.,])(\d{1,4}) (?:lembar )?(nota|toko)\b/gi)]
    .filter((m) => !allowed.has(Number(m[1])))
    .map((m) => m[0]);
}

export type Step = { tool: string; input: unknown; ok: boolean };
export type Check = { name: "numbers" | "mentions" | "periods" | "grounded" | "finished" | "judge"; pass: boolean; note?: string };

const periodOf = (input: unknown) => {
  const { year, month } = (input ?? {}) as { year?: number; month?: number };
  return month ? `${year}-${month}` : `${year}`;
};

export function gradeByCode(
  expected: { numbers?: number[]; mentions?: string[][]; periods?: string[] },
  run: { answer: string; steps: Step[]; toolResults: unknown[]; stopReason: string; chat: string },
): Check[] {
  const checks: Check[] = [{ name: "finished", pass: run.stopReason === "end_turn", note: run.stopReason }];
  const found = numbersIn(run.answer);
  if (expected.numbers) {
    const missing = expected.numbers.filter((n) => !isIn(n, found));
    checks.push({ name: "numbers", pass: missing.length === 0, note: missing.map((n) => `missing ${Math.round(n * 10) / 10}`).join(", ") });
  }
  if (expected.mentions) {
    const text = run.answer.toLowerCase();
    const missing = expected.mentions.filter((group) => !group.some((w) => text.includes(w.toLowerCase())));
    checks.push({ name: "mentions", pass: missing.length === 0, note: missing.map((g) => `none of: ${g.slice(0, 3).join(" / ")}`).join(", ") });
  }
  if (expected.periods) {
    const asked = new Set(run.steps.map((s) => periodOf(s.input)));
    // A year's summary also lists its months; "numbers" checks the figures.
    const missing = expected.periods.filter((p) => !asked.has(p) && !asked.has(p.split("-")[0]));
    checks.push({ name: "periods", pass: missing.length === 0, note: missing.length ? `never looked up ${missing.join(", ")}` : "" });
  }
  const invented = [...inventedAmounts(run.answer, run.toolResults, run.chat), ...inventedCounts(run.answer, run.toolResults, run.chat)];
  checks.push({ name: "grounded", pass: invented.length === 0, note: invented.join(", ") });
  return checks;
}
