// Fake data for the demo deployment. Pure and deterministic: the same `now`
// always produces the same data, so it can be unit-tested and the nightly
// reset always lands in the same shape (dates move along with today).
//
// Every name, phone number, e-mail, supplier and figure here is invented.

import { flavors, sizes, priceBySize } from "@/lib/flavors";
import { todayWib, type Movement, type MovementType } from "@/lib/materials";
import { aggregate, type ParsedRecord, type ParsedReceipt } from "@/lib/sales-parser";
import { templateInsight } from "@/lib/sales-insight";
import { DEMO_ADMIN_EMAIL } from "./guard";

// ---------------------------------------------------------------- helpers

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const between = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);
const pick = <T,>(rng: Rng, items: readonly T[]) => items[Math.floor(rng() * items.length)];
const round3 = (n: number) => Math.round(n * 1000) / 1000;

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// A moment on a WIB calendar day, as a real Date.
function wibMoment(iso: string, hour: number, minute = 0): Date {
  return new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), hour - 7, minute));
}

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

// ---------------------------------------------------------------- shapes

export type DemoSalesReport = {
  filename: string;
  uploadedAt: Date;
  periodMonth: number;
  periodYear: number;
  totalAmount: number;
  totalQty: number;
  validRows: number;
  aiSummary: string;
  records: ParsedRecord[];
  receipts: ParsedReceipt[];
};

export type DemoOrder = {
  customerName: string;
  phone: string;
  userId: string | null;
  status: "BARU" | "DIPROSES" | "SELESAI" | "DIBATALKAN";
  createdAt: Date;
  items: { flavorId: string; sizeLabel: string; qty: number; price: number }[];
  total: number;
};

export type DemoMovement = Omit<Movement, "id" | "type"> & { type: MovementType };

export type DemoMaterial = {
  name: string;
  category: "BAHAN" | "KEMASAN";
  unit: string;
  minStock: number;
  pieceGrams?: number; // see inStockUnit
  movements: DemoMovement[];
};

export type DemoRecipe = {
  flavorId: string;
  yieldKg: number;
  otherCost: number;
  items: { material: string; qty: number; unit: string }[];
};

export type DemoData = {
  salesReports: DemoSalesReport[];
  orders: DemoOrder[];
  users: { userId: string; email: string; nickname: string; phone: string; role: "USER" | "ADMIN"; createdAt: Date }[];
  invites: { email: string; role: "USER" | "ADMIN" }[];
  materials: DemoMaterial[];
  recipes: DemoRecipe[];
  packaging: { sizeLabel: string; material: string; qty: number; unit: string }[];
  events: { type: string; path: string | null; meta: Record<string, string>; createdAt: Date }[];
  faqs: { question: string; answer: string }[];
  outlets: { name: string; address: string }[];
};

// ---------------------------------------------------------------- sales

// Share of units sold. Wijen (the best seller) leads.
const FLAVOR_SHARE: Record<string, number> = {
  wijen: 0.24, keju: 0.13, cokelat: 0.12, pisang: 0.1, durian: 0.08,
  cocopandan: 0.07, brownies: 0.07, kopi: 0.07, cappuccino: 0.06, mocha: 0.06,
};
const SIZE_SHARE: Record<string, number> = {
  "150gr": 0.17, "230gr": 0.14, "250gr": 0.2, "350gr": 0.15, "500gr": 0.14,
  "700gr": 0.09, "3kg (karton)": 0.06, "3kg (kaleng)": 0.05,
};
// Lebaran and year-end bumps (index = month - 1).
const SEASON = [0.9, 1.6, 2.2, 1.1, 0.85, 0.85, 0.9, 0.95, 0.9, 1.0, 1.05, 1.4];
const BASE_MONTHLY_QTY = 1500;

