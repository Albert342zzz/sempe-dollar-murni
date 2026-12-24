"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FiArrowDown,
  FiArrowUp,
  FiBriefcase,
  FiChevronDown,
  FiHome,
  FiLayers,
  FiEdit2,
  FiExternalLink,
  FiPlus,
  FiTrash2,
} from "react-icons/fi";
import {
  deleteCategory,
  deleteExpense,
  moveCategory,
  saveCategory,
} from "@/app/admin/cashbook/actions";
import { formatRupiah } from "@/lib/flavors";
import { formatQty } from "@/lib/materials";
import { MONTH_NAMES } from "@/lib/months";
import { defaultEntryDate, type YearMonth } from "@/lib/sales-month";
import {
  GROUP_LABEL,
  byDay,
  summarize,
  yearRecap,
  type CashCategory,
  type CashEntry,
  type ExpenseGroup,
  type RecapCell,
  type Suggestion,
} from "@/lib/cashbook";
import Modal from "@/components/Modal";
import StatCard, { StatGrid } from "./StatCard";
import CashEntryForm, { type StockMaterial } from "./CashEntryForm";
import AdminPage from "./ui/AdminPage";
import { PILL_ROW, pillClass } from "./ui/pills";
import MonthNav, { ymParam } from "./MonthNav";
import { inputClass } from "./MaterialForms";
import Button, { buttonClass } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";

