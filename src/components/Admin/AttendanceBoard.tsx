"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiCheck, FiChevronLeft, FiChevronRight, FiEdit2, FiPlus, FiRotateCcw, FiSave, FiTrash2, FiX } from "react-icons/fi";
import {
  longDate,
  NOTE_MAX,
  OPENING_MAX,
  runningCount,
  shiftDay,
  shortDate,
  type AttendanceStatus,
  type Opening,
  type Tally,
  WAGE_MAX,
  WAGE_PAID,
  wageNow,
  wageOn,
  type Wage,
} from "@/lib/attendance";
import {
  markAllPresent,
  purgeEmployee,
  removeEmployee,
  restoreEmployee,
  saveEmployee,
  setAttendance,
  type AttendanceResult,
} from "@/app/admin/attendance/actions";
import { formatRupiah } from "@/lib/flavors";
import { yearsAround } from "@/lib/sales-month";
import WageCard, { type Paid } from "@/components/Admin/WageCard";
import { inputClass } from "@/components/Admin/MaterialForms";
import { buttonClass } from "@/components/Button";
import DatePicker from "@/components/DatePicker";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import Spinner from "@/components/Spinner";

type Employee = { id: number; name: string; active: boolean; opening: Opening; wages: Wage[] };
type DayMark = { status: AttendanceStatus; note: string; paid: Paid | null };
type ServerMark = DayMark & { employeeId: number };
type Leave = { employeeId: number; date: string; note: string };

const small = buttonClass({ variant: "secondary", size: "sm", className: "sm:text-xs" });
const iconButton = "rounded-lg p-2 tap text-ink/60 transition hover:bg-cream-soft hover:text-ink disabled:opacity-50";
const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const NO_TALLY: Tally = { masuk: 0, ijin: 0 };
const toMarks = (list: ServerMark[]) => new Map<number, DayMark>(list.map(({ employeeId, ...m }) => [employeeId, m]));
const pageHref = (date: string) => `/admin/attendance?d=${date}`;

