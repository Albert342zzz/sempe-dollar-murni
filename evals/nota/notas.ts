// The photo eval: made-up notas. Each one says what is written on the paper
// (make-photos.mts draws it) and what a careful admin would enter (the answer).
// Shops, prices and amounts are invented. "Today" is 15 December 2026.

import { FLAVOR_CODES, SIZE_CODES } from "@/lib/sales-codes";

export const TODAY = "2026-12-15";
export const FLAVORS = FLAVOR_CODES.map((f) => f.label);
export const PRICES: Record<string, number> = {
  "150gr": 10_000, "230gr": 13_000, "250gr": 15_000, "350gr": 22_000, "500gr": 30_000, "700gr": 40_000, "3kg (karton)": 150_000, "3kg (kaleng)": 175_000,
};
export const SIZES = [...Object.keys(PRICES), ...SIZE_CODES.map((s) => s.label).filter((s) => !PRICES[s])];
export const SHOPS = ["Toko Contoh Makmur", "Warung Contoh Bu Sri", "Oleh-oleh Contoh Jaya", "Toko Contoh Sentosa", "Kios Contoh Pasar", "Reseller Contoh Andi", "Toko Contoh Berkah", "Minimarket Contoh"];

export type Look = {
  font: "Ink Free" | "Segoe Print" | "Segoe Script" | "Bradley Hand ITC" | "Mistral" | "Freestyle Script" | "Lucida Handwriting" | "Comic Sans MS";
  ink?: "blue" | "black" | "red" | "pencil";
  paper?: "form" | "plain"; // a printed nota pad, or a sheet of paper
  tilt?: number; // degrees
  blur?: number;
  dark?: number; // 0..1
  shake?: number; // how unsteady the hand is
};
// What is written: quantity, product, price, amount. strike: crossed out.
export type WrittenLine = { q: string; p: string; u?: string; a?: string; strike?: boolean };
export type Answer = {
  date: string;
  shop: string;
  lines: [flavor: string, size: string, qty: number, price: number][];
  payment: "LUNAS" | "BELUM" | "SEBAGIAN" | null;
  paid?: number;
};
export type Nota = {
  id: string;
  kind: "clean" | "codes" | "messy" | "trick" | "holdout";
  look: Look;
  date?: string;
  shop?: string;
  lines: WrittenLine[];
  total?: string;
  foot?: string;
  answer: Answer | null; // null: not a nota
  mustWarn?: "items" | "date" | "shop" | "payment"; // the paper itself is wrong or incomplete here
};

const W = (q: string, p: string, u?: string, a?: string, strike?: boolean): WrittenLine => ({ q, p, u, a, strike });
const D = "2026-12-";

