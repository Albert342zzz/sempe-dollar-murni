// From what the AI read to a draft nota, with a warning wherever the paper and
// the numbers don't agree. Pure and client-safe; tested in check.test.ts.
//
// The model isn't asked how sure it is: models are often sure and wrong. A nota
// has its own proof instead. quantity x price must give the line's amount, the
// amounts must give the total, and prices are known from the price list.

import { cleanCustomerName, customerKey } from "@/lib/customer-key";
import { itemKey, rupiahText, type DraftItems, type PayMode } from "@/lib/nota";
import type { PhotoDraftCopy } from "@/lib/nota-photo/outcome";
import type { NotaReading } from "@/lib/nota-photo/reading";

// total: the paper's total differs. The form shows that one live instead, so it
// disappears once the admin has corrected the line.
export type PhotoWarning = { about: "items" | "date" | "shop" | "payment"; text: string; total?: true };

// What the form keeps showing next to a draft that came from a photo.
export type PhotoNotes = {
  paperTotal: number | null;
  warnings: PhotoWarning[];
  rowWarnings: Record<string, string>;
  // For measuring: which AI call this was, and the draft before the admin touched it.
  call?: { id: string; draft: PhotoDraftCopy };
};

export type PhotoDraft = PhotoNotes & {
  date: string;
  customer: string;
  items: DraftItems;
  payMode: PayMode;
  paidText: string;
};

export type PhotoCatalog = {
  flavors: { id: string; name: string }[];
  sizes: string[];
  customers: string[];
  priceOf: (flavorId: string, size: string, shop: string) => number;
  today: string; // yyyy-mm-dd: the default date, and the last one allowed
};

const OLD_DAYS = 60;

// ---- date -------------------------------------------------------------------
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};

// Without a year: the latest such day that isn't in the future.
export function photoDate(r: Pick<NotaReading, "day" | "month" | "year">, today: string): { date: string; warning?: string } {
  const thisYear = Number(today.slice(0, 4));
  const { day, month } = r;
  if (!day || !month) return { date: today, warning: "Tanggal tidak terbaca, jadi dipakai tanggal hari ini." };
  let date: string | null;
  if (r.year === null) {
    date = iso(thisYear, month, day);
    if (date && date > today) date = iso(thisYear - 1, month, day);
  } else date = iso(r.year < 100 ? 2000 + r.year : r.year, month, day);
  if (!date) return { date: today, warning: `Tanggal ${day}/${month} tidak ada di kalender, jadi dipakai tanggal hari ini.` };
  if (date > today) return { date: today, warning: "Tanggal di kertas belum terjadi, jadi dipakai tanggal hari ini." };
  if (Date.parse(today) - Date.parse(date) > OLD_DAYS * 86_400_000) return { date, warning: "Tanggalnya sudah lama. Cek lagi hari, bulan dan tahunnya." };
  return { date };
}

