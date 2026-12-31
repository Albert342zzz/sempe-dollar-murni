import { describe, expect, it } from "vitest";
import { buildReminders, DAILY_FROM_HOUR, hasReminder, hourWib, type ReminderInput } from "@/lib/reminders";

const done = { absensiMissing: 0, absensiActive: 3, nota: 2, produksi: 1, kas: 4 };
const empty = { absensiMissing: 3, absensiActive: 3, nota: 0, produksi: 0, kas: 0 };

const input = (over: Partial<ReminderInput> = {}): ReminderInput => ({
  today: "2027-01-10",
  yesterday: "2027-01-09",
  hourWib: 9,
  days: { "2027-01-09": done, "2027-01-10": empty },
  skipped: new Set(),
  overdueDebts: 0,
  lowStock: 0,
  sheetErrors: 0,
  ...over,
});

const keys = (i: ReminderInput) => buildReminders(i).map((r) => `${r.key}:${r.date ?? ""}`);

describe("buildReminders", () => {
  it("leaves today alone in the morning when yesterday was filled in", () => {
    expect(keys(input())).toEqual([]);
  });

  it("checks today too from the afternoon", () => {
    expect(keys(input({ hourWib: DAILY_FROM_HOUR }))).toEqual([
      "absensi:2027-01-10",
      "nota:2027-01-10",
      "produksi:2027-01-10",
      "kas:2027-01-10",
    ]);
  });

  it("reminds about yesterday first, once per menu", () => {
    const r = buildReminders(input({ hourWib: 20, days: { "2027-01-09": empty, "2027-01-10": empty } }));
    expect(r.map((x) => `${x.key}:${x.date}`)).toEqual(["absensi:2027-01-09", "nota:2027-01-09", "produksi:2027-01-09", "kas:2027-01-09"]);
    expect(r[0]).toMatchObject({ title: "Absensi kemarin belum lengkap", detail: "3 dari 3 karyawan belum diisi", href: "/admin/attendance", skippable: true });
  });

  it("drops a day the admin said had nothing", () => {
    const i = input({ hourWib: 20, skipped: new Set(["nota:2027-01-10", "produksi:2027-01-10"]) });
    expect(keys(i)).toEqual(["absensi:2027-01-10", "kas:2027-01-10"]);
  });

  it("does not ask for attendance without active employees", () => {
    const none = { ...empty, absensiActive: 0, absensiMissing: 0 };
    expect(keys(input({ hourWib: 20, days: { "2027-01-09": done, "2027-01-10": none } }))).not.toContain("absensi:2027-01-10");
  });

  it("adds upkeep reminders while the problem lasts", () => {
    const r = buildReminders(input({ overdueDebts: 2, lowStock: 1, sheetErrors: 1 }));
    expect(r.map((x) => [x.key, x.href, x.skippable])).toEqual([
      ["piutang", "/admin/sales/piutang", false],
      ["stok", "/admin/shopping", false],
      ["sheets", "/admin/sheets", false],
    ]);
    expect(hasReminder(r, "/admin/shopping")).toBe(true);
    expect(hasReminder(r, "/admin/sales")).toBe(false);
  });
});

describe("hourWib", () => {
  it("uses Indonesian time", () => {
    expect(hourWib(new Date("2027-01-10T08:30:00Z"))).toBe(15);
    expect(hourWib(new Date("2027-01-10T20:00:00Z"))).toBe(3);
  });
});
