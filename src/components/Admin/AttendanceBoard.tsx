"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiBookOpen, FiCheck, FiEdit2, FiPlus, FiSave, FiTrash2, FiX } from "react-icons/fi";
import { formatRupiah } from "@/lib/flavors";
import { dayWage, nextStatus, STATUS, STATUS_ORDER, wageNote, type AttendanceStatus } from "@/lib/attendance";
import type { YearMonth } from "@/lib/sales-month";
import { deleteEmployee, recordWages, saveEmployee, setAttendance, type AttendanceResult } from "@/app/admin/attendance/actions";
import { inputClass, primaryButton, secondaryButton } from "@/components/Admin/MaterialForms";
import StatCard from "@/components/Admin/StatCard";
import Spinner from "@/components/Spinner";

export type EmployeeRow = { id: number; name: string; dailyWage: number; active: boolean; note: string };
type Mark = { employeeId: number; date: string; status: AttendanceStatus };

const WEEKDAY = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const labelClass = "mb-1 block text-xs font-medium text-ink/60";
const small = `${secondaryButton} min-h-9 px-3 py-1.5 text-xs`;
const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function AttendanceBoard({
  ym,
  days,
  maxDate,
  employees,
  inactive,
  marks: initialMarks,
  recorded,
}: {
  ym: YearMonth;
  days: number;
  maxDate: string | null;
  employees: EmployeeRow[];
  inactive: EmployeeRow[];
  marks: Mark[];
  recorded: Record<string, number>; // date -> amount already in the cash book
}) {
  const router = useRouter();
  const [marks, setMarks] = useState(() => new Map(initialMarks.map((m) => [`${m.employeeId}|${m.date}`, m.status])));
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const prefix = `${ym.year}-${String(ym.month).padStart(2, "0")}`;
  const dates = Array.from({ length: days }, (_, i) => `${prefix}-${String(i + 1).padStart(2, "0")}`);
  const wageOf = useMemo(() => {
    const m = new Map(employees.map((e) => [e.id, e.dailyWage]));
    return (id: number) => m.get(id) ?? 0;
  }, [employees]);

  const perDay = dates.map((date) => {
    const dayMarks = employees.flatMap((e) => {
      const status = marks.get(`${e.id}|${date}`);
      return status ? [{ employeeId: e.id, status }] : [];
    });
    return { date, ...dayWage(dayMarks, wageOf), saved: recorded[date] };
  });
  const payable = perDay.filter((d) => d.total > 0 || d.saved != null);
  const stale = payable.filter((d) => d.saved !== d.total);
  const doneEditing = () => {
    setEditing(null);
    router.refresh();
  };
  const monthTotal = perDay.reduce((s, d) => s + d.total, 0);
  const savedTotal = Object.values(recorded).reduce((s, v) => s + v, 0);

  function toggle(employeeId: number, date: string) {
    const key = `${employeeId}|${date}`;
    const before = marks.get(key) ?? null;
    const after = nextStatus(before);
    const apply = (s: AttendanceStatus | null) =>
      setMarks((m) => {
        const n = new Map(m);
        if (s) n.set(key, s);
        else n.delete(key);
        return n;
      });
    apply(after);
    setAttendance(employeeId, date, after)
      .then((res) => {
        if (!res.ok) {
          apply(before);
          window.alert(res.error ?? "Gagal menyimpan.");
        }
      })
      .catch(() => {
        apply(before);
        window.alert("Koneksi bermasalah. Coba lagi.");
      });
  }

  function record(list: string[]) {
    setMessage(null);
    start(async () => {
      try {
        const res = await recordWages(list);
        if (!res.ok) window.alert(res.error ?? "Gagal.");
        else {
          setMessage(res.recorded ? `${res.recorded} hari upah tercatat di Buku Kas.` : "Buku Kas sudah diperbarui.");
          router.refresh();
        }
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Karyawan aktif" value={`${employees.filter((e) => e.active).length} orang`} />
        <StatCard label="Hari kerja" value={`${perDay.reduce((s, d) => s + d.workers, 0).toLocaleString("id-ID")} hari`} sub="setengah hari dihitung ½" />
        <StatCard label="Upah bulan ini" value={formatRupiah(monthTotal)} sub="dari absensi" />
        <StatCard
          label="Sudah di Buku Kas"
          value={formatRupiah(savedTotal)}
          sub={stale.length ? `${stale.length} hari belum dicatat / berubah` : "semua sudah dicatat"}
          tone={stale.length ? "down" : undefined}
        />
      </div>

      {/* Employees */}
      <section className="rounded-2xl border border-brown/15 bg-cream p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">Karyawan</h2>
          <div className="flex gap-2">
            {inactive.length > 0 && (
              <button type="button" onClick={() => setShowInactive((v) => !v)} className={small}>
                {showInactive ? "Sembunyikan" : `Nonaktif (${inactive.length})`}
              </button>
            )}
            {editing !== "new" && (
              <button type="button" onClick={() => setEditing("new")} className={small}>
                <FiPlus /> Tambah karyawan
              </button>
            )}
          </div>
        </div>
        {editing === "new" && <EmployeeForm onCancel={() => setEditing(null)} onDone={doneEditing} />}
        {employees.length === 0 && editing !== "new" ? (
          <p className="text-sm text-ink/60">Belum ada karyawan. Tambahkan dulu, lalu isi absensinya di bawah.</p>
        ) : (
          <ul className="divide-y divide-brown/10">
            {[...employees, ...(showInactive ? inactive : [])].map((e) =>
              editing === e.id ? (
                <li key={e.id} className="py-2">
                  <EmployeeForm row={e} onCancel={() => setEditing(null)} onDone={doneEditing} />
                </li>
              ) : (
                <EmployeeItem key={e.id} row={e} onEdit={() => setEditing(e.id)} onDone={() => router.refresh()} />
              ),
            )}
          </ul>
        )}
      </section>

      {/* Grid */}
      {employees.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap gap-2 text-xs">
            {STATUS_ORDER.map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5 text-ink/70">
                <span className={`inline-flex h-5 w-5 items-center justify-center rounded font-semibold ${STATUS[s].className}`}>{STATUS[s].short}</span>
                {STATUS[s].label}
              </span>
            ))}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-brown/15 bg-cream">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="text-ink/60">
                  <th className="sticky left-0 z-10 bg-cream px-3 py-2 text-left font-medium">Nama</th>
                  {dates.map((d) => {
                    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                    return (
                      <th key={d} className={`px-0.5 py-2 text-center font-medium ${wd === 0 ? "text-terracotta" : ""}`}>
                        <span className="block text-[10px] font-normal">{WEEKDAY[wd]}</span>
                        {Number(d.slice(8))}
                      </th>
                    );
                  })}
                  <th className="px-3 py-2 text-right font-medium">Hari</th>
                  <th className="px-3 py-2 text-right font-medium">Upah</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => {
                  let worked = 0;
                  for (const d of dates) {
                    const s = marks.get(`${e.id}|${d}`);
                    if (s) worked += STATUS[s].factor;
                  }
                  return (
                    <tr key={e.id} className="border-t border-brown/10">
                      <th className="sticky left-0 z-10 max-w-36 truncate bg-cream px-3 py-1.5 text-left font-medium text-ink" title={e.name}>
                        {e.name}
                        {!e.active && <span className="ml-1 font-normal text-ink/40">(nonaktif)</span>}
                      </th>
                      {dates.map((d) => {
                        const s = marks.get(`${e.id}|${d}`);
                        const future = maxDate != null && d > maxDate;
                        return (
                          <td key={d} className="px-0.5 py-1 text-center">
                            <button
                              type="button"
                              disabled={future}
                              onClick={() => toggle(e.id, d)}
                              title={`${e.name}, ${dayLabel(d)}: ${s ? STATUS[s].label : "kosong"}`}
                              aria-label={`${e.name} ${dayLabel(d)}: ${s ? STATUS[s].label : "kosong"}`}
                              className={`h-7 w-7 cursor-pointer rounded font-semibold transition disabled:cursor-not-allowed disabled:opacity-30 ${
                                s ? STATUS[s].className : "border border-brown/15 text-ink/30 hover:bg-cream-soft"
                              }`}
                            >
                              {s ? STATUS[s].short : ""}
                            </button>
                          </td>
                        );
                      })}
                      <td className="px-3 py-1.5 text-right tabular-nums text-ink">{worked.toLocaleString("id-ID")}</td>
                      <td className="px-3 py-1.5 text-right font-medium tabular-nums text-ink">{formatRupiah(Math.round(worked * e.dailyWage))}</td>
                    </tr>
                  );
                })}
                <tr className="border-t border-brown/20 text-ink/60">
                  <th className="sticky left-0 z-10 bg-cream px-3 py-1.5 text-left font-medium">Orang</th>
                  {perDay.map((d) => (
                    <td key={d.date} className="px-0.5 py-1.5 text-center tabular-nums">
                      {d.workers ? d.workers.toLocaleString("id-ID") : ""}
                    </td>
                  ))}
                  <td />
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-ink">{formatRupiah(monthTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Wages per day */}
      {payable.length > 0 && (
        <section className="rounded-2xl border border-brown/15 bg-cream p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-ink">Upah harian ke Buku Kas</h2>
              <p className="text-xs text-ink/60">Masuk ke kategori &quot;Upah Karyawan&quot;. Kalau absensi diubah, klik Perbarui.</p>
            </div>
            {stale.length > 0 && (
              <button type="button" disabled={pending} onClick={() => record(stale.map((d) => d.date))} className={primaryButton}>
                {pending ? <Spinner className="h-4 w-4" /> : <FiBookOpen />} Catat semua ({stale.length})
              </button>
            )}
          </div>
          {message && <p className="mb-2 text-sm text-olive">{message}</p>}
          <ul className="divide-y divide-brown/10">
            {payable.map((d) => {
              const synced = d.saved === d.total;
              return (
                <li key={d.date} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                  <span className="w-28 font-medium text-ink">{dayLabel(d.date)}</span>
                  <span className="min-w-0 flex-1 text-ink/60">{d.total ? wageNote(d.full, d.half) : "tidak ada yang dibayar"}</span>
                  <span className="font-medium tabular-nums text-ink">{formatRupiah(d.total)}</span>
                  {synced ? (
                    <span className="inline-flex w-28 items-center justify-end gap-1 text-xs text-olive">
                      <FiCheck /> Tercatat
                    </span>
                  ) : (
                    <span className="flex w-28 justify-end">
                      <button type="button" disabled={pending} onClick={() => record([d.date])} className={small}>
                        {d.saved == null ? "Catat" : d.total ? "Perbarui" : "Hapus"}
                      </button>
                    </span>
                  )}
                  {!synced && d.saved != null && (
                    <span className="w-full text-xs text-brown">Di Buku Kas tercatat {formatRupiah(d.saved)}.</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<AttendanceResult>, onOk: () => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if (res.ok) onOk();
        else setError(res.error ?? "Gagal menyimpan.");
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  };
  return { pending, error, run };
}

function EmployeeItem({ row, onEdit, onDone }: { row: EmployeeRow; onEdit: () => void; onDone: () => void }) {
  const { pending, error, run } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className={`truncate font-medium ${row.active ? "text-ink" : "text-ink/50"}`}>
          {row.name}
          {!row.active && <span className="ml-1 text-xs font-normal">(nonaktif)</span>}
        </p>
        <p className="text-xs text-ink/60">
          {formatRupiah(row.dailyWage)} / hari{row.note && ` · ${row.note}`}
        </p>
      </div>
      <div className="flex gap-1">
        {!row.active && (
          <button type="button" disabled={pending} onClick={() => run(() => saveEmployee({ ...row, active: true }), onDone)} className={small}>
            Aktifkan
          </button>
        )}
        <button type="button" onClick={onEdit} aria-label={`Ubah ${row.name}`} className="rounded-lg p-2 text-ink/60 transition hover:bg-cream-soft hover:text-ink">
          <FiEdit2 />
        </button>
        {row.active && (
          <button
            type="button"
            disabled={pending}
            aria-label={`Hapus ${row.name}`}
            onClick={() => {
              if (window.confirm(`Hapus "${row.name}"? Kalau sudah punya absensi, karyawan hanya dinonaktifkan.`)) run(() => deleteEmployee(row.id), onDone);
            }}
            className="rounded-lg p-2 text-ink/60 transition hover:bg-cream-soft hover:text-red-600"
          >
            {pending ? <Spinner className="h-4 w-4" /> : <FiTrash2 />}
          </button>
        )}
      </div>
      {error && <p className="w-full text-sm text-terracotta">{error}</p>}
    </li>
  );
}

function EmployeeForm({ row, onCancel, onDone }: { row?: EmployeeRow; onCancel: () => void; onDone: () => void }) {
  const [name, setName] = useState(row?.name ?? "");
  const [wage, setWage] = useState(row ? String(row.dailyWage) : "");
  const [note, setNote] = useState(row?.note ?? "");
  const { pending, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveEmployee({ id: row?.id, name, dailyWage: Number(wage) || 0, active: row?.active ?? true, note }), onDone);
      }}
      className="mb-3 space-y-3 rounded-xl border border-brown/15 bg-cream-soft/60 p-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block min-w-0">
          <span className={labelClass}>Nama</span>
          <input type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoFocus />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Upah per hari (Rp)</span>
          <input
            type="text"
            inputMode="numeric"
            required
            value={wage}
            onChange={(e) => setWage(e.target.value.replace(/\D/g, "").slice(0, 8))}
            placeholder="mis. 60000"
            className={inputClass}
          />
        </label>
        <label className="block min-w-0">
          <span className={labelClass}>Catatan</span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" className={inputClass} />
        </label>
      </div>
      {row && <p className="text-xs text-ink/60">Upah baru berlaku untuk hari yang dicatat/diperbarui ke Buku Kas setelah ini.</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={pending} className={secondaryButton}>
          <FiX /> Batal
        </button>
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? <Spinner className="h-4 w-4" /> : <FiSave />} Simpan
        </button>
      </div>
      {error && <p className="text-sm text-terracotta">{error}</p>}
    </form>
  );
}
