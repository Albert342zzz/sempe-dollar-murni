import Link from "next/link";
import AdminPage from "@/components/Admin/ui/AdminPage";
import { textLink } from "@/components/Button";
import SeasonPlanForm from "@/components/Admin/SeasonPlanForm";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import { formatRupiah } from "@/lib/flavors";
import { formatDay, formatQty, packsToBuy, todayWib } from "@/lib/materials";
import { monthLabel } from "@/lib/months";
import { daysBetween, type SeasonSales } from "@/lib/season";
import { loadSeason } from "@/lib/season-data";

export const dynamic = "force-dynamic";

const DESCRIPTION = "Target resep sampai Lebaran, berapa yang sudah jadi, dan bahan yang masih harus dibeli.";

function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-full bg-brown/10">
      <div className="h-full rounded-full bg-olive" style={{ width: `${percent}%` }} />
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="admin-card">
      <div className="p-4 sm:p-5">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {note && <p className="text-base text-ink/60 md:text-sm">{note}</p>}
      </div>
      <ul className="divide-y divide-brown/10 border-t border-brown/10">{children}</ul>
    </section>
  );
}

function PastSeasons({ past }: { past: SeasonSales[] }) {
  if (past.length === 0) return null;
  const top = Math.max(...past.map((p) => p.amount), 1);
  return (
    <Section title="Penjualan musim lalu" note="Bulan Lebaran dan dua bulan sebelumnya.">
      {past.map((p) => (
        <li key={p.year} className="px-4 py-3 sm:px-5">
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-base">
            <span className="font-medium text-ink">Lebaran {p.year}</span>
            <span className="font-semibold tabular-nums text-ink">{formatRupiah(p.amount)}</span>
          </div>
          <Bar percent={Math.round((p.amount / top) * 100)} label={`Penjualan Lebaran ${p.year} dibanding musim tertinggi`} />
        </li>
      ))}
    </Section>
  );
}

