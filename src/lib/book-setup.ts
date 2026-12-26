// "Persiapan buku": everything a new book year needs before its first entry,
// checked from the data itself. Pure rules; book-setup-data.ts counts.
//
// Forgetting one of these doesn't show as an error, it shows as wrong numbers
// weeks later (January's profit without opening stock, a cash balance that
// starts at zero), so the page and its reminder stay until each step is done.

export type SetupCounts = {
  accounts: number; // active cash / bank accounts
  materials: number; // active materials
  materialsCounted: number; // of which counted (opname) at the year's start
  productsCounted: number; // finished products counted at the year's start
  openingDebts: number; // "saldo awal piutang" rows for the year
  carriedReceipts: number; // older receipts still owed (carried over by themselves)
  employees: number; // active employees
  priced: number; // flavor x size combinations with a price
  combinations: number; // flavor x size combinations
  shops: number;
  sheetsConfigured: boolean; // Google service account set up at all
  salesSheet: boolean;
  financeSheet: boolean;
  hppSheet: boolean;
};

export type SetupStep = {
  key: string;
  title: string;
  done: boolean;
  detail: string;
  href: string;
  optional?: boolean; // not needed by every business (e.g. no employees yet)
};

// The year being prepared: in December the coming one, otherwise this one.
export function setupYear(todayIso: string): number {
  const year = Number(todayIso.slice(0, 4));
  return todayIso.slice(5, 7) === "12" ? year + 1 : year;
}

// The latest book year that can be opened for opening balances and Sheets: next
// year too once it is being prepared (December), or always when future dates
// are allowed (demo).
export function latestBookYear(todayIso: string, allowFuture: boolean): number {
  return Math.max(setupYear(todayIso), Number(todayIso.slice(0, 4)) + (allowFuture ? 1 : 0));
}

// The reminder runs from 1 December until the end of January of that year.
export function setupReminderActive(todayIso: string): boolean {
  const month = todayIso.slice(5, 7);
  return month === "12" || month === "01";
}

export function setupSteps(year: number, c: SetupCounts): SetupStep[] {
  const start = `1 Januari ${year}`;
  const steps: SetupStep[] = [
    {
      key: "kas",
      title: "Saldo awal Kas & Bank",
      done: c.accounts > 0,
      detail: c.accounts
        ? `${c.accounts} akun. Pastikan saldo awalnya sesuai uang yang ada per ${start}.`
        : `Belum ada akun. Tambahkan kas, bank, dan dompet digital beserta saldonya per ${start}.`,
      href: "/admin/accounts",
    },
    {
      key: "bahan",
      title: "Stok awal bahan baku",
      done: c.materials > 0 && c.materialsCounted >= c.materials,
      detail: c.materials
        ? `${c.materialsCounted} dari ${c.materials} bahan sudah diopname per 31 Des ${year - 1} / ${start}.`
        : "Belum ada bahan. Tambahkan bahan baku dan kemasan, lalu catat stoknya (opname).",
      href: "/admin/materials",
    },
    {
      key: "barang-jadi",
      title: "Stok awal barang jadi",
      done: c.productsCounted > 0,
      detail: c.productsCounted
        ? `${c.productsCounted} produk sudah dihitung per 31 Des ${year - 1} / ${start}.`
        : `Hitung stok kue yang sudah dikemas (opname) per ${start}.`,
      href: "/admin/stock",
    },
    {
      key: "piutang",
      title: "Saldo awal piutang",
      // Nothing to enter is a valid answer when no shop owes anything.
      done: c.openingDebts > 0,
      optional: true,
      detail: c.openingDebts
        ? `${c.openingDebts} toko sudah dicatat.`
        : `Catat utang toko yang belum lunas per 31 Des ${year - 1} dan notanya tidak ada di web.` +
          (c.carriedReceipts ? ` ${c.carriedReceipts} nota di web sudah terbawa otomatis, jangan dicatat lagi.` : ""),
      href: `/admin/sales/piutang?y=${year}`,
    },
    {
      key: "harga",
      title: "Harga jual",
      done: c.combinations > 0 && c.priced >= c.combinations,
      detail: c.combinations
        ? `${c.priced} dari ${c.combinations} kombinasi rasa dan ukuran sudah punya harga.`
        : "Belum ada rasa atau ukuran.",
      href: "/admin/products",
    },
    {
      key: "toko",
      title: "Daftar toko",
      done: c.shops > 0,
      detail: c.shops ? `${c.shops} toko.` : "Tambahkan toko langganan, kontak, dan golongan harganya.",
      href: "/admin/sales/toko",
    },
    {
      key: "karyawan",
      title: "Karyawan",
      done: c.employees > 0,
      optional: true,
      detail: c.employees
        ? `${c.employees} karyawan aktif. Isi jumlah hari masuk sebelum ${year} untuk hitungan THR.`
        : "Tambahkan karyawan kalau absensinya dicatat di web.",
      href: "/admin/attendance",
    },
  ];

  if (c.sheetsConfigured) {
    const linked = [c.salesSheet && "Penjualan", c.financeSheet && "Keuangan", c.hppSheet && "HPP"].filter(Boolean);
    steps.push({
      key: "sheets",
      title: `Google Sheets ${year}`,
      done: c.salesSheet && c.financeSheet && c.hppSheet,
      optional: true,
      detail: linked.length
        ? `Terhubung: ${linked.join(", ")}.${linked.length < 3 ? " Hubungkan sisanya." : ""}`
        : "Buat file kosong untuk Penjualan, Keuangan, dan HPP, lalu hubungkan.",
      href: `/admin/sheets?y=${year}`,
    });
  }
  return steps;
}

// Steps the reminder asks for: the required ones that aren't done.
export const missingRequired = (steps: SetupStep[]) => steps.filter((s) => !s.done && !s.optional);