export default function AttendanceBoard({
  date,
  today,
  maxDate,
  employees,
  dayMarks,
  before,
  leaves,
  otherWages,
}: {
  date: string; // the day being filled in
  today: string;
  maxDate: string | null;
  employees: Employee[];
  dayMarks: ServerMark[];
  before: Record<number, Tally>; // counted marks before `date`
  leaves: Leave[]; // counted Ijin before `date`
  otherWages: number; // wages of the day typed in the cash book by hand
}) {
  const router = useRouter();
  const [marks, setMarks] = useState(() => toMarks(dayMarks));
  const [saving, setSaving] = useState<number[]>([]); // employees with a save on its way
  // Newer marks arrived (also from another phone): take them over, except for
  // the ones being saved from here.
  const serverKey = JSON.stringify(dayMarks);
  const [seenKey, setSeenKey] = useState(serverKey);
  if (seenKey !== serverKey) {
    setSeenKey(serverKey);
    setMarks((mine) => {
      const next = toMarks(dayMarks);
      for (const id of saving) {
        const m = mine.get(id);
        if (m) next.set(id, { ...m, paid: next.get(id)?.paid ?? null });
        else next.delete(id);
      }
      return next;
    });
  }
  const [adding, setAdding] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [bulkPending, startBulk] = useTransition();
  const queue = useRef(new Map<number, Promise<void>>()); // one save at a time per employee

  const active = employees.filter((e) => e.active);
  const inactive = employees.filter((e) => !e.active);
  const dayMark = (id: number): DayMark | null => marks.get(id) ?? null;
  const countOf = (e: Employee) => runningCount(e.opening, before[e.id] ?? NO_TALLY, date, dayMark(e.id)?.status ?? null);
  const leavesOf = (e: Employee) => {
    const list = leaves.filter((l) => l.employeeId === e.id);
    const m = dayMark(e.id);
    if (m?.status === "IJIN" && (!e.opening.date || date > e.opening.date)) list.push({ employeeId: e.id, date, note: m.note });
    return list;
  };
  const masukToday = active.filter((e) => dayMark(e.id)?.status === "MASUK").length;
  const ijinToday = active.filter((e) => dayMark(e.id)?.status === "IJIN").length;
  const open = active.filter((e) => !dayMark(e.id));
  const next = shiftDay(date, 1);
  const canNext = !maxDate || next <= maxDate;

  const put = (id: number, m: DayMark | null) =>
    setMarks((all) => {
      const n = new Map(all);
      if (m) n.set(id, m);
      else n.delete(id);
      return n;
    });

  // Optimistic: show the change at once, undo it if saving fails. Saves of
  // one employee run in order, so a quick note-then-Masuk can't swap.
  function mark(id: number, m: DayMark | null) {
    const prev = dayMark(id);
    if (prev?.paid && m?.status !== "MASUK") return window.alert(WAGE_PAID);
    put(id, m);
    setSaving((ids) => [...ids, id]);
    const save = (queue.current.get(id) ?? Promise.resolve())
      .then(() => setAttendance(id, date, m?.status ?? null, m?.note ?? ""))
      .then((res) => {
        if (!res.ok) {
          put(id, prev);
          window.alert(res.error ?? "Gagal menyimpan.");
        }
      })
      .catch(() => {
        put(id, prev);
        window.alert("Koneksi bermasalah. Coba lagi.");
      })
      .finally(() => setSaving((ids) => ids.filter((_, i) => i !== ids.indexOf(id))));
    queue.current.set(id, save);
  }

  function allPresent() {
    const ids = open.map((e) => e.id);
    ids.forEach((id) => put(id, { status: "MASUK", note: "", paid: null }));
    startBulk(async () => {
      try {
        const res = await markAllPresent(date);
        if (!res.ok) throw new Error(res.error);
      } catch (e) {
        ids.forEach((id) => put(id, null));
        window.alert(e instanceof Error && e.message ? e.message : "Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-5">
      {/* Day */}
      <section className="hidden flex-wrap items-center gap-2 admin-card p-4 md:flex">
        <Link href={pageHref(shiftDay(date, -1))} aria-label="Hari sebelumnya" className={iconButton}>
          <FiChevronLeft className="h-5 w-5" />
        </Link>
        <DatePicker
          label="Tanggal"
          value={date}
          max={maxDate ?? undefined}
          {...yearsAround(date, today)}
          onChange={(iso) => router.push(pageHref(iso))}
          className="w-48"
        />
        {canNext ? (
          <Link href={pageHref(next)} aria-label="Hari berikutnya" className={iconButton}>
            <FiChevronRight className="h-5 w-5" />
          </Link>
        ) : (
          <span className={`${iconButton} opacity-30`} aria-hidden>
            <FiChevronRight className="h-5 w-5" />
          </span>
        )}
        <p className="w-full font-medium text-ink sm:w-auto">{longDate(date)}</p>
        {date !== today && (
          <Link href={pageHref(today)} className={`${small} ml-auto`}>
            Hari ini
          </Link>
        )}
      </section>

      {/* Phones: one short row, so the list stays close to the date above it. */}
      <dl className="grid grid-cols-3 divide-x divide-brown/10 rounded-2xl border border-brown/10 bg-white py-2.5 text-center shadow-sm md:hidden">
        {[
          { label: "Masuk", n: masukToday, color: masukToday ? "text-olive" : "text-ink" },
          { label: "Ijin", n: ijinToday, color: "text-ink" },
          { label: "Belum diisi", n: open.length, color: open.length ? "text-red-600" : "text-ink" },
        ].map((s) => (
          <div key={s.label} className="flex flex-col-reverse">
            <dt className="text-base leading-tight text-ink/70">{s.label}</dt>
            <dd className={`text-2xl leading-tight font-bold tabular-nums ${s.color}`}>{s.n}</dd>
          </div>
        ))}
      </dl>
      <StatGrid className="max-md:hidden md:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Karyawan" value={`${active.length} orang`} />
        <StatCard label="Masuk" value={`${masukToday} orang`} tone={masukToday ? "up" : undefined} />
        <StatCard label="Ijin" value={`${ijinToday} orang`} />
        <StatCard label="Belum diisi" value={`${open.length} orang`} tone={open.length ? "down" : undefined} />
      </StatGrid>

      {/* Employees of the day */}
      <section className="admin-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brown/10 p-4">
          <div>
            <h2 className="font-semibold text-ink max-md:text-lg">Karyawan</h2>
            <p className="text-xs text-ink/60">Angka di kiri = jumlah hari masuk sampai {shortDate(date)}.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {open.length > 0 && (
              <button type="button" onClick={allPresent} disabled={bulkPending} className={small}>
                {bulkPending ? <Spinner className="h-4 w-4" /> : <FiCheck />} Semua masuk ({open.length})
              </button>
            )}
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className={small}>
                <FiPlus /> Tambah karyawan
              </button>
            )}
          </div>
        </div>
        {adding && (
          <div className="border-b border-brown/10 p-4">
            <EmployeeForm date={date} maxDate={maxDate} onCancel={() => setAdding(false)} onDone={() => setAdding(false)} />
          </div>
        )}
        {active.length === 0 ? (
          <p className="p-4 text-sm text-ink/60">Belum ada karyawan. Klik &quot;Tambah karyawan&quot; dulu.</p>
        ) : (
          <ul className="divide-y divide-brown/10">
            {active.map((e) => (
              <EmployeeRow
                key={e.id}
                employee={e}
                date={date}
                maxDate={maxDate}
                day={dayMark(e.id)}
                count={countOf(e)}
                leaves={leavesOf(e)}
                onMark={(m) => mark(e.id, m)}
              />
            ))}
          </ul>
        )}
      </section>

      {active.length > 0 && (
        <WageCard
          date={date}
          today={today}
          people={employees.flatMap((e) => {
            const m = dayMark(e.id);
            return m?.status === "MASUK" ? [{ id: e.id, name: e.name, wage: wageOn(e.wages, date), paid: m.paid }] : [];
          })}
          otherWages={otherWages}
          ready={() => Promise.all(queue.current.values()).then(() => {})}
          busy={bulkPending}
        />
      )}

      {inactive.length > 0 && (
        <section className="admin-card">
          <button
            type="button"
            onClick={() => setShowInactive((v) => !v)}
            aria-expanded={showInactive}
            className="flex w-full items-center justify-between gap-2 p-4 text-left text-sm font-medium text-ink/70"
          >
            Sudah tidak bekerja ({inactive.length})
            <FiChevronRight className={`transition ${showInactive ? "rotate-90" : ""}`} />
          </button>
          {showInactive && (
            <ul className="divide-y divide-brown/10 border-t border-brown/10">
              {inactive.map((e) => (
                <InactiveRow key={e.id} employee={e} count={countOf(e)} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<AttendanceResult>, onDone?: () => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await fn();
        if (!res.ok) setError(res.error ?? "Gagal menyimpan.");
        else {
          onDone?.();
          router.refresh();
        }
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };
  return { pending, error, run };
}

// "termasuk 215 hari s/d 31 Des 2026" / "dihitung ulang setelah 20 Mar 2027"
function openingText(o: Opening) {
  if (!o.date) return null;
  return o.days > 0 ? `termasuk ${o.days} hari s/d ${shortDate(o.date)}` : `dihitung ulang setelah ${shortDate(o.date)}`;
}

function EmployeeRow({
  employee,
  date,
  maxDate,
  day,
  count,
  leaves,
  onMark,
}: {
  employee: Employee;
  date: string;
  maxDate: string | null;
  day: DayMark | null;
  count: Tally;
  leaves: Leave[];
  onMark: (m: DayMark | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [showLeaves, setShowLeaves] = useState(false);
  const [note, setNote] = useState(day?.note ?? "");
  const [seenNote, setSeenNote] = useState(day?.note ?? "");
  if (seenNote !== (day?.note ?? "")) {
    setSeenNote(day?.note ?? ""); // changed on another phone
    setNote(day?.note ?? "");
  }
  const noteRef = useRef<HTMLInputElement>(null);
  const { pending, error, run } = useAction();
  const status = day?.status ?? null;
  const beforeOpening = !!employee.opening.date && date < employee.opening.date;
  const opening = openingText(employee.opening);
  const wage = wageOn(employee.wages, date);

  const choose = (s: AttendanceStatus) => {
    if (status === s) return onMark(null); // tap again to clear
    if (s === "IJIN") {
      onMark({ status: "IJIN", note, paid: day?.paid ?? null });
      setTimeout(() => noteRef.current?.focus(), 0);
    } else onMark({ status: "MASUK", note: "", paid: null });
  };
  const saveNote = () => {
    const text = note.trim().replace(/\s+/g, " ");
    if (status === "IJIN" && text !== day?.note) onMark({ status: "IJIN", note: text, paid: null });
  };

  if (editing) {
    return (
      <li className="p-4">
        <EmployeeForm employee={employee} date={date} maxDate={maxDate} onCancel={() => setEditing(false)} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-14 shrink-0 text-center" title={beforeOpening ? "Sebelum tanggal hitungan awal" : "Jumlah hari masuk"}>
          <p className="text-2xl leading-none font-semibold text-ink tabular-nums">{beforeOpening ? "–" : count.masuk}</p>
          <p className="mt-0.5 text-[10px] text-ink/50 max-md:text-xs">hari masuk</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink max-md:text-lg">{employee.name}</p>
          <p className={`text-sm ${day?.paid ? "font-medium text-olive" : wage === null ? "text-terracotta" : "text-ink/70"}`}>
            {day?.paid ? `✓ Upah ${formatRupiah(day.paid.amount)} dibayar` : wage === null ? "Gaji belum diisi" : `${formatRupiah(wage)}/hari`}
          </p>
          <p className="text-xs text-ink/50">
            {opening && <span>{opening}</span>}
            {opening && count.ijin > 0 && " "}
            {count.ijin > 0 && (
              <button
                type="button"
                onClick={() => setShowLeaves((v) => !v)}
                aria-expanded={showLeaves}
                className="mt-1 inline-block rounded-full bg-terracotta/10 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-terracotta hover:bg-terracotta/20"
              >
                {count.ijin}× ijin
              </button>
            )}
          </p>
        </div>
        <div
          role="group"
          aria-label={`Absensi ${employee.name}`}
          className="order-last flex w-full overflow-hidden rounded-xl border border-brown/20 sm:order-none sm:w-auto"
        >
          <button
            type="button"
            aria-pressed={status === "MASUK"}
            onClick={() => choose("MASUK")}
            className={`min-h-10 flex-1 px-4 max-md:min-h-13 max-md:text-lg text-sm font-medium transition sm:flex-none ${status === "MASUK" ? "bg-olive text-white" : "bg-cream text-ink/70 hover:bg-cream-soft"}`}
          >
            Masuk
          </button>
          <button
            type="button"
            aria-pressed={status === "IJIN"}
            onClick={() => choose("IJIN")}
            className={`min-h-10 flex-1 border-l border-brown/20 px-4 max-md:min-h-13 max-md:text-lg text-sm font-medium transition sm:flex-none ${status === "IJIN" ? "bg-gold/50 text-brown" : "bg-cream text-ink/70 hover:bg-cream-soft"}`}
          >
            Ijin
          </button>
        </div>
        <div className="flex">
          <button type="button" onClick={() => setEditing(true)} aria-label={`Ubah ${employee.name}`} className={iconButton}>
            <FiEdit2 />
          </button>
          <button
            type="button"
            disabled={pending}
            aria-label={`Hapus ${employee.name}`}
            onClick={() => {
              if (window.confirm(`${employee.name} sudah tidak bekerja lagi? Namanya dihapus dari daftar, catatan absensinya tetap disimpan.`)) {
                run(() => removeEmployee(employee.id));
              }
            }}
            className={`${iconButton} hover:text-red-600`}
          >
            {pending ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
          </button>
        </div>
      </div>
      {status === "IJIN" && (
        <div className="mt-2 sm:pl-[4.25rem]">
          <input
            ref={noteRef}
            type="text"
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            onBlur={saveNote}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            placeholder="Keterangan ijin, mis. sakit"
            aria-label={`Keterangan ijin ${employee.name}`}
            className={inputClass}
          />
        </div>
      )}
      {showLeaves && leaves.length > 0 && (
        <ul className="mt-2 space-y-1 rounded-xl bg-cream-soft/60 p-3 text-xs text-ink/70 sm:ml-[4.25rem]">
          {leaves.map((m) => (
            <li key={m.date} className="flex gap-2">
              <span className="w-24 shrink-0 tabular-nums">{shortDate(m.date)}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{m.note || <span className="text-ink/40">tanpa keterangan</span>}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm text-terracotta">{error}</p>}
    </li>
  );
}

function InactiveRow({ employee, count }: { employee: Employee; count: Tally }) {
  const { pending, error, run } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink/60">{employee.name}</p>
        <p className="text-xs text-ink/50">
          {count.masuk} hari masuk{count.ijin ? `, ${count.ijin}× ijin` : ""}
        </p>
      </div>
      <button type="button" disabled={pending} onClick={() => run(() => restoreEmployee(employee.id))} className={small}>
        {pending ? <Spinner className="h-4 w-4" /> : <FiRotateCcw />} Aktifkan lagi
      </button>
      <button
        type="button"
        disabled={pending}
        aria-label={`Hapus permanen ${employee.name}`}
        onClick={() => {
          if (window.confirm(`Hapus permanen ${employee.name} beserta semua catatan absensinya? Ini tidak bisa dibatalkan.`)) {
            run(() => purgeEmployee(employee.id));
          }
        }}
        className={`${iconButton} hover:text-red-600`}
      >
        {pending ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
      </button>
      {error && <p className="w-full text-sm text-terracotta">{error}</p>}
    </li>
  );
}

// Name plus the opening count: days already worked up to a date (carried over
// from the old book), or 0 from the day THR was paid to start counting again.
function EmployeeForm({
  employee,
  date,
  maxDate,
  onCancel,
  onDone,
}: {
  employee?: Employee;
  date: string;
  maxDate: string | null;
  onCancel: () => void;
  onDone: () => void;
}) {
  const o = employee?.opening;
  const [name, setName] = useState(employee?.name ?? "");
  const [days, setDays] = useState(o?.date ? String(o.days) : "");
  const [asOf, setAsOf] = useState(o?.date ?? shiftDay(date, -1));
  const now = wageNow(employee?.wages ?? []);
  const [wage, setWage] = useState(now ? String(now.amount) : "");
  const [wageFrom, setWageFrom] = useState(date);
  const wageChanged = wage !== (now ? String(now.amount) : "");
  const { pending, error, run } = useAction();
  const hasOpening = days !== "";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            saveEmployee({
              id: employee?.id,
              name,
              openingDays: hasOpening ? Number(days) : 0,
              openingDate: hasOpening ? asOf : null,
              ...(wageChanged ? { wage: Number(wage) ? { amount: Number(wage), from: wageFrom } : null } : {}),
            }),
          onDone,
        );
      }}
      className="space-y-3 rounded-xl border border-brown/15 bg-cream-soft/60 p-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <label className="block min-w-0 sm:col-span-1">
          <span className={labelClass}>Nama</span>
          <input
            type="text"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama karyawan"
            className={inputClass}
            autoFocus
          />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Gaji per hari (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            value={wage ? Number(wage).toLocaleString("id-ID") : ""}
            onChange={(e) => setWage(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, String(WAGE_MAX).length))}
            placeholder="mis. 60.000"
            className={inputClass}
          />
        </label>
        <div className="min-w-0">
          {now && wageChanged && wage && (
            <>
              <span className={labelClass}>Gaji baru mulai</span>
              <DatePicker label="Gaji baru mulai" value={wageFrom} {...yearsAround(wageFrom)} onChange={setWageFrom} />
            </>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 border-t border-brown/10 pt-3 sm:grid-cols-[1fr_1fr_2fr]">
        <label className="block min-w-0">
          <span className={labelClass}>Sudah masuk (hari)</span>
          <input
            type="text"
            inputMode="numeric"
            value={days}
            onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, String(OPENING_MAX).length))}
            placeholder="kosong = karyawan baru"
            className={inputClass}
          />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Sampai tanggal</span>
          <DatePicker label="Sampai tanggal" value={asOf} max={maxDate ?? undefined} {...yearsAround(asOf)} onChange={setAsOf} disabled={!hasOpening} />
        </label>
      </div>
      <p className="text-xs text-ink/60">
        Untuk karyawan lama, isi jumlah hari masuknya sampai tanggal tertentu (mis. 215 hari s/d 31 Des 2026). Hari masuk setelah tanggal itu ditambahkan
        otomatis. Setelah THR dibayar, isi 0 dengan tanggal THR supaya hitungan mulai lagi.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={buttonClass({ variant: "secondary" })}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}