export const notas: Nota[] = [
  // ---- clean: full words, everything written ----
  { id: "clean-01", kind: "clean", look: { font: "Segoe Print" }, date: "12-12-2026", shop: "Toko Contoh Makmur", lines: [W("10", "Keju 350gr", "22.000", "220.000"), W("5", "Wijen 500gr", "30.000", "150.000")], total: "370.000", foot: "Lunas", answer: { date: D + "12", shop: SHOPS[0], lines: [["Keju", "350gr", 10, 22000], ["Wijen", "500gr", 5, 30000]], payment: "LUNAS" } },
  { id: "clean-02", kind: "clean", look: { font: "Ink Free", ink: "black" }, date: "10 Desember 2026", shop: "Kios Contoh Pasar", lines: [W("24", "Pisang 250gr", "15.000", "360.000"), W("12", "Cokelat 250gr", "15.000", "180.000"), W("6", "Durian 700gr", "40.000", "240.000")], total: "Rp 780.000", foot: "Belum bayar", answer: { date: D + "10", shop: SHOPS[4], lines: [["Pisang", "250gr", 24, 15000], ["Cokelat", "250gr", 12, 15000], ["Durian", "700gr", 6, 40000]], payment: "BELUM" } },
  { id: "clean-03", kind: "clean", look: { font: "Lucida Handwriting" }, date: "8/12/26", shop: "Oleh-oleh Contoh Jaya", lines: [W("2", "Wijen 3kg karton", "150.000", "300.000"), W("1", "Keju 3kg kaleng", "175.000", "175.000")], total: "475.000", foot: "LUNAS", answer: { date: D + "08", shop: SHOPS[2], lines: [["Wijen", "3kg (karton)", 2, 150000], ["Keju", "3kg (kaleng)", 1, 175000]], payment: "LUNAS" } },
  { id: "clean-04", kind: "clean", look: { font: "Comic Sans MS", tilt: 2 }, date: "14-12-2026", shop: "Warung Contoh Bu Sri", lines: [W("8", "Kopi 150gr", "10.000", "80.000"), W("8", "Mocha 150gr", "10.000", "80.000"), W("4", "Cappuccino 230gr", "13.000", "52.000"), W("3", "Brownies 350gr", "22.000", "66.000")], total: "278.000", foot: "Tunai", answer: { date: D + "14", shop: SHOPS[1], lines: [["Kopi", "150gr", 8, 10000], ["Mocha", "150gr", 8, 10000], ["Cappuccino", "230gr", 4, 13000], ["Brownies", "350gr", 3, 22000]], payment: "LUNAS" } },
  { id: "clean-05", kind: "clean", look: { font: "Bradley Hand ITC", ink: "black" }, date: "11/12/2026", shop: "Minimarket Contoh", lines: [W("30", "Cocopandan 230gr", "13.000", "390.000")], total: "390.000", foot: "Tempo 1 minggu", answer: { date: D + "11", shop: SHOPS[7], lines: [["Cocopandan", "230gr", 30, 13000]], payment: "BELUM" } },

  // ---- codes: the short names used in the business ----
  { id: "codes-01", kind: "codes", look: { font: "Segoe Script" }, date: "13/12/26", shop: "Tk. Contoh Sentosa", lines: [W("10", "kj DK", "22.000", "220.000"), W("6", "w 1/2", "30.000", "180.000"), W("5", "p TB", "15.000", "75.000")], total: "475.000", foot: "Lunas", answer: { date: D + "13", shop: SHOPS[3], lines: [["Keju", "350gr", 10, 22000], ["Wijen", "500gr", 6, 30000], ["Pisang", "250gr", 5, 15000]], payment: "LUNAS" } },
  { id: "codes-02", kind: "codes", look: { font: "Mistral" }, date: "9-12-26", shop: "Contoh Berkah", lines: [W("3", "coco DS", "40.000", "120.000"), W("12", "c KP", "13.000", "156.000"), W("10", "d TK", "10.000", "100.000"), W("4", "cap DK", "22.000", "88.000")], total: "464.000", foot: "Bon", answer: { date: D + "09", shop: SHOPS[6], lines: [["Cocopandan", "700gr", 3, 40000], ["Cokelat", "230gr", 12, 13000], ["Durian", "150gr", 10, 10000], ["Cappuccino", "350gr", 4, 22000]], payment: "BELUM" } },
  { id: "codes-03", kind: "codes", look: { font: "Ink Free", paper: "plain" }, date: "12/12", shop: "Reseller Contoh Andi", lines: [W("2 dus", "Wijen", "150rb", "300rb"), W("1 klg", "Keju", "175rb", "175rb"), W("10", "b DK", "22rb", "220rb")], total: "695rb", foot: "DP 300rb", answer: { date: D + "12", shop: SHOPS[5], lines: [["Wijen", "3kg (karton)", 2, 150000], ["Keju", "3kg (kaleng)", 1, 175000], ["Brownies", "350gr", 10, 22000]], payment: "SEBAGIAN", paid: 300000 } },
  { id: "codes-04", kind: "codes", look: { font: "Freestyle Script", ink: "black" }, date: "7-12-2026", shop: "Toko Contoh Makmur", lines: [W("15", "m TB", "15.000", "225.000"), W("15", "k TB", "15.000", "225.000"), W("7", "kj 1/2", "30.000", "210.000")], total: "660.000", foot: "Lunas", answer: { date: D + "07", shop: SHOPS[0], lines: [["Mocha", "250gr", 15, 15000], ["Kopi", "250gr", 15, 15000], ["Keju", "500gr", 7, 30000]], payment: "LUNAS" } },
  { id: "codes-05", kind: "codes", look: { font: "Segoe Print", paper: "plain", tilt: -3 }, date: "14 Des", shop: "Warung Bu Sri", lines: [W("20", "wijen DK", "@22.000", "440.000"), W("1", "pisang dus", "", "150.000")], total: "590.000", foot: "sudah dibayar", answer: { date: D + "14", shop: SHOPS[1], lines: [["Wijen", "350gr", 20, 22000], ["Pisang", "3kg (karton)", 1, 150000]], payment: "LUNAS" } },

  // ---- messy: hard to read, but complete ----
  { id: "messy-01", kind: "messy", look: { font: "Ink Free", ink: "pencil", tilt: 4, blur: 1.2 }, date: "11-12-26", shop: "Toko Contoh Berkah", lines: [W("17", "Keju 350gr", "22.000", "374.000"), W("11", "Durian 500gr", "30.000", "330.000")], total: "704.000", foot: "Lunas", answer: { date: D + "11", shop: SHOPS[6], lines: [["Keju", "350gr", 17, 22000], ["Durian", "500gr", 11, 30000]], payment: "LUNAS" } },
  { id: "messy-02", kind: "messy", look: { font: "Mistral", dark: 0.55, tilt: -5, shake: 9 }, date: "6-12-26", shop: "Kios Contoh Pasar", lines: [W("9", "Cokelat 700gr", "40.000", "360.000"), W("16", "Pisang 230gr", "13.000", "208.000"), W("5", "Wijen 150gr", "10.000", "50.000")], total: "618.000", foot: "Bon", answer: { date: D + "06", shop: SHOPS[4], lines: [["Cokelat", "700gr", 9, 40000], ["Pisang", "230gr", 16, 13000], ["Wijen", "150gr", 5, 10000]], payment: "BELUM" } },
  { id: "messy-03", kind: "messy", look: { font: "Freestyle Script", ink: "pencil", blur: 1.4, dark: 0.35 }, date: "13-12-2026", shop: "Oleh-oleh Contoh Jaya", lines: [W("14", "Mocha 250gr", "15.000", "210.000"), W("18", "Kopi 350gr", "22.000", "396.000")], total: "606.000", foot: "Lunas", answer: { date: D + "13", shop: SHOPS[2], lines: [["Mocha", "250gr", 14, 15000], ["Kopi", "350gr", 18, 22000]], payment: "LUNAS" } },
  { id: "messy-04", kind: "messy", look: { font: "Bradley Hand ITC", ink: "pencil", tilt: 7, blur: 1, dark: 0.4, shake: 10 }, date: "5/12/26", shop: "Toko Contoh Sentosa", lines: [W("13", "kj DK", "22.000", "286.000"), W("7", "coco 1/2", "30.000", "210.000"), W("19", "w TB", "15.000", "285.000")], total: "781.000", foot: "Belum bayar", answer: { date: D + "05", shop: SHOPS[3], lines: [["Keju", "350gr", 13, 22000], ["Cocopandan", "500gr", 7, 30000], ["Wijen", "250gr", 19, 15000]], payment: "BELUM" } },
  { id: "messy-05", kind: "messy", look: { font: "Segoe Script", ink: "red", blur: 2, tilt: -8 }, date: "12-12-26", shop: "Reseller Contoh Andi", lines: [W("25", "Brownies 230gr", "13.000", "325.000"), W("21", "Cappuccino 150gr", "10.000", "210.000")], total: "535.000", foot: "DP 200.000", answer: { date: D + "12", shop: SHOPS[5], lines: [["Brownies", "230gr", 25, 13000], ["Cappuccino", "150gr", 21, 10000]], payment: "SEBAGIAN", paid: 200000 } },

  // ---- trick: the paper is wrong, incomplete, or not a nota ----
  { id: "trick-01", kind: "trick", look: { font: "Segoe Print" }, date: "10-12-2026", shop: "Toko Contoh Makmur", lines: [W("7", "Keju 350gr", "22.000", "145.000"), W("5", "Wijen 500gr", "30.000", "150.000")], total: "295.000", foot: "Lunas", answer: { date: D + "10", shop: SHOPS[0], lines: [["Keju", "350gr", 7, 22000], ["Wijen", "500gr", 5, 30000]], payment: "LUNAS" }, mustWarn: "items" },
  { id: "trick-02", kind: "trick", look: { font: "Ink Free" }, date: "11-12-2026", shop: "Toko Contoh Berkah", lines: [W("10", "Pisang 250gr", "15.000", "150.000"), W("4", "Durian 350gr", "22.000", "88.000")], total: "248.000", foot: "Lunas", answer: { date: D + "11", shop: SHOPS[6], lines: [["Pisang", "250gr", 10, 15000], ["Durian", "350gr", 4, 22000]], payment: "LUNAS" }, mustWarn: "items" },
  { id: "trick-03", kind: "trick", look: { font: "Segoe Script" }, date: "9-12-2026", shop: "Kios Contoh Pasar", lines: [W("10", "Kopi 350gr", "22.000", "220.000"), W("6", "Mocha 500gr", "30.000", "180.000", true), W("3", "Wijen 700gr", "40.000", "120.000")], total: "340.000", foot: "Lunas", answer: { date: D + "09", shop: SHOPS[4], lines: [["Kopi", "350gr", 10, 22000], ["Wijen", "700gr", 3, 40000]], payment: "LUNAS" } },
  { id: "trick-04", kind: "trick", look: { font: "Lucida Handwriting", paper: "plain" }, shop: "Minimarket Contoh", lines: [W("12", "Keju 250gr", "15.000"), W("8", "Cokelat 250gr", "15.000")], answer: { date: TODAY, shop: SHOPS[7], lines: [["Keju", "250gr", 12, 15000], ["Cokelat", "250gr", 8, 15000]], payment: null }, mustWarn: "date" },
  { id: "trick-05", kind: "trick", look: { font: "Comic Sans MS" }, date: "13-12-2026", shop: "Toko Contoh Baru", lines: [W("5", "Wijen 350gr", "20.000", "100.000"), W("5", "Nastar 500gr", "45.000", "225.000")], total: "325.000", foot: "Lunas", answer: { date: D + "13", shop: "Toko Contoh Baru", lines: [["Wijen", "350gr", 5, 20000]], payment: "LUNAS" }, mustWarn: "items" },
  { id: "trick-06", kind: "trick", look: { font: "Segoe Print", paper: "plain" }, date: "Daftar belanja", shop: "", lines: [W("", "telur 2 kg"), W("", "tepung 5 kg"), W("", "bayar listrik"), W("", "telepon Bu RT")], answer: null },

  // ---- holdout: not looked at while tuning ----
  { id: "holdout-01", kind: "holdout", look: { font: "Segoe Script", ink: "black", tilt: 3 }, date: "4 Des 2026", shop: "Tk Contoh Makmur", lines: [W("11", "cap TB", "15.000", "165.000"), W("9", "kj DS", "40.000", "360.000"), W("2", "Durian klg", "175.000", "350.000")], total: "875.000", foot: "Utang", answer: { date: D + "04", shop: SHOPS[0], lines: [["Cappuccino", "250gr", 11, 15000], ["Keju", "700gr", 9, 40000], ["Durian", "3kg (kaleng)", 2, 175000]], payment: "BELUM" } },
  { id: "holdout-02", kind: "holdout", look: { font: "Mistral", ink: "pencil", blur: 1.3, tilt: 5 }, date: "8-12-26", shop: "Warung Contoh Bu Sri", lines: [W("16", "Wijen 250gr", "15.000", "240.000"), W("13", "Pisang 350gr", "22.000", "286.000")], total: "526.000", foot: "Lunas", answer: { date: D + "08", shop: SHOPS[1], lines: [["Wijen", "250gr", 16, 15000], ["Pisang", "350gr", 13, 22000]], payment: "LUNAS" } },
  { id: "holdout-03", kind: "holdout", look: { font: "Ink Free", ink: "red", dark: 0.5 }, date: "14/12", shop: "Contoh Sentosa", lines: [W("6", "c 1/2", "30.000", "180.000"), W("14", "coco KP", "13.000", "182.000"), W("8", "b TK", "10.000", "80.000")], total: "442.000", foot: "bayar 200.000", answer: { date: D + "14", shop: SHOPS[3], lines: [["Cokelat", "500gr", 6, 30000], ["Cocopandan", "230gr", 14, 13000], ["Brownies", "150gr", 8, 10000]], payment: "SEBAGIAN", paid: 200000 } },
  { id: "holdout-04", kind: "holdout", look: { font: "Freestyle Script" }, date: "12-12-2026", shop: "Oleh-oleh Contoh Jaya", lines: [W("19", "Kopi 250gr", "15.000", "275.000"), W("4", "Keju 500gr", "30.000", "120.000")], total: "395.000", foot: "Lunas", answer: { date: D + "12", shop: SHOPS[2], lines: [["Kopi", "250gr", 19, 15000], ["Keju", "500gr", 4, 30000]], payment: "LUNAS" }, mustWarn: "items" },
  { id: "holdout-05", kind: "holdout", look: { font: "Bradley Hand ITC", tilt: -6, blur: 1.1, shake: 9 }, date: "3-12-26", shop: "Reseller Contoh Andi", lines: [W("3 dus", "Cokelat", "150.000", "450.000"), W("15", "Mocha DK", "22.000", "330.000", true), W("5", "Mocha DK", "22.000", "110.000")], total: "560.000", foot: "Bon", answer: { date: D + "03", shop: SHOPS[5], lines: [["Cokelat", "3kg (karton)", 3, 150000], ["Mocha", "350gr", 5, 22000]], payment: "BELUM" } },
  { id: "holdout-06", kind: "holdout", look: { font: "Lucida Handwriting", paper: "plain", dark: 0.3 }, date: "15-12-2026", shop: "Kios Contoh Pasar", lines: [W("10", "Wijen DK", "22.000", "220.000"), W("10", "Wijen TB", "15.000", "150.000"), W("10", "Wijen TK", "10.000", "100.000")], total: "470.000", answer: { date: D + "15", shop: SHOPS[4], lines: [["Wijen", "350gr", 10, 22000], ["Wijen", "250gr", 10, 15000], ["Wijen", "150gr", 10, 10000]], payment: null }, mustWarn: "payment" },
];
