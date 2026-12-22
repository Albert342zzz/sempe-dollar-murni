// Reminders: what still needs doing in the admin (the red dots). Pure rules;
// reminders-data.ts counts the records they look at.
//
// Daily work (attendance, sales, production, cash book): before
// DAILY_FROM_HOUR the check is about yesterday, from then on about today too,
// so the morning isn't full of red dots for a day that has only just started.
// One reminder per menu, for the earliest day still missing. The admin can
// say "memang tidak ada" (a day off, no production): that day is then fine.
//
// Upkeep (piutang, stock, Google Sheets): shown while the problem lasts.

export const DAILY_FROM_HOUR = 15; // WIB
export const DEBT_OVERDUE_DAYS = 30;

export const DAILY_KEYS = ["absensi", "nota", "produksi", "kas"] as const;
export type DailyKey = (typeof DAILY_KEYS)[number];

export type Reminder = {
  key: string;
  href: string; // the menu it belongs to (gets the dot)
  title: string;
  detail?: string;
  date?: string; // daily reminders: the day it is about (YYYY-MM-DD)
  skippable: boolean;
};

type DayCounts = { absensiMissing: number; absensiActive: number; nota: number; produksi: number; kas: number };

export type ReminderInput = {
  today: string;
  yesterday: string;
  hourWib: number;
  days: Record<string, DayCounts>; // by date: yesterday and today
  skipped: Set<string>; // "key:date"
  overdueDebts: number;
  lowStock: number;
  sheetErrors: number;
  // The coming book year's required set-up steps not done yet (December–January).
  setup?: { year: number; missing: string[] };
};

const DAILY: Record<DailyKey, { href: string; missing: (c: DayCounts) => boolean; title: (when: string) => string; detail?: (c: DayCounts) => string }> = {
  absensi: {
    href: "/admin/attendance",
    missing: (c) => c.absensiActive > 0 && c.absensiMissing > 0,
    title: (when) => `Absensi ${when} belum lengkap`,
    detail: (c) => `${c.absensiMissing} dari ${c.absensiActive} karyawan belum diisi`,
  },
  nota: { href: "/admin/sales", missing: (c) => c.nota === 0, title: (when) => `Belum ada nota ${when}` },
  produksi: { href: "/admin/production-log", missing: (c) => c.produksi === 0, title: (when) => `Belum ada catatan produksi ${when}` },
  kas: { href: "/admin/cashbook", missing: (c) => c.kas === 0, title: (when) => `Buku kas ${when} masih kosong` },
};

export function buildReminders(input: ReminderInput): Reminder[] {
  const out: Reminder[] = [];
  const checkDays = input.hourWib >= DAILY_FROM_HOUR ? [input.yesterday, input.today] : [input.yesterday];

  for (const key of DAILY_KEYS) {
    const rule = DAILY[key];
    for (const date of checkDays) {
      const counts = input.days[date];
      if (!counts || input.skipped.has(`${key}:${date}`) || !rule.missing(counts)) continue;
      const when = date === input.today ? "hari ini" : "kemarin";
      out.push({ key, href: rule.href, title: rule.title(when), detail: rule.detail?.(counts), date, skippable: true });
      break; // one per menu: the earliest day still missing
    }
  }

  if (input.setup && input.setup.missing.length > 0) {
    const { year, missing } = input.setup;
    out.push({
      key: "persiapan",
      href: "/admin/setup",
      title: `Persiapan buku ${year} belum lengkap`,
      detail: `${missing.length} langkah lagi: ${missing.join(", ")}`,
      skippable: false,
    });
  }
  if (input.overdueDebts > 0) {
    out.push({
      key: "piutang",
      href: "/admin/sales/piutang",
      title: `${input.overdueDebts} tagihan lewat ${DEBT_OVERDUE_DAYS} hari`,
      detail: "Belum lunas, sebaiknya ditagih",
      skippable: false,
    });
  }
  if (input.lowStock > 0) {
    out.push({
      key: "stok",
      href: "/admin/shopping",
      title: `${input.lowStock} bahan menipis atau habis`,
      detail: "Di bawah stok minimum, cek Daftar Belanja",
      skippable: false,
    });
  }
  if (input.sheetErrors > 0) {
    out.push({
      key: "sheets",
      href: "/admin/sheets",
      title: "Google Sheets gagal diperbarui",
      detail: "Buka menu Google Sheets untuk melihat sebabnya",
      skippable: false,
    });
  }
  return out;
}

// Whether a menu link gets a dot: a reminder that points at exactly that page.
export const hasReminder = (reminders: Pick<Reminder, "href">[], href: string) => reminders.some((r) => r.href === href);

// The hour in Indonesia (WIB, UTC+7), whatever the server's timezone.
export function hourWib(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", hourCycle: "h23" }).format(now));
}