export default async function SeasonPage() {
  const today = todayWib();
  const season = await loadSeason(today);
  if (!season) {
    return (
      <AdminPage title="Rencana Lebaran" description={DESCRIPTION} short="Target produksi sampai Lebaran.">
        <p className="admin-card p-6 text-base text-ink/70">Tanggal Lebaran berikutnya belum ada di aplikasi.</p>
      </AdminPage>
    );
  }

  const { year, flavors, past } = season;
  if (!season.plan) {
    return (
      <AdminPage title={`Rencana Lebaran ${year}`} description={DESCRIPTION} short="Target produksi sampai Lebaran.">
        <div className="space-y-6">
          <div className="admin-card space-y-4 p-6 text-center">
            <p className="text-lg text-ink">
              Lebaran {year} sekitar <b>{formatDay(season.empty.lebaran)}</b>, {daysBetween(today, season.empty.lebaran)} hari lagi.
            </p>
            <p className="text-base text-ink/70 md:text-sm">Isi mau buat berapa resep tiap rasa. Yang sudah jadi dihitung dari Catat Produksi.</p>
            <SeasonPlanForm plan={season.empty} flavors={flavors} isNew />
          </div>
          <PastSeasons past={past} />
        </div>
      </AdminPage>
    );
  }

  const { plan, progress: p, shopping } = season;
  const name = new Map(flavors.map((f) => [f.id, f.name]));
  const buy = shopping.rows.filter((r) => r.toBuy > 0);
  const cost = buy.reduce((s, r) => s + (r.cost ?? 0), 0);
  const unpriced = buy.filter((r) => r.cost === null).length;
  const pace =
    p.left === 0 ? "Target sudah tercapai" : p.perDay === null ? "Lebaran sudah tiba" : `Perlu ${formatQty(p.perDay)} resep per hari`;

  return (
    <AdminPage
      title={`Rencana Lebaran ${year}`}
      description={DESCRIPTION}
      short={`Lebaran ${formatDay(plan.lebaran)}, ${p.daysLeft} hari lagi.`}
      hero={
        <div className="rounded-3xl bg-cream-soft p-5 shadow-lg">
          <p className="text-base text-ink/70">Sudah jadi</p>
          <p className="text-3xl font-bold tabular-nums text-ink">
            {formatQty(p.done)} <span className="text-lg font-medium text-ink/70">dari {formatQty(p.target)} resep</span>
          </p>
          <div className="my-3">
            <Bar percent={p.percent} label="Target tercapai" />
          </div>
          <p className="text-lg font-semibold text-ink">{pace}</p>
          {p.left > 0 && <p className="text-base text-ink/70">2 minggu terakhir {formatQty(p.recentPerDay)} per hari</p>}
        </div>
      }
    >
      <div className="space-y-6">
        <StatGrid className="max-md:hidden md:grid-cols-4">
          <StatCard label="Sudah jadi" value={`${formatQty(p.done)} resep`} sub={`${p.percent}% dari target ${formatQty(p.target)}`} />
          <StatCard label="Kurang" value={`${formatQty(p.left)} resep`} sub={pace} />
          <StatCard label="Menuju Lebaran" value={`${p.daysLeft} hari`} sub={formatDay(plan.lebaran)} />
          <StatCard label="2 minggu terakhir" value={`${formatQty(p.recentPerDay)} / hari`} sub="rata-rata resep" />
        </StatGrid>

        <SeasonPlanForm plan={plan} flavors={flavors} />

        <Section title="Per rasa">
          {p.flavors.map((f) => (
            <li key={f.flavorId} className="px-4 py-3 sm:px-5">
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-base">
                <span className="font-medium text-ink">{name.get(f.flavorId) ?? "Rasa dihapus"}</span>
                <span className="tabular-nums text-ink/70">
                  <b className="text-ink">{formatQty(f.done)}</b>
                  {f.target > 0 ? ` / ${formatQty(f.target)} resep` : " resep, tanpa target"}
                </span>
              </div>
              {f.target > 0 && <Bar percent={Math.min(100, Math.floor((f.done / f.target) * 100))} label={`Target ${name.get(f.flavorId) ?? ""}`} />}
            </li>
          ))}
        </Section>

        {p.left > 0 && (
          <Section
            title="Bahan yang masih harus dibeli"
            note={
              buy.length === 0
                ? "Stok bahan cukup sampai target tercapai."
                : `Perkiraan ${formatRupiah(cost)}, belum termasuk kemasan${unpriced > 0 ? ` dan ${unpriced} bahan tanpa harga` : ""}.`
            }
          >
            {buy.map((r) => (
              <li key={r.material.id}>
                <Link href={`/admin/materials/${r.material.id}`} className="flex items-baseline justify-between gap-3 px-4 py-3 text-base hover:bg-cream-soft sm:px-5">
                  <span className="min-w-0 font-medium text-ink">{r.material.name}</span>
                  <span className="shrink-0 text-right">
                    <b className="block text-terracotta tabular-nums">
                      {r.material.pack ? `${packsToBuy(r.toBuy, r.material.pack)} ${r.material.pack.name}` : `${formatQty(Math.ceil(r.toBuy * 10) / 10)} ${r.material.unit}`}
                    </b>
                    <span className="text-sm text-ink/60 tabular-nums">{r.cost === null ? "Belum ada harga" : formatRupiah(Math.round(r.cost))}</span>
                  </span>
                </Link>
              </li>
            ))}
            {shopping.noRecipe.length > 0 && (
              <li className="px-4 py-3 text-base text-ink/70 sm:px-5">
                Belum terhitung karena resepnya kosong: {shopping.noRecipe.map((id) => name.get(id) ?? id).join(", ")}.{" "}
                <Link href="/admin/recipes" className={textLink}>
                  Isi resep
                </Link>
              </li>
            )}
          </Section>
        )}

        {p.months.length > 0 && (
          <Section title="Per bulan" note="Yang tercatat di Catat Produksi.">
            {p.months.map((m) => (
              <li key={m.month} className="flex justify-between gap-3 px-4 py-3 text-base sm:px-5">
                <span className="text-ink">{monthLabel(Number(m.month.slice(5)), Number(m.month.slice(0, 4)))}</span>
                <b className="tabular-nums text-ink">{formatQty(m.batches)} resep</b>
              </li>
            ))}
          </Section>
        )}

        <PastSeasons past={past} />
      </div>
    </AdminPage>
  );
}
