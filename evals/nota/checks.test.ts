// Would the checks notice if the AI misread something? The AI rarely does on
// the made-up photos, so perfect readings are damaged on purpose, one value at a
// time ("mutation testing"). No AI is called.
import { describe, expect, it } from "vitest";
import { draftFromPhoto, type PhotoCatalog } from "@/lib/nota-photo/check";
import type { NotaReading, ReadLine } from "@/lib/nota-photo/reading";
import { gradeDraft } from "./grade";
import { FLAVORS, notas, PRICES, SHOPS, SIZES, TODAY } from "./notas";

const catalog: PhotoCatalog = { flavors: FLAVORS.map((name) => ({ id: name, name })), sizes: SIZES, customers: SHOPS, priceOf: (_f, s) => PRICES[s] ?? 0, today: TODAY };
const complete = notas.filter((n) => n.answer?.payment && !n.mustWarn);

const perfect = (n: (typeof notas)[number]): NotaReading => {
  const a = n.answer!;
  const [year, month, day] = a.date.split("-").map(Number);
  const lines = a.lines.map(([flavor, size, qty, unitPrice]): ReadLine => ({ written: `${qty} ${flavor} ${size}`, flavor, size, qty, unitPrice, amount: qty * unitPrice }));
  return { isNota: true, day, month, year, shop: a.shop, lines, total: lines.reduce((s, l) => s + l.amount!, 0), payment: a.payment, paid: a.paid ?? null };
};

// Every way to misread one digit: 1 for 7, 3 for 8, a dropped digit.
function misread(n: number): number[] {
  const s = String(n);
  const out = [...s].flatMap((d, i) => [...(({ 1: "7", 7: "1", 3: "8", 8: "3", 5: "6", 6: "0", 0: "6", 4: "9", 9: "4", 2: "7" }) as Record<string, string>)[d]].map((x) => Number(s.slice(0, i) + x + s.slice(i + 1))));
  if (s.length > 1) out.push(Number(s.slice(0, -1)));
  return out.filter((x) => x > 0 && x !== n);
}

function silentRate(damage: (l: ReadLine) => Partial<ReadLine>[]) {
  let silent = 0;
  let all = 0;
  for (const n of complete) {
    const good = perfect(n);
    good.lines.forEach((l, i) => {
      for (const bad of damage(l)) {
        all++;
        const lines = good.lines.map((x, j) => (i === j ? { ...x, ...bad } : x));
        if (gradeDraft(n, draftFromPhoto({ ...good, lines }, catalog)).silent.length) silent++;
      }
    });
  }
  return { silent, all };
}

describe("damaged readings", () => {
  it("starts from readings without any warning", () => {
    for (const n of complete) expect(gradeDraft(n, draftFromPhoto(perfect(n), catalog)).notes, n.id).toEqual([]);
  });
  it.each([
    ["quantity", (l: ReadLine) => misread(l.qty!).map((qty) => ({ qty }))],
    ["price", (l: ReadLine) => misread(l.unitPrice!).map((unitPrice) => ({ unitPrice }))],
    ["size", (l: ReadLine) => Object.keys(PRICES).filter((s) => s !== l.size).map((size) => ({ size }))],
    ["quantity and amount", (l: ReadLine) => misread(l.qty!).map((qty) => ({ qty, amount: qty * l.unitPrice! }))],
  ])("always notices a misread %s", (_name, damage) => {
    const r = silentRate(damage);
    expect(r.all).toBeGreaterThan(50);
    expect(r.silent).toBe(0);
  });
  it("can't notice a misread flavor: all flavors cost the same, so the screen asks to compare it with the paper", () => {
    const r = silentRate((l) => FLAVORS.filter((f) => f !== l.flavor).map((flavor) => ({ flavor })));
    expect(r.silent / r.all).toBeGreaterThan(0.9);
  });
});