function buildSales(rng: Rng, today: string): DemoSalesReport[] {
  const reports: DemoSalesReport[] = [];
  let year = +today.slice(0, 4);
  let month = +today.slice(5, 7) - 1; // last full month
  if (month === 0) { month = 12; year--; }

  // Walk back 12 months, then emit oldest first.
  const periods: { y: number; m: number }[] = [];
  for (let i = 0; i < 12; i++) {
    periods.unshift({ y: year, m: month });
    month--;
    if (month === 0) { month = 12; year--; }
  }

  periods.forEach(({ y, m }, i) => {
    const growth = 1 + i * 0.015;
    const target = BASE_MONTHLY_QTY * SEASON[m - 1] * growth;
    const records: ParsedRecord[] = [];
    for (const f of flavors) {
      for (const size of sizes) {
        const qty = Math.round(target * FLAVOR_SHARE[f.id] * SIZE_SHARE[size] * between(rng, 0.7, 1.3));
        if (qty <= 0) continue;
        const unitPrice = priceBySize[size];
        records.push({ flavor: f.name, size, qty, unitPrice, amount: qty * unitPrice });
      }
    }
    const agg = aggregate(records, 0);
    const label = `${MONTHS[m - 1]} ${y}`;
    const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    reports.push({
      filename: `contoh-penjualan-${y}-${String(m).padStart(2, "0")}.xlsx`,
      uploadedAt: wibMoment(`${nextMonth}-03`, 9, 30),
      periodMonth: m,
      periodYear: y,
      totalAmount: agg.totalAmount,
      totalQty: agg.totalQty,
      validRows: agg.validRows,
      aiSummary: templateInsight(agg, label),
      // One monthly order per shop, on the 1st like sales without a date, so
      // the stock and cash of the demo stay as they were.
      records: records.map((r, k) => ({ ...r, receipt: SHOP_SHARE[(k * 7 + m * 3) % SHOP_SHARE.length] })),
      receipts: SHOPS.map((customer) => ({ date: `${y}-${String(m).padStart(2, "0")}-01`, customer })),
    });
  });

  // The month in progress, entered on the web nota by nota (like the real owner
  // will): a few receipts from fictional shops for every day before today.
  const day = +today.slice(8, 10);
  if (day > 1) {
    const y = +today.slice(0, 4);
    const m = +today.slice(5, 7);
    const flavorWeights = flavors.map((f) => FLAVOR_SHARE[f.id]);
    const sizeWeights = sizes.map((s) => SIZE_SHARE[s]);
    const records: ParsedRecord[] = [];
    const receipts: ParsedReceipt[] = [];
    for (let d = 1; d < day; d++) {
      const date = `${today.slice(0, 8)}${String(d).padStart(2, "0")}`;
      const count = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < count; k++) {
        receipts.push({ date, customer: pick(rng, SHOPS) });
        const lines = 1 + Math.floor(rng() * 4);
        const taken = new Set<string>();
        for (let i = 0; i < lines; i++) {
          const f = weighted(rng, flavors, flavorWeights);
          const size = weighted(rng, sizes, sizeWeights);
          if (taken.has(`${f.id}|${size}`)) continue;
          taken.add(`${f.id}|${size}`);
          const qty = size.startsWith("3kg") ? 1 + Math.floor(rng() * 3) : 5 + Math.floor(rng() * 20);
          const unitPrice = priceBySize[size];
          records.push({ flavor: f.name, size, qty, unitPrice, amount: qty * unitPrice, receipt: receipts.length - 1 });
        }
      }
    }
    const agg = aggregate(records, 0);
    reports.push({
      filename: "Input web",
      uploadedAt: wibMoment(today, 8),
      periodMonth: m,
      periodYear: y,
      totalAmount: agg.totalAmount,
      totalQty: agg.totalQty,
      validRows: agg.validRows,
      aiSummary: templateInsight(agg, `${MONTHS[m - 1]} ${y}`),
      records,
      receipts,
    });
  }
  return reports;
}

const SHOPS = [
  "Toko Contoh Makmur", "Warung Contoh Bu Sri", "Oleh-oleh Contoh Jaya", "Toko Contoh Sentosa",
  "Kios Contoh Pasar", "Reseller Contoh Andi", "Toko Contoh Berkah", "Minimarket Contoh",
];

// Which shop (index in SHOPS) buys: some much more than others.
const SHOP_SHARE = [0, 3, 2, 0, 6, 1, 0, 4, 2, 5, 0, 3, 7, 2, 1, 6, 0];

