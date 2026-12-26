import { describe, expect, it } from "vitest";
import { missingRequired, latestBookYear, setupReminderActive, setupSteps, setupYear, type SetupCounts } from "@/lib/book-setup";
import { buildReminders } from "@/lib/reminders";

const ready: SetupCounts = {
  accounts: 2,
  materials: 5,
  materialsCounted: 5,
  productsCounted: 12,
  openingDebts: 3,
  carriedReceipts: 0,
  employees: 2,
  priced: 20,
  combinations: 20,
  shops: 15,
  sheetsConfigured: true,
  salesSheet: true,
  financeSheet: true,
  hppSheet: true,
};

describe("setupYear / setupReminderActive", () => {
  it("prepares the coming year in December, this year otherwise", () => {
    expect(setupYear("2026-12-22")).toBe(2027);
    expect(setupYear("2027-01-05")).toBe(2027);
    expect(setupReminderActive("2026-12-01")).toBe(true);
    expect(setupReminderActive("2027-01-31")).toBe(true);
    expect(setupReminderActive("2027-02-01")).toBe(false);
  });
});

describe("latestBookYear", () => {
  it("opens next year's book in December, also when future entries are off", () => {
    expect(latestBookYear("2026-11-30", false)).toBe(2026);
    expect(latestBookYear("2026-12-01", false)).toBe(2027);
    expect(latestBookYear("2027-01-01", false)).toBe(2027);
    expect(latestBookYear("2026-06-01", true)).toBe(2027);
  });
});

describe("setupSteps", () => {
  it("is complete when every step has its data", () => {
    expect(setupSteps(2027, ready).every((s) => s.done)).toBe(true);
  });

  it("lists what is missing, required steps first in the reminder", () => {
    const steps = setupSteps(2027, { ...ready, accounts: 0, materialsCounted: 3, productsCounted: 0, openingDebts: 0, employees: 0 });
    expect(steps.filter((s) => !s.done).map((s) => s.key)).toEqual(["kas", "bahan", "barang-jadi", "piutang", "karyawan"]);
    // Opening debts and employees aren't needed by every business.
    expect(missingRequired(steps).map((s) => s.key)).toEqual(["kas", "bahan", "barang-jadi"]);
    expect(steps.find((s) => s.key === "bahan")?.detail).toContain("3 dari 5 bahan");
  });

  it("warns not to enter carried-over receipts again", () => {
    const steps = setupSteps(2027, { ...ready, openingDebts: 0, carriedReceipts: 4 });
    expect(steps.find((s) => s.key === "piutang")?.detail).toContain("4 nota di web sudah terbawa otomatis");
  });

  it("needs a price for every flavor and size", () => {
    expect(setupSteps(2027, { ...ready, priced: 19 }).find((s) => s.key === "harga")?.done).toBe(false);
  });

  it("leaves Google Sheets out when it isn't set up", () => {
    expect(setupSteps(2027, { ...ready, sheetsConfigured: false }).map((s) => s.key)).not.toContain("sheets");
  });
});

describe("set-up reminder", () => {
  const base = {
    today: "2026-12-22",
    yesterday: "2026-12-21",
    hourWib: 9,
    days: {},
    skipped: new Set<string>(),
    overdueDebts: 0,
    lowStock: 0,
    sheetErrors: 0,
  };

  it("points at the set-up page while required steps are missing", () => {
    const r = buildReminders({ ...base, setup: { year: 2027, missing: ["Saldo awal Kas & Bank", "Stok awal bahan baku"] } });
    expect(r).toEqual([
      {
        key: "persiapan",
        href: "/admin/setup",
        title: "Persiapan buku 2027 belum lengkap",
        detail: "2 langkah lagi: Saldo awal Kas & Bank, Stok awal bahan baku",
        skippable: false,
      },
    ]);
  });

  it("goes away when nothing is missing", () => {
    expect(buildReminders({ ...base, setup: { year: 2027, missing: [] } })).toEqual([]);
  });
});