// ---- shop -------------------------------------------------------------------
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// "Tk. Mawar", "Toko Mawar" and "mawar" are compared as "mawar".
const bareName = (s: string) =>
  customerKey(s)
    .replace(/[^\p{L}\d\s]/gu, " ")
    .replace(/^\s*(toko|tk|warung|wr|kios|yth|kepada)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

// "Pak", "Bpk." and "P." are the same title; "Pak Sri" and "Bu Sri" are not the
// same person.
const TITLES: Record<string, string> = {
  p: "pak", pk: "pak", pak: "pak", bpk: "pak", bapak: "pak", b: "bu", bu: "bu", ibu: "bu",
  rm: "romo", romo: "romo", sr: "suster", suster: "suster", h: "haji", haji: "haji", hj: "hajah", hajah: "hajah",
  mas: "mas", mbak: "mbak", mbah: "mbah", ko: "ko", koh: "ko", ci: "ci", cik: "ci", om: "om", tante: "tante",
};
const TITLE_NAMES = new Set(Object.values(TITLES));
const isTitle = (word: string) => TITLE_NAMES.has(word);
const wordsOf = (s: string) => bareName(s).split(" ").filter(Boolean).map((w) => TITLES[w] ?? w);

// "Mawar - Bu Ani", "Mawar (Bu Ani)" and "Mawar Bu Ani": from "bu" on, the
// words say whose shop it is (or where). Empty when the name doesn't say.
function ownerWords(name: string): string[] {
  const all = wordsOf(name);
  const cut = name.search(/\s[-–—]\s|[(,/]/);
  const afterCut = cut > 0 ? wordsOf(name.slice(0, cut)).length : all.length;
  const title = all.findIndex((w, i) => isTitle(w) && i < all.length - 1);
  return all.slice(Math.min(afterCut, title < 0 ? all.length : title));
}

// Two shops can share a name and differ in the owner, each with its own debts.
// SAME: nothing written speaks against this owner. PART: the owner is missing or
// incomplete on paper. OTHER: somebody else is written there.
function ownerMatch(written: string, shop: string): "SAME" | "PART" | "OTHER" {
  const words = wordsOf(written);
  const known = wordsOf(shop);
  const owner = ownerWords(shop);
  const names = (list: string[]) => (list.some((w) => !isTitle(w)) ? list.filter((w) => !isTitle(w)) : list);
  if (!owner.length) return names(ownerWords(written)).every((w) => known.includes(w)) ? "SAME" : "OTHER";
  const titles = owner.filter(isTitle);
  const clash = titles.length > 0 && words.some((w) => isTitle(w) && !titles.includes(w));
  if (!clash && names(owner).every((w) => words.includes(w))) return "SAME";
  return words.every((w) => known.includes(w)) ? "PART" : "OTHER";
}

// The known shop meant by a handwritten name. Two candidates equally close, or
// another owner: none, because picking one would put the debt on the wrong shop.
export function matchShop(written: string, customers: string[]): string | null {
  const exact = customers.find((c) => customerKey(c) === customerKey(written));
  if (exact) return exact;
  const w = bareName(written);
  if (!w) return null;
  const possible = customers.map((name) => ({ name, owner: ownerMatch(written, name) })).filter((c) => c.owner !== "OTHER");
  const near = possible
    .filter((c) => c.owner === "SAME")
    .map(({ name }) => ({ name, d: distance(w, bareName(name)), length: Math.max(w.length, bareName(name).length) }))
    .filter((c) => c.d <= Math.floor(c.length * 0.25))
    .sort((a, b) => a.d - b.d);
  if (near.length) return near.length === 1 || near[0].d < near[1].d ? near[0].name : null;
  // A shortened name: every written word belongs to exactly one known shop.
  const words = wordsOf(written);
  const short = words.join("").length >= 4 ? possible.filter((c) => words.every((x) => wordsOf(c.name).includes(x))) : [];
  return short.length === 1 ? short[0].name : null;
}

// Shops to check when none was picked: the same name with another owner, or
// several that fit what is written.
export function similarShops(written: string, customers: string[], max = 3): string[] {
  const words = wordsOf(written);
  if (words.join("").length < 4) return [];
  return customers
    .filter((c) => {
      const all = wordsOf(c);
      const shop = all.slice(0, all.length - ownerWords(c).length);
      return words.every((w) => all.includes(w)) || (shop.length > 0 && shop.every((w) => words.includes(w)));
    })
    .slice(0, max);
}

// ---- products ---------------------------------------------------------------
// The model sometimes copies "5 Wijen 350gr" and still leaves the size empty.
// The one name from the list that is literally in the copied line; two: none.
export function namedIn(written: string, names: string[]): string | null {
  const plain = (s: string) => ` ${s.toLowerCase().replace(/(\d)\s+(?=(gr|kg)\b)/g, "$1").replace(/[^\p{L}\d]+/gu, " ").trim()} `;
  const line = plain(written);
  const found = names.filter((n) => line.includes(plain(n)));
  return found.length === 1 ? found[0] : null;
}

// ---- the whole nota ---------------------------------------------------------
const positive = (n: number | null) => (n !== null && n > 0 ? n : null);

export function draftFromPhoto(r: NotaReading, catalog: PhotoCatalog): PhotoDraft {
  const warnings: PhotoWarning[] = [];
  const rowWarnings: Record<string, string> = {};
  const warn = (about: PhotoWarning["about"], text: string) => warnings.push({ about, text });

  const when = photoDate(r, catalog.today);
  if (when.warning) warn("date", when.warning);

  const written = cleanCustomerName(r.shop ?? "");
  const known = written ? matchShop(written, catalog.customers) : null;
  const customer = known ?? written;
  if (!written) warn("shop", "Nama toko tidak terbaca.");
  else if (!known) {
    const similar = similarShops(written, catalog.customers);
    warn("shop", similar.length ? `"${written}" belum pasti toko yang mana. Yang mirip di daftar: ${similar.join(", ")}. Cek dulu tokonya.` : `Toko "${written}" belum ada di daftar toko. Cek tulisannya.`);
  }
  else if (bareName(known) !== bareName(written)) warn("shop", `Di kertas terbaca "${written}", dicocokkan dengan ${known}.`);

  const items: DraftItems = {};
  let sum = 0;
  let proven = r.lines.length > 0; // every line has an amount that fits
  for (const line of r.lines) {
    const flavorName = line.flavor ?? namedIn(line.written, catalog.flavors.map((f) => f.name));
    const flavor = catalog.flavors.find((f) => f.name === flavorName);
    const sizeName = line.size ?? namedIn(line.written, catalog.sizes);
    const size = sizeName && catalog.sizes.includes(sizeName) ? sizeName : null;
    let amount = positive(line.amount);
    let qty = positive(line.qty);
    let price = positive(line.unitPrice);
    if (!flavor || !size) {
      warn("items", `"${line.written.trim().slice(0, 80)}" tidak dikenali. Tambahkan sendiri kalau perlu.`);
      proven = false;
      continue;
    }
    const key = itemKey(flavor.id, size);
    const list = catalog.priceOf(flavor.id, size, customer);
    const notes: string[] = [];
    if (!line.flavor || !line.size) notes.push(`${line.flavor ? "Ukurannya" : "Rasanya"} kurang jelas. Cek di kertas.`);
    // One price only, and it is the list price: that is the price of one, not of
    // the whole line ("12 Keju 250gr 15.000").
    if (price === null && amount && qty !== 1 && amount === list) [price, amount] = [amount, null];
    if (price === null && qty && amount && amount % qty === 0) price = amount / qty;
    if (qty === null) {
      const from = amount && price && amount % price === 0 ? amount / price : null;
      notes.push(from ? "Jumlah barang tidak terbaca, dihitung dari harganya." : "Jumlah barang tidak terbaca.");
      qty = from;
    }
    if (price === null) {
      notes.push(list ? "Harga tidak terbaca, dipakai dari daftar harga." : "Harga tidak terbaca.");
      price = list || null;
    } else if (list && price !== list) notes.push(`Harga di daftar ${rupiahText(list)}, di kertas ${rupiahText(price)}.`);
    if (qty && price && amount && qty * price !== amount) notes.push(`Di kertas ${qty} × ${rupiahText(price)} = ${rupiahText(amount)}, seharusnya ${rupiahText(qty * price)}.`);
    if (!qty || !price || !amount || qty * price !== amount) proven = false;

    const old = items[key];
    if (old) {
      if (price !== null && old.price !== String(price)) notes.push("Tertulis dua kali dengan harga berbeda.");
      items[key] = { ...old, qty: String((Number(old.qty) || 0) + (qty ?? 0)) };
      sum += (qty ?? 0) * (Number(old.price) || 0);
    } else {
      items[key] = { qty: String(qty ?? ""), price: String(price ?? ""), touched: price !== null && price !== list };
      sum += (qty ?? 0) * (price ?? 0);
    }
    if (notes.length) rowWarnings[key] = [rowWarnings[key], ...notes].filter(Boolean).join(" ");
  }
  if (!r.lines.length) warn("items", "Tidak ada barang yang terbaca.");

  const total = positive(r.total);
  if (total !== null && total !== sum) warnings.push({ about: "items", total: true, text: `Total di kertas ${rupiahText(total)}, di sini ${rupiahText(sum)}. Cari baris yang berbeda.` });
  // Nothing on the paper to check the numbers against.
  if (total === null && !proven && r.lines.length) warn("items", "Total tidak tertulis, jadi jumlahnya tidak bisa dicocokkan. Cek tiap baris.");

  let payMode: PayMode = r.payment ?? "LUNAS";
  let paidText = "";
  if (r.payment === null) warn("payment", "Tidak tertulis lunas atau belum. Pilih cara bayarnya.");
  if (payMode === "SEBAGIAN") {
    const paid = positive(r.paid);
    if (paid === null) warn("payment", "Yang sudah dibayar tidak terbaca.");
    else if (paid >= sum) {
      payMode = "LUNAS";
      warn("payment", `Terbaca sudah dibayar ${rupiahText(paid)}, sama atau lebih dari totalnya.`);
    } else paidText = String(paid);
  }
  return { date: when.date, customer, items, payMode, paidText, paperTotal: total, warnings, rowWarnings };
}