// ---------------------------------------------------------------- people

const FIRST = ["Andi", "Budi", "Citra", "Dewi", "Eko", "Fitri", "Gilang", "Hana", "Indra", "Joko", "Kartika", "Lestari", "Maya", "Nanda", "Putri", "Rizki", "Sari", "Taufik", "Wulan", "Yusuf"];
const LAST = ["Santoso", "Wijaya", "Lestari", "Pratama", "Hidayat", "Kusuma", "Saputra", "Rahmawati", "Nugroho", "Permata"];

function buildUsers(today: string) {
  const users: DemoData["users"] = [
    { userId: "demo-admin", email: DEMO_ADMIN_EMAIL, nickname: "Admin Demo", phone: "081200000001", role: "ADMIN", createdAt: wibMoment(addDays(today, -120), 10) },
  ];
  const names = ["Citra", "Eko", "Hana", "Rizki", "Wulan", "Taufik"];
  names.forEach((n, i) => {
    users.push({
      userId: `demo-user-${i + 1}`,
      email: `${n.toLowerCase()}@example.com`,
      nickname: n,
      phone: `0812000000${String(i + 10).padStart(2, "0")}`,
      role: "USER",
      createdAt: wibMoment(addDays(today, -100 + i * 12), 14),
    });
  });
  return users;
}