const TABS = [
  { key: "daily", label: "Harian" },
  { key: "recap", label: "Rekap Tahunan" },
  { key: "categories", label: "Kategori" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const rp = (n: number) => formatRupiah(Math.round(n));
const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export default function CashBook({
  ym,
  today,
  maxDate,
  categories,
  entries,
  sales,
  recap,
  yearSales,
  suggestions,
  materials,
}: {
  ym: YearMonth;
  today: string;
  maxDate: string | null;
  categories: CashCategory[];
  entries: CashEntry[];
  sales: number;
  recap: RecapCell[];
  yearSales: { month: number; amount: number }[];
  suggestions: Suggestion[];
  materials: StockMaterial[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<Tab>("daily");
  const [filter, setFilter] = useState<number | null>(null);
  const [editing, setEditing] = useState<CashEntry | null>(null);
  // Phones: the form in a sheet, and the tapped entry with its buttons.
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<CashEntry | null>(null);
  const [deleting, setDeleting] = useState<CashEntry | null>(null);

  const summary = summarize(entries, categories);
  const categoryOf = new Map(categories.map((c) => [c.id, c]));
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  const shown = filter === null ? entries : entries.filter((e) => e.categoryId === filter);
  const days = byDay(shown);

  function run(action: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    start(async () => {
      try {
        const res = await action();
        if (!res.ok) window.alert(res.error ?? "Gagal.");
        else {
          onOk?.();
          router.refresh();
        }
      } catch {
        window.alert("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <AdminPage
      title="Buku Kas"
      description="Catat semua pengeluaran harian, usaha maupun rumah tangga. Pembelian stok bahan baku ikut masuk otomatis."
      nav={<MonthNav basePath="/admin/cashbook" ym={ym} />}
      hero={<MonthCard total={summary.total} business={summary.byGroup.USAHA} household={summary.byGroup.RUMAH} sales={sales} />}
    >
    <div className="space-y-5">
      <Button size="lg" onClick={() => setAdding(true)} className="md:hidden">
        <FiPlus className="text-2xl" /> Catat Pengeluaran
      </Button>

      <div className={PILL_ROW}>
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={pillClass(tab === t.key)}>
            {t.label === "Rekap Tahunan" ? `Rekap ${ym.year}` : t.label}
          </button>
        ))}
      </div>

      {tab === "daily" && (
        <>
          <StatGrid className="max-md:hidden md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Penjualan" value={rp(sales)} sub="dari Catat Penjualan" />
            <StatCard label="Pengeluaran Usaha" value={rp(summary.byGroup.USAHA)} />
            <StatCard label="Pengeluaran Rumah Tangga" value={rp(summary.byGroup.RUMAH)} />
            <StatCard
              label="Total Pengeluaran"
              value={rp(summary.total)}
              sub={`${entries.length} catatan`}
            />
          </StatGrid>

          <section className="hidden admin-card p-5 md:block">
            <h2 className="mb-3 font-semibold text-ink">Catat pengeluaran</h2>
            <CashEntryForm
              key={ymParam(ym)}
              categories={categories}
              suggestions={suggestions}
              materials={materials}
              defaultDate={defaultEntryDate(ym)}
              maxDate={maxDate}
            />
          </section>

          {/* Phones: the categories used this month as filters, with their totals. */}
          {summary.byCategory.size > 0 && (
            <div className={`${PILL_ROW} md:hidden`} role="group" aria-label="Saring kategori">
              <button type="button" onClick={() => setFilter(null)} aria-pressed={filter === null} className={pillClass(filter === null)}>
                Semua
              </button>
              {categories
                .filter((c) => summary.byCategory.has(c.id))
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFilter(filter === c.id ? null : c.id)}
                    aria-pressed={filter === c.id}
                    className={pillClass(filter === c.id)}
                  >
                    {c.name} <span className="font-normal tabular-nums opacity-80">{rp(summary.byCategory.get(c.id) ?? 0)}</span>
                  </button>
                ))}
            </div>
          )}

          <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
            <section className="space-y-3">
              {days.length === 0 ? (
                <p className="admin-card p-10 text-center text-sm text-ink/50">
                  {filter === null
                    ? "Belum ada pengeluaran bulan ini."
                    : `Belum ada catatan ${nameOf.get(filter)} bulan ini.`}
                </p>
              ) : (
                days.map((d) => (
                  <div key={d.date} className="admin-card">
                    <div className="flex items-baseline justify-between gap-3 border-b border-brown/10 px-4 py-2.5 max-md:bg-cream/50 max-md:first:rounded-t-3xl">
                      <span className="text-sm font-semibold text-ink">
                        {dayLabel(d.date)}
                        {d.date === today && (
                          <span className="ml-2 text-xs font-normal text-terracotta">hari ini</span>
                        )}
                      </span>
                      <span className="text-sm font-semibold tabular-nums text-ink">{rp(d.total)}</span>
                    </div>
                    <ul className="divide-y divide-brown/10 md:hidden">
                      {d.entries.map((e) => (
                        <EntryRow key={`${e.source}-${e.id}`} entry={e} category={categoryOf.get(e.categoryId)} onOpen={() => setOpened(e)} />
                      ))}
                    </ul>
                    <ul className="hidden divide-y divide-brown/5 md:block">
                      {d.entries.map((e) => (
                        <li
                          key={`${e.source}-${e.id}`}
                          className="flex items-start gap-3 px-4 py-2.5 text-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-ink">
                              <span className="font-medium">{e.name}</span>
                              {e.qty !== null && (
                                <span className="text-ink/50">
                                  {" "}
                                  · {formatQty(e.qty)}
                                  {e.unit ? ` ${e.unit}` : ""}
                                  {e.unitPrice !== null && ` × ${rp(e.unitPrice)}`}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-ink/50">
                              {nameOf.get(e.categoryId)}
                              {e.source === "stock" && " · stok bahan baku"}
                              {e.note && ` · ${e.note}`}
                            </p>
                          </div>
                          <span className="shrink-0 pt-0.5 font-medium tabular-nums text-ink">
                            {rp(e.amount)}
                          </span>
                          <span className="flex shrink-0">
                            {e.source === "stock" ? (
                              <Link
                                href={`/admin/materials/${e.materialId}`}
                                aria-label={`Buka ${e.name} di Bahan Baku`}
                                title="Ubah di Bahan Baku"
                                className="inline-flex rounded-lg p-2 tap text-ink/40 transition hover:bg-cream-soft hover:text-ink"
                              >
                                <FiExternalLink />
                              </Link>
                            ) : (
                              <>
                                <button
                                  onClick={() => setEditing(e)}
                                  disabled={pending}
                                  aria-label={`Ubah ${e.name}`}
                                  title="Ubah"
                                  className="inline-flex cursor-pointer rounded-lg p-2 tap text-ink/40 transition hover:bg-cream-soft hover:text-ink"
                                >
                                  <FiEdit2 />
                                </button>
                                <button
                                  onClick={() => setDeleting(e)}
                                  disabled={pending}
                                  aria-label={`Hapus ${e.name}`}
                                  title="Hapus"
                                  className="inline-flex cursor-pointer rounded-lg p-2 tap text-ink/40 transition hover:bg-red-50 hover:text-red-500"
                                >
                                  <FiTrash2 />
                                </button>
                              </>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </section>

            <aside className="hidden admin-card p-4 md:block lg:sticky lg:top-4">
              <h2 className="mb-1 font-semibold text-ink">Per kategori</h2>
              <p className="mb-3 text-xs text-ink/50">Klik untuk menyaring daftar.</p>
              {(["USAHA", "RUMAH"] as ExpenseGroup[]).map((g) => (
                <div key={g} className="mb-3 last:mb-0">
                  <p className="flex justify-between border-b border-brown/10 pb-1 text-xs font-semibold uppercase tracking-wide text-ink/60">
                    <span>{GROUP_LABEL[g]}</span>
                    <span className="tabular-nums">{rp(summary.byGroup[g])}</span>
                  </p>
                  <ul className="mt-1">
                    {categories
                      .filter((c) => c.group === g && (!c.archived || summary.byCategory.has(c.id)))
                      .map((c) => {
                        const amount = summary.byCategory.get(c.id) ?? 0;
                        const on = filter === c.id;
                        return (
                          <li key={c.id}>
                            <button
                              onClick={() => setFilter(on ? null : c.id)}
                              aria-pressed={on}
                              className={`flex w-full cursor-pointer justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition ${
                                on ? "bg-terracotta/10 text-ink" : "hover:bg-cream-soft"
                              }`}
                            >
                              <span className={amount ? "text-ink" : "text-ink/45"}>{c.name}</span>
                              <span className={`tabular-nums ${amount ? "text-ink" : "text-ink/35"}`}>
                                {rp(amount)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                </div>
              ))}
              <p className="mt-3 flex justify-between border-t border-brown/15 pt-2 text-sm font-semibold text-ink">
                <span>Total</span>
                <span className="tabular-nums">{rp(summary.total)}</span>
              </p>
              {filter !== null && (
                <button
                  onClick={() => setFilter(null)}
                  className="mt-2 cursor-pointer text-xs font-medium text-terracotta hover:underline"
                >
                  Tampilkan semua
                </button>
              )}
            </aside>
          </div>
        </>
      )}

      {tab === "recap" && (
        <RecapTable year={ym.year} categories={categories} recap={recap} sales={yearSales} />
      )}

      {tab === "categories" && <CategoryManager categories={categories} run={run} pending={pending} />}

      {adding && (
        <Modal title="Catat Pengeluaran" icon={<FiPlus />} onClose={() => setAdding(false)}>
          <CashEntryForm
            categories={categories}
            suggestions={suggestions}
            materials={materials}
            defaultDate={defaultEntryDate(ym)}
            maxDate={maxDate}
            onCancel={() => setAdding(false)}
          />
        </Modal>
      )}

      {opened && (
        <EntrySheet
          entry={opened}
          category={categoryOf.get(opened.categoryId)}
          onClose={() => setOpened(null)}
          onEdit={() => {
            setEditing(opened);
            setOpened(null);
          }}
          onDelete={() => {
            setDeleting(opened);
            setOpened(null);
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Hapus catatan ini?"
          message={
            <>
              <b className="text-ink">{deleting.name}</b>, {rp(deleting.amount)}, {dayLabel(deleting.date)}.
            </>
          }
          pending={pending}
          onConfirm={() => run(() => deleteExpense(deleting.id), () => setDeleting(null))}
          onCancel={() => setDeleting(null)}
        />
      )}

      {editing && (
        <Modal title="Ubah Pengeluaran" icon={<FiEdit2 />} onClose={() => setEditing(null)}>
          <CashEntryForm
            categories={categories}
            suggestions={suggestions}
            materials={materials}
            defaultDate={editing.date}
            maxDate={maxDate}
            entry={editing}
            onDone={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
    </AdminPage>
  );
}

// Phones: the month at a glance, on the brown band (like the home's balance card).
function MonthCard({ total, business, household, sales }: { total: number; business: number; household: number; sales: number }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-cream-soft shadow-xl">
      <div className="px-5 pt-4 pb-3">
        <p className="text-base text-ink/70">Uang keluar bulan ini</p>
        <p className="text-[clamp(1.5rem,8vw,2rem)] leading-tight font-bold tabular-nums text-ink [overflow-wrap:anywhere]">{rp(total)}</p>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-brown/10 border-t border-brown/10">
        {[
          { icon: <FiBriefcase />, label: "Usaha", value: business },
          { icon: <FiHome />, label: "Rumah tangga", value: household },
        ].map((g) => (
          <div key={g.label} className="px-5 py-3">
            <dt className="flex items-center gap-1.5 text-sm text-ink/70">
              <span className="text-terracotta">{g.icon}</span> {g.label}
            </dt>
            <dd className="text-lg font-semibold tabular-nums text-ink">{rp(g.value)}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-baseline justify-between gap-3 border-t border-brown/10 bg-cream/60 px-5 py-3 text-base text-ink/70">
        Penjualan <span className="font-semibold tabular-nums text-olive">{rp(sales)}</span>
      </p>
    </section>
  );
}

function CategoryIcon({ category }: { category?: CashCategory }) {
  const Icon = category?.key === "BAHAN" ? FiLayers : category?.group === "RUMAH" ? FiHome : FiBriefcase;
  return (
    <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-terracotta/10 text-xl text-terracotta">
      <Icon />
    </span>
  );
}

// Phones: one line of the list, like a bank app's transactions; tap to open.
function EntryRow({ entry, category, onOpen }: { entry: CashEntry; category?: CashCategory; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-cream/60">
        <CategoryIcon category={category} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold text-ink">{entry.name}</span>
          <span className="block truncate text-sm text-ink/60">{category?.name}</span>
        </span>
        <span className="shrink-0 text-base font-semibold tabular-nums text-ink">{rp(entry.amount)}</span>
      </button>
    </li>
  );
}

// Phones: the tapped entry in full, with big Ubah / Hapus buttons.
function EntrySheet({
  entry: e,
  category,
  onClose,
  onEdit,
  onDelete,
}: {
  entry: CashEntry;
  category?: CashCategory;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const lines = [
    { label: "Tanggal", value: dayLabel(e.date) },
    { label: "Kategori", value: category?.name ?? "-" },
    ...(e.qty !== null
      ? [{ label: "Jumlah", value: `${formatQty(e.qty)}${e.unit ? ` ${e.unit}` : ""}${e.unitPrice !== null ? ` × ${rp(e.unitPrice)}` : ""}` }]
      : []),
    ...(e.note ? [{ label: "Catatan", value: e.note }] : []),
  ];
  return (
    <Modal title={e.name} onClose={onClose}>
      <p className="text-3xl font-bold tabular-nums text-ink">{rp(e.amount)}</p>
      <dl className="mt-3 divide-y divide-brown/10">
        {lines.map((l) => (
          <div key={l.label} className="flex justify-between gap-4 py-2.5 text-base">
            <dt className="text-ink/60">{l.label}</dt>
            <dd className="min-w-0 text-right font-medium text-ink [overflow-wrap:anywhere]">{l.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 space-y-2">
        {e.source === "stock" ? (
          <>
            <p className="text-sm text-ink/60">Ini pembelian stok, jadi diubah dari menu Bahan Baku.</p>
            <Link href={`/admin/materials/${e.materialId}`} className={buttonClass({ size: "lg" })}>
              <FiExternalLink /> Buka di Bahan Baku
            </Link>
          </>
        ) : (
          <>
            <Button size="lg" onClick={onEdit}>
              <FiEdit2 /> Ubah
            </Button>
            <Button size="lg" variant="dangerOutline" onClick={onDelete}>
              <FiTrash2 /> Hapus
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}

// Month × category totals for a year.
function RecapTable({
  year,
  categories,
  recap,
  sales,
}: {
  year: number;
  categories: CashCategory[];
  recap: RecapCell[];
  sales: { month: number; amount: number }[];
}) {
  const rows = yearRecap(recap, sales);
  const used = categories.filter((c) => !c.archived || recap.some((r) => r.categoryId === c.id));
  const colTotal = (id: number) => rows.reduce((s, r) => s + (r.byCategory.get(id) ?? 0), 0);
  const cell = (n: number) => (n ? rp(n) : <span className="text-ink/25">-</span>);

  const started = rows.filter((r) => r.total || r.sales).reverse();
  return (
    <>
    {/* Phones: one line per month, newest first; tap for its categories. */}
    <div className="admin-card divide-y divide-brown/10 md:hidden">
      {started.length === 0 && <p className="p-8 text-center text-base text-ink/60">Belum ada catatan di {year}.</p>}
      {started.map((r) => (
        <details key={r.month} className="group">
          <summary className="flex min-h-16 list-none items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-ink">{MONTH_NAMES[r.month - 1]}</span>
              <span className="block text-sm text-ink/60">Penjualan {rp(r.sales)}</span>
            </span>
            <span className="text-right">
              <span className="block text-sm text-ink/60">Keluar</span>
              <span className="block text-base font-semibold tabular-nums text-ink">{rp(r.total)}</span>
            </span>
            <FiChevronDown className="shrink-0 text-xl text-ink/40 transition group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="space-y-2 bg-cream/40 px-4 py-3 text-base">
            {used
              .filter((c) => r.byCategory.get(c.id))
              .map((c) => (
                <li key={c.id} className="flex justify-between gap-3">
                  <span className="text-ink/70">{c.name}</span>
                  <span className="tabular-nums text-ink">{rp(r.byCategory.get(c.id) ?? 0)}</span>
                </li>
              ))}
            {r.total === 0 && <li className="text-ink/60">Belum ada pengeluaran.</li>}
          </ul>
        </details>
      ))}
    </div>
    <div className="hidden overflow-x-auto admin-card md:block">
      <table className="w-full min-w-[1100px] text-right text-sm tabular-nums">
        <caption className="px-4 pt-3 text-left text-xs text-ink/60">
          Total per bulan tahun {year}. Penjualan dari Catat Penjualan; Bahan Baku sudah termasuk
          pembelian stok.
        </caption>
        <thead className="border-b border-brown/10 text-xs uppercase tracking-wide text-ink/50">
          <tr>
            <th className="sticky left-0 bg-cream max-md:bg-white px-4 py-3 text-left font-medium">Bulan</th>
            <th className="px-3 py-3 font-medium">Penjualan</th>
            {used.map((c) => (
              <th key={c.id} className="px-3 py-3 font-medium">
                {c.name}
              </th>
            ))}
            <th className="px-4 py-3 font-medium">Total Keluar</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month} className="border-b border-brown/5">
              <td className="sticky left-0 bg-cream max-md:bg-white px-4 py-2.5 text-left font-medium text-ink">
                {MONTH_NAMES[r.month - 1]}
              </td>
              <td className="px-3 py-2.5 text-ink">{cell(r.sales)}</td>
              {used.map((c) => (
                <td key={c.id} className="px-3 py-2.5 text-ink/80">
                  {cell(r.byCategory.get(c.id) ?? 0)}
                </td>
              ))}
              <td className="px-4 py-2.5 font-semibold text-ink">{cell(r.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-brown/15 font-semibold text-ink">
          <tr>
            <td className="sticky left-0 bg-cream max-md:bg-white px-4 py-3 text-left">Total {year}</td>
            <td className="px-3 py-3">{cell(rows.reduce((s, r) => s + r.sales, 0))}</td>
            {used.map((c) => (
              <td key={c.id} className="px-3 py-3">
                {cell(colTotal(c.id))}
              </td>
            ))}
            <td className="px-4 py-3">{cell(rows.reduce((s, r) => s + r.total, 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    </>
  );
}

function CategoryManager({
  categories,
  run,
  pending,
}: {
  categories: CashCategory[];
  run: (action: () => Promise<{ ok: boolean; error?: string }>) => void;
  pending: boolean;
}) {
  const [editing, setEditing] = useState<CashCategory | "new" | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink/60">
          Kategori adalah kolom-kolom buku kas. Ganti nama, tambah, atau arsipkan sesuai kebutuhan.
        </p>
        <button onClick={() => setEditing("new")} className={buttonClass()}>
          <FiPlus /> Tambah Kategori
        </button>
      </div>
      {(["USAHA", "RUMAH"] as ExpenseGroup[]).map((g) => {
        const list = categories.filter((c) => c.group === g);
        return (
          <section key={g} className="admin-card">
            <h2 className="border-b border-brown/10 px-4 py-2.5 text-sm font-semibold text-ink">
              {GROUP_LABEL[g]}
            </h2>
            <ul className="divide-y divide-brown/5">
              {list.map((c, i) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm max-md:flex-wrap">
                  <div className="min-w-0 flex-1 max-md:basis-full">
                    <p className={c.archived ? "text-ink/40 line-through" : "font-medium text-ink"}>
                      {c.name}
                      {c.key && (
                        <span className="ml-2 text-xs font-normal text-ink/50">
                          {c.key === "BAHAN" ? "bawaan · pembelian stok masuk sini" : "bawaan"}
                        </span>
                      )}
                    </p>
                    {c.hint && <p className="text-xs text-ink/50">{c.hint}</p>}
                  </div>
                  <span className="flex shrink-0 max-md:-mt-1 max-md:-ml-3">
                    <button
                      onClick={() => run(() => moveCategory(c.id, -1))}
                      disabled={pending || i === 0}
                      aria-label={`Naikkan ${c.name}`}
                      className="inline-flex cursor-pointer rounded-lg p-2 tap text-ink/40 transition hover:bg-cream-soft hover:text-ink disabled:opacity-30"
                    >
                      <FiArrowUp />
                    </button>
                    <button
                      onClick={() => run(() => moveCategory(c.id, 1))}
                      disabled={pending || i === list.length - 1}
                      aria-label={`Turunkan ${c.name}`}
                      className="inline-flex cursor-pointer rounded-lg p-2 tap text-ink/40 transition hover:bg-cream-soft hover:text-ink disabled:opacity-30"
                    >
                      <FiArrowDown />
                    </button>
                    <button
                      onClick={() => setEditing(c)}
                      disabled={pending}
                      aria-label={`Ubah ${c.name}`}
                      className="inline-flex cursor-pointer rounded-lg p-2 tap text-ink/40 transition hover:bg-cream-soft hover:text-ink"
                    >
                      <FiEdit2 />
                    </button>
                    {!c.key && (
                      <button
                        onClick={() => {
                          if (window.confirm(`Hapus kategori "${c.name}"?`)) run(() => deleteCategory(c.id));
                        }}
                        disabled={pending}
                        aria-label={`Hapus ${c.name}`}
                        className="inline-flex cursor-pointer rounded-lg p-2 tap text-ink/40 transition hover:bg-red-50 hover:text-red-500"
                      >
                        <FiTrash2 />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {editing && (
        <CategoryModal
          category={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CategoryModal({ category, onClose }: { category?: CashCategory; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(category?.name ?? "");
  const [group, setGroup] = useState<ExpenseGroup>(category?.group ?? "RUMAH");
  const [hint, setHint] = useState(category?.hint ?? "");
  const [archived, setArchived] = useState(category?.archived ?? false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      try {
        const res = await saveCategory({ id: category?.id, name, group, hint, archived });
        if (!res.ok) return setError(res.error ?? "Gagal menyimpan.");
        router.refresh();
        onClose();
      } catch {
        setError("Koneksi bermasalah. Coba lagi.");
      }
    });
  }

  return (
    <Modal
      title={category ? "Ubah Kategori" : "Tambah Kategori"}
      icon={category ? <FiEdit2 /> : <FiPlus />}
      onClose={onClose}
      dismissable={!pending}
    >
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Nama</span>
            <input
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </label>
          {!category?.key && (
            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink">Kelompok</span>
              <div className="flex gap-2">
                {(["USAHA", "RUMAH"] as ExpenseGroup[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroup(g)}
                    aria-pressed={group === g}
                    className={pillClass(group === g)}
                  >
                    {GROUP_LABEL[g]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Contoh isi</span>
            <input
              maxLength={120}
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="mis. bensin, oli, ban"
              className={inputClass}
            />
            <span className="mt-1 block text-xs text-ink/50">Muncul di bawah pilihan kategori saat mencatat.</span>
          </label>
          {category && !category.key && (
            <label className="flex items-center gap-2 text-sm text-ink/80">
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
                className="accent-terracotta"
              />
              Arsipkan (tidak muncul lagi saat mencatat, catatan lama tetap ada)
            </label>
          )}
        </fieldset>
        {error && <p className="mt-3 text-sm text-terracotta">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={pending} className={buttonClass({ variant: "secondary" })}>
            Batal
          </button>
          <Button type="submit" loading={pending}>
            Simpan
          </Button>
        </div>
      </form>
    </Modal>
  );
}