function buildOrders(rng: Rng, today: string, users: DemoData["users"]): DemoOrder[] {
  const shopperSizes = sizes.filter((s) => !s.startsWith("3kg"));
  const orders: DemoOrder[] = [];
  for (let i = 0; i < 32; i++) {
    const age = Math.floor(between(rng, 0, 45));
    const day = addDays(today, -age);
    const member = rng() < 0.35 ? pick(rng, users.slice(1)) : null;
    const name = member ? member.nickname : `${pick(rng, FIRST)} ${pick(rng, LAST)}`;
    const phone = member ? member.phone : `0812000${String(100 + i * 7).padStart(5, "0")}`;

    const items: DemoOrder["items"] = [];
    const lines = 1 + Math.floor(rng() * 3);
    for (let j = 0; j < lines; j++) {
      const f = pick(rng, flavors);
      const size = rng() < 0.08 ? "3kg (karton)" : pick(rng, shopperSizes);
      if (items.some((it) => it.flavorId === f.id && it.sizeLabel === size)) continue;
      items.push({ flavorId: f.id, sizeLabel: size, qty: 1 + Math.floor(rng() * 5), price: priceBySize[size] });
    }

    let status: DemoOrder["status"];
    if (age <= 1) status = "BARU";
    else if (age <= 5) status = rng() < 0.6 ? "DIPROSES" : "SELESAI";
    else status = rng() < 0.1 ? "DIBATALKAN" : "SELESAI";

    orders.push({
      customerName: name,
      phone,
      userId: member?.userId ?? null,
      status,
      createdAt: wibMoment(day, 8 + Math.floor(rng() * 12), Math.floor(rng() * 60)),
      items,
      total: items.reduce((s, it) => s + it.qty * it.price, 0),
    });
  }
  return orders.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

// ---------------------------------------------------------------- materials

type MaterialSpec = {
  name: string;
  category: "BAHAN" | "KEMASAN";
  unit: string;
  price: number; // per unit
  weekly: number; // typical weekly use
  brand: string;
  supplier: string;
  plan?: "low" | "out"; // low = skip the latest purchase; out = never restocked
  whole?: boolean; // counted in whole units
  pieceGrams?: number;
};

const SUP_BAHAN = "Toko Bahan Kue Sumber Rejeki (contoh)";
const SUP_GROSIR = "UD Makmur Jaya (contoh)";
const SUP_KEMAS = "Grosir Kemasan Temanggung (contoh)";

const MATERIALS: MaterialSpec[] = [
  { name: "Tepung Tapioka", category: "BAHAN", unit: "kg", price: 12500, weekly: 60, brand: "Cap Gunung", supplier: SUP_GROSIR },
  { name: "Tepung Terigu", category: "BAHAN", unit: "kg", price: 11000, weekly: 25, brand: "Cap Bintang", supplier: SUP_GROSIR },
  { name: "Telur Ayam", category: "BAHAN", unit: "kg", price: 28000, weekly: 15, brand: "Peternak lokal", supplier: SUP_BAHAN },
  { name: "Gula Pasir", category: "BAHAN", unit: "kg", price: 17000, weekly: 10, brand: "Cap Tebu", supplier: SUP_GROSIR },
  { name: "Minyak Goreng", category: "BAHAN", unit: "liter", price: 17500, weekly: 30, brand: "Cap Sawit", supplier: SUP_GROSIR },
  { name: "Mentega", category: "BAHAN", unit: "kg", price: 38000, weekly: 5, brand: "Cap Sapi", supplier: SUP_BAHAN },
  { name: "Wijen Putih", category: "BAHAN", unit: "kg", price: 45000, weekly: 4, brand: "Curah", supplier: SUP_BAHAN, plan: "low" },
  { name: "Keju Bubuk", category: "BAHAN", unit: "kg", price: 120000, weekly: 1.5, brand: "Cap Keju Emas", supplier: SUP_BAHAN },
  { name: "Cokelat Bubuk", category: "BAHAN", unit: "kg", price: 85000, weekly: 2.5, brand: "Cap Kakao", supplier: SUP_BAHAN },
  { name: "Kopi Bubuk", category: "BAHAN", unit: "kg", price: 90000, weekly: 1.5, brand: "Kopi Temanggung", supplier: SUP_BAHAN, plan: "low" },
  { name: "Perisa Pisang", category: "BAHAN", unit: "ml", price: 300, weekly: 150, brand: "Cap Aroma", supplier: SUP_BAHAN, whole: true },
  { name: "Perisa Durian", category: "BAHAN", unit: "ml", price: 350, weekly: 120, brand: "Cap Aroma", supplier: SUP_BAHAN, whole: true },
  { name: "Perisa Cocopandan", category: "BAHAN", unit: "ml", price: 300, weekly: 100, brand: "Cap Aroma", supplier: SUP_BAHAN, whole: true },
  { name: "Pouch Kecil", category: "KEMASAN", unit: "pcs", price: 600, weekly: 900, brand: "Standing pouch 14x22", supplier: SUP_KEMAS, whole: true },
  { name: "Pouch Besar", category: "KEMASAN", unit: "pcs", price: 900, weekly: 300, brand: "Standing pouch 18x28", supplier: SUP_KEMAS, whole: true, plan: "low" },
  { name: "Label Stiker", category: "KEMASAN", unit: "pcs", price: 150, weekly: 1250, brand: "Cetak sendiri", supplier: SUP_KEMAS, whole: true },
  { name: "Plastik Inner 3kg", category: "KEMASAN", unit: "pcs", price: 1500, weekly: 12, brand: "PE 40x60", supplier: SUP_KEMAS, whole: true },
  { name: "Karton 3kg", category: "KEMASAN", unit: "pcs", price: 5000, weekly: 7, brand: "Karton cokelat", supplier: SUP_KEMAS, whole: true },
  { name: "Kaleng 3kg", category: "KEMASAN", unit: "pcs", price: 15000, weekly: 5, brand: "Kaleng kerupuk", supplier: SUP_KEMAS, whole: true, plan: "out" },
  // Bought and counted per piece, but the recipe says kg.
  { name: "Kelapa", category: "BAHAN", unit: "pcs", price: 9000, weekly: 20, brand: "Pasar Temanggung", supplier: SUP_BAHAN, whole: true, pieceGrams: 400 },
];

const OPENING_DAY = -90;
const PURCHASE_DAYS = [-84, -54, -24];

function buildMaterial(rng: Rng, today: string, spec: MaterialSpec): DemoMaterial {
  const q = (n: number) => (spec.whole ? Math.round(n) : round3(n));
  const movements: DemoMovement[] = [];
  let stock = 0;

  const base = { brand: null, supplier: null, note: null } as const;

  const opening = q(spec.weekly * (spec.plan === "out" ? 1.6 : 6));
  movements.push({ ...base, type: "OPNAME", date: addDays(today, OPENING_DAY), qty: opening, totalPrice: Math.round(opening * spec.price), note: "Stok awal" });
  stock = opening;

  const purchases = spec.plan === "out" ? [] : spec.plan === "low" ? PURCHASE_DAYS.slice(0, 2) : PURCHASE_DAYS;

  for (let day = OPENING_DAY + 2; day <= -1; day++) {
    if (purchases.includes(day)) {
      const qty = q(spec.weekly * between(rng, 4.2, 4.8));
      const price = Math.round(qty * spec.price * between(rng, 0.95, 1.05));
      movements.push({ type: "BELI", date: addDays(today, day), qty, totalPrice: price, brand: spec.brand, supplier: spec.supplier, note: null });
      stock = round3(stock + qty);
    }
    // Weekly usage, recorded on the same weekday.
    if ((day - OPENING_DAY) % 7 === 0 && stock > 0) {
      const qty = Math.min(stock, q(spec.weekly * between(rng, 0.85, 1.15)));
      if (qty > 0) {
        movements.push({ ...base, type: "PAKAI", date: addDays(today, day), qty, totalPrice: null, note: "Produksi mingguan" });
        stock = round3(stock - qty);
      }
    }
  }

  if (spec.name === "Telur Ayam") {
    const qty = Math.min(stock, 2);
    movements.push({ ...base, type: "RUSAK", date: addDays(today, -20), qty, totalPrice: null, note: "Pecah saat pengiriman" });
    stock = round3(stock - qty);
  }
  if (spec.name === "Tepung Tapioka") {
    // Monthly stock count found a little less than the books said.
    const counted = Math.max(0, round3(stock - 1.5));
    movements.push({ ...base, type: "OPNAME", date: addDays(today, 0), qty: counted, totalPrice: null, note: "Stok opname bulanan" });
    stock = counted;
  }

  // Thresholds tuned so the list shows a mix of Aman / Menipis / Habis.
  const minStock = spec.plan ? Math.max(q(stock * 1.4), q(spec.weekly * 2)) : q(spec.weekly * 1.5);
  return { name: spec.name, category: spec.category, unit: spec.unit, minStock, pieceGrams: spec.pieceGrams, movements };
}

// ---------------------------------------------------------------- recipes

const BASE_RECIPE = [
  { material: "Tepung Tapioka", qty: 6, unit: "kg" },
  { material: "Tepung Terigu", qty: 2.5, unit: "kg" },
  { material: "Telur Ayam", qty: 1.5, unit: "kg" },
  { material: "Gula Pasir", qty: 1, unit: "kg" },
  { material: "Minyak Goreng", qty: 3, unit: "liter" },
  { material: "Mentega", qty: 500, unit: "gram" },
];

const FLAVOR_EXTRAS: Record<string, { material: string; qty: number; unit: string }[]> = {
  wijen: [{ material: "Wijen Putih", qty: 800, unit: "gram" }],
  pisang: [{ material: "Perisa Pisang", qty: 60, unit: "ml" }],
  keju: [{ material: "Keju Bubuk", qty: 600, unit: "gram" }],
  durian: [{ material: "Perisa Durian", qty: 60, unit: "ml" }],
  cocopandan: [{ material: "Perisa Cocopandan", qty: 50, unit: "ml" }, { material: "Kelapa", qty: 1.2, unit: "kg" }],
  cokelat: [{ material: "Cokelat Bubuk", qty: 700, unit: "gram" }],
  brownies: [{ material: "Cokelat Bubuk", qty: 900, unit: "gram" }],
  kopi: [{ material: "Kopi Bubuk", qty: 500, unit: "gram" }],
  cappuccino: [{ material: "Kopi Bubuk", qty: 400, unit: "gram" }, { material: "Cokelat Bubuk", qty: 100, unit: "gram" }],
  mocha: [{ material: "Kopi Bubuk", qty: 300, unit: "gram" }, { material: "Cokelat Bubuk", qty: 400, unit: "gram" }],
};

function buildRecipes(): DemoRecipe[] {
  return flavors.map((f) => ({
    flavorId: f.id,
    yieldKg: 10,
    otherCost: 0, // gas and wages are shared costs, see seed.ts
    items: [...BASE_RECIPE, ...(FLAVOR_EXTRAS[f.id] ?? [])],
  }));
}

function buildPackaging(): DemoData["packaging"] {
  const out: DemoData["packaging"] = [];
  for (const size of sizes) {
    const main =
      size === "3kg (kaleng)" ? "Kaleng 3kg"
      : size === "3kg (karton)" ? "Karton 3kg"
      : size === "500gr" || size === "700gr" ? "Pouch Besar"
      : "Pouch Kecil";
    out.push({ sizeLabel: size, material: main, qty: 1, unit: "pcs" });
    if (size.startsWith("3kg")) out.push({ sizeLabel: size, material: "Plastik Inner 3kg", qty: 1, unit: "pcs" });
    out.push({ sizeLabel: size, material: "Label Stiker", qty: 1, unit: "pcs" });
  }
  return out;
}

// ---------------------------------------------------------------- web events

const WA_SOURCES = ["product", "product_cta", "cart", "home", "contact_form", "footer"];
const WA_WEIGHT = [0.3, 0.25, 0.15, 0.15, 0.05, 0.1];

function weighted<T>(rng: Rng, items: T[], weights: number[]): T {
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function buildEvents(rng: Rng, today: string): DemoData["events"] {
  const events: DemoData["events"] = [];
  const flavorWeights = flavors.map((f) => FLAVOR_SHARE[f.id]);
  for (let age = 29; age >= 0; age--) {
    const day = addDays(today, -age);
    const weekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    const views = Math.round(between(rng, 14, 26) * (weekend ? 1.4 : 1));
    for (let i = 0; i < views; i++) {
      const f = weighted(rng, flavors, flavorWeights);
      events.push({ type: "product_view", path: `/products/${f.id}`, meta: { flavorName: f.name }, createdAt: wibMoment(day, 7 + Math.floor(rng() * 15), Math.floor(rng() * 60)) });
    }
    const clicks = Math.round(views * between(rng, 0.2, 0.35));
    for (let i = 0; i < clicks; i++) {
      const source = weighted(rng, WA_SOURCES, WA_WEIGHT);
      events.push({ type: "wa_click", path: source === "home" ? "/" : null, meta: { source }, createdAt: wibMoment(day, 7 + Math.floor(rng() * 15), Math.floor(rng() * 60)) });
    }
  }
  return events;
}

// ---------------------------------------------------------------- content

const FAQS = [
  { question: "Apakah ini data asli?", answer: "Bukan. Ini situs demo dengan data contoh yang direset setiap malam." },
  { question: "Berapa lama sempe tahan disimpan?", answer: "Sekitar 3 bulan dalam kemasan tertutup, jauh dari sinar matahari langsung." },
  { question: "Apakah bisa kirim ke luar kota?", answer: "Saat ini pesanan diutamakan untuk Temanggung dan sekitarnya. Dari luar kota, tanyakan dulu lewat WhatsApp." },
  { question: "Apakah tersedia ukuran besar untuk reseller?", answer: "Ada kemasan 3 kg dalam karton maupun kaleng." },
];

const OUTLETS = [
  { name: "Toko Oleh-oleh Contoh A", address: "Jl. Contoh No.1, Temanggung, Jawa Tengah" },
  { name: "Sentra UMKM Contoh B", address: "Jl. Contoh No.2, Magelang, Jawa Tengah" },
  { name: "Pusat Oleh-oleh Contoh C", address: "Jl. Contoh No.3, Semarang, Jawa Tengah" },
];

// ---------------------------------------------------------------- entry

export function buildDemoData(now = new Date()): DemoData {
  const rng = mulberry32(19860101);
  const today = todayWib(now);
  const users = buildUsers(today);
  return {
    salesReports: buildSales(rng, today),
    orders: buildOrders(rng, today, users),
    users,
    invites: [{ email: "calon.admin@example.com", role: "ADMIN" }],
    materials: MATERIALS.map((spec) => buildMaterial(rng, today, spec)),
    recipes: buildRecipes(),
    packaging: buildPackaging(),
    events: buildEvents(rng, today),
    faqs: FAQS,
    outlets: OUTLETS,
  };
}
