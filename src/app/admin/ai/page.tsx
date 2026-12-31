import Link from "next/link";
import { FiAlertTriangle, FiThumbsDown, FiThumbsUp } from "react-icons/fi";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/flavors";
import StatCard, { StatGrid } from "@/components/Admin/StatCard";
import AdminPage from "@/components/Admin/ui/AdminPage";
import { pillClass } from "@/components/Admin/ui/pills";
import AssistantMarkdown from "@/components/Admin/assistant/AssistantMarkdown";
import LinkSpinner from "@/components/LinkSpinner";
import { isDemoMode } from "@/lib/demo/guard";
import { stepLabels, type StepInfo } from "@/lib/assistant/step-labels";
import { byFeature, commonQuestions, isFailure, perDay, photoAccuracy, ratings, summarize, TEXT_DAYS, type Feature } from "@/lib/ai/stats";

export const dynamic = "force-dynamic";

const PERIODS = [7, 30, 90];
const MAX_ROWS = 20_000; // far above the daily limits; keeps the query bounded
const USD_IDR = 16_500; // rough, only to give the dollars a feel

const FEATURE_NAME: Record<Feature, string> = {
  assistant: "Asisten Admin",
  "nota-photo": "Scan Nota",
  chat: "Mbak Sempe (chat pelanggan)",
  recommend: "Rekomendasi rasa",
  insight: "Ringkasan laporan",
};
const PROBLEM: Record<string, string> = {
  rate_limit: "Layanan AI sedang penuh",
  auth: "Kunci API ditolak",
  timeout: "Terlalu lama, diputus",
  unavailable: "Layanan AI bermasalah",
  refusal: "AI menolak menjawab",
  cut: "Jawaban terpotong",
};

const decimal = (n: number, digits: number) => n.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const usd = (n: number) => (n === 0 ? "$0" : `$${decimal(n, n < 0.01 ? 4 : 2)}`);
const seconds = (ms: number | null) => (ms === null ? "–" : `${decimal(ms / 1000, 1)} dtk`);
const percent = (part: number, all: number) => `${Math.round((part / all) * 100)}%`;
const when = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", day: "numeric", month: "short" });

type Talk = { id: string; createdAt: Date; status: string; error: string | null; question: string | null; answer: string | null; steps: unknown; rating: number | null; ms: number };

function TalkItem({ t }: { t: Talk }) {
  const failed = isFailure(t.status);
  return (
    <details className="group px-4 py-3 md:px-6">
      <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden">
        <span className="mt-1 shrink-0 text-lg">
          {failed ? <FiAlertTriangle className="text-red-600" /> : t.rating === -1 ? <FiThumbsDown className="text-red-600" /> : t.rating === 1 ? <FiThumbsUp className="text-olive" /> : <span className="block w-[1em]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium text-ink [overflow-wrap:anywhere] group-open:font-semibold md:text-sm">{t.question ?? "(teks tidak disimpan)"}</span>
          <span className="block text-sm text-ink/60 md:text-xs">
            {when(t.createdAt)} · {failed ? PROBLEM[t.error ?? t.status] ?? "Gagal" : seconds(t.ms)}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-terracotta/10 px-3 py-1 text-base font-medium text-terracotta md:text-sm">
          <span className="group-open:hidden">Lihat</span>
          <span className="hidden group-open:inline">Tutup</span>
        </span>
      </summary>
      <div className="mt-2 rounded-2xl bg-cream-soft p-4 text-base text-ink/90 md:ml-8 md:text-sm">
        {t.answer ? <AssistantMarkdown text={t.answer} /> : <p className="text-ink/60">Tidak ada jawaban.</p>}
        {Array.isArray(t.steps) && t.steps.length > 0 && (
          <p className="mt-3 text-sm text-ink/60 md:text-xs">Data yang dicek: {stepLabels(t.steps as StepInfo[]).map((s) => s.label).join(", ")}</p>
        )}
      </div>
    </details>
  );
}

// Five first; the rest on request, so the page stays short on a phone.
function TalkList({ items }: { items: Talk[] }) {
  const [first, more] = [items.slice(0, 5), items.slice(5)];
  return (
    <div className="divide-y divide-brown/10">
      {first.map((t) => <TalkItem key={t.id} t={t} />)}
      {more.length > 0 && (
        <details className="group/more">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center text-base font-medium text-terracotta group-open/more:hidden md:text-sm [&::-webkit-details-marker]:hidden">
            Tampilkan {more.length} lagi
          </summary>
          <div className="divide-y divide-brown/10">{more.map((t) => <TalkItem key={t.id} t={t} />)}</div>
        </details>
      )}
    </div>
  );
}

const Card = ({ title, note, children, flush }: { title: string; note?: string; children: React.ReactNode; flush?: boolean }) => (
  <section className={`admin-card overflow-hidden ${flush ? "" : "p-4 sm:p-6"}`}>
    <div className={flush ? "border-b border-brown/10 p-4 sm:px-6" : "mb-4"}>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {note && <p className="text-base text-ink/60 md:text-sm">{note}</p>}
    </div>
    {children}
  </section>
);

export default async function AiPage({ searchParams }: { searchParams: Promise<{ hari?: string }> }) {
  const asked = Number((await searchParams).hari);
  const days = PERIODS.includes(asked) ? asked : 30;
  const now = new Date();
  // From midnight (WIB) of the first day shown, so the chart and the totals agree.
  const first = perDay([], days, now)[0].day;
  const since = new Date(`${first}T00:00:00+07:00`);
  const talk = { id: true, createdAt: true, status: true, error: true, question: true, answer: true, steps: true, rating: true, ms: true } as const;
  const inPeriod = { createdAt: { gte: since } };
  const [rows, look, recent] = await Promise.all([
    prisma.aiCall.findMany({
      where: inPeriod,
      select: { createdAt: true, feature: true, status: true, ms: true, costUsd: true, rating: true, outcome: true },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    }),
    prisma.aiCall.findMany({
      where: { ...inPeriod, feature: "assistant", OR: [{ rating: -1 }, { status: { in: ["error", "refusal", "cut"] } }] },
      select: talk,
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.aiCall.findMany({ where: { ...inPeriod, feature: "assistant", question: { not: null } }, select: talk, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);

  const all = summarize(rows);
  const features = byFeature(rows);
  const chart = perDay(rows, days, now);
  const most = Math.max(...chart.map((d) => d.calls), 1);
  const rated = ratings(rows);
  const photo = photoAccuracy(rows);
  const common = commonQuestions(recent.map((r) => r.question ?? ""));

  return (
    <AdminPage
      title="Pemantauan AI"
      description="Biaya, kecepatan, dan kesalahan semua fitur AI, dari pemakaian sungguhan."
      short="Biaya, kecepatan, dan kesalahan fitur AI."
      nav={
        <div className="flex gap-2">
          {PERIODS.map((p) => (
            <Link key={p} href={`/admin/ai?hari=${p}`} aria-current={p === days ? "page" : undefined} className={`${pillClass(p === days)} max-md:flex-1 max-md:justify-center`}>
              <LinkSpinner className="h-4 w-4" />
              {p} hari
            </Link>
          ))}
        </div>
      }
    >
      {all.calls === 0 ? (
        <div className="rounded-2xl border border-dashed border-brown/25 bg-cream p-8 text-center">
          <h2 className="text-lg font-semibold text-ink">Belum ada catatan</h2>
          <p className="mx-auto mt-2 max-w-md text-base text-ink/60 md:text-sm">Setiap kali fitur AI dipakai, biaya dan hasilnya muncul di sini.</p>
        </div>
      ) : (
        <div className="space-y-6">
          <StatGrid className="md:grid-cols-2 lg:grid-cols-4">
            <StatCard label={`Biaya ${days} hari`} value={usd(all.cost)} sub={`sekitar ${formatRupiah(Math.round(all.cost * USD_IDR))}${all.unpriced ? `, ${all.unpriced} panggilan tanpa harga` : ""}`} />
            <StatCard label="Dipakai" value={`${all.calls.toLocaleString("id-ID")} kali`} />
            <StatCard label="Gagal" value={`${all.failed} kali`} sub={`${percent(all.failed, all.calls)} dari semua`} tone={all.failed / all.calls > 0.05 ? "down" : undefined} />
            <StatCard label="Lama menjawab" value={seconds(all.typicalMs)} sub={`95% selesai dalam ${seconds(all.slowMs)}`} />
          </StatGrid>

          <Card title="Pemakaian per hari" note={`Paling ramai ${most} kali sehari.`}>
            <div className={`flex h-36 items-end ${days > 30 ? "gap-px" : "gap-1"}`} role="img" aria-label={`Pemakaian per hari, paling banyak ${most} kali`}>
              {chart.map((d) => (
                <div key={d.day} title={`${shortDay(d.day)}: ${d.calls} kali${d.failed ? `, ${d.failed} gagal` : ""}`} className="flex h-full min-w-0 flex-1 flex-col justify-end hover:bg-brown/5">
                  {d.failed > 0 && <div className="mb-0.5 shrink-0 rounded-t-sm bg-red-600" style={{ height: `${(d.failed / most) * 100}%` }} />}
                  <div className={`shrink-0 bg-terracotta/80 ${d.failed ? "" : "rounded-t-sm"}`} style={{ height: `calc(${((d.calls - d.failed) / most) * 100}% - ${d.failed ? 2 : 0}px)` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between border-t border-brown/15 pt-2 text-sm text-ink/60 md:text-xs">
              <span>{shortDay(chart[0].day)}</span>
              <span className="flex gap-4">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-terracotta/80" /> Berhasil</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> Gagal</span>
              </span>
              <span>Hari ini</span>
            </div>
          </Card>

          <Card title="Per fitur" flush>
            <ul className="divide-y divide-brown/10">
              {features.map((f) => (
                <li key={f.feature} className="px-4 py-3 md:grid md:grid-cols-[2fr_1fr_2fr_2fr_1fr] md:items-baseline md:gap-4 md:px-6 md:text-sm">
                  <p className="flex items-baseline justify-between gap-3 text-base font-semibold text-ink md:text-sm">
                    {FEATURE_NAME[f.feature]}
                    <span className="shrink-0 tabular-nums md:hidden">{usd(f.cost)}</span>
                  </p>
                  <p className="text-base text-ink/70 md:hidden">
                    {f.calls} kali · {seconds(f.typicalMs)}
                    {f.failed > 0 && <span className="font-medium text-red-700"> · {f.failed} gagal</span>}
                  </p>
                  <p className="hidden tabular-nums md:block">{f.calls} kali</p>
                  <p className="hidden tabular-nums md:block">{usd(f.cost)} <span className="text-ink/50">({usd(f.cost / f.calls)}/kali)</span></p>
                  <p className="hidden tabular-nums md:block">{seconds(f.typicalMs)} <span className="text-ink/50">(95%: {seconds(f.slowMs)})</span></p>
                  <p className={`hidden tabular-nums md:block ${f.failed ? "font-medium text-red-700" : "text-ink/50"}`}>{f.failed} gagal</p>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Ketelitian foto nota" note="Hasil bacaan AI dibanding nota yang disimpan admin.">
              {photo.saved === 0 ? (
                <p className="text-base text-ink/60 md:text-sm">Belum ada nota dari foto yang disimpan.</p>
              ) : (
                <dl className="space-y-3 text-base md:text-sm">
                  <Line label="Baris barang tidak diubah" value={`${photo.linesKept} dari ${photo.lines} (${percent(photo.linesKept, photo.lines || 1)})`} />
                  <Line label="Nota disimpan tanpa diubah" value={`${photo.untouched} dari ${photo.saved}`} />
                  <Line label="Diubah padahal tidak ditandai" value={`${photo.unmarked} nota`} bad={photo.unmarked > 0} />
                  <Line label="Foto yang jadi nota" value={`${photo.saved} dari ${photo.photos}`} />
                </dl>
              )}
            </Card>

            <Card title="Penilaian jawaban Asisten" note="Dari tombol jempol di bawah jawaban.">
              {rated.good + rated.bad === 0 ? (
                <p className="text-base text-ink/60 md:text-sm">Belum ada yang dinilai.</p>
              ) : (
                <dl className="space-y-3 text-base md:text-sm">
                  <Line label="Benar" value={`${rated.good}`} />
                  <Line label="Salah" value={`${rated.bad}`} bad={rated.bad > 0} />
                  <Line label="Belum dinilai" value={`${rated.answers - rated.good - rated.bad}`} />
                </dl>
              )}
              {common.length > 0 && (
                <div className="mt-5 border-t border-brown/10 pt-4">
                  <h3 className="text-base font-semibold text-ink md:text-sm">Sering ditanyakan</h3>
                  <ul className="mt-2 space-y-2 text-base text-ink/80 md:text-sm">
                    {common.map((c) => (
                      <li key={c.question} className="flex justify-between gap-3">
                        <span className="min-w-0 [overflow-wrap:anywhere]">{c.question}</span>
                        <span className="shrink-0 text-ink/60 tabular-nums">{c.times} kali</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>

          {look.length > 0 && (
            <Card title="Perlu dilihat" note="Jawaban yang dinilai salah atau gagal. Bahan untuk pertanyaan uji berikutnya." flush>
              <TalkList items={look} />
            </Card>
          )}
          {recent.length > 0 && (
            <Card title="Pertanyaan terakhir" note={isDemoMode() ? "Contoh saja: pertanyaan di versi demo tidak disimpan." : `Teksnya dihapus setelah ${TEXT_DAYS} hari.`} flush>
              <TalkList items={recent.slice(0, 20)} />
            </Card>
          )}
          <p className="px-1 text-sm text-ink/60 md:text-xs">
            Biaya dihitung dari jumlah token, dan panggilan yang gagal tercatat $0. Tagihan resminya ada di Claude Console.
          </p>
        </div>
      )}
    </AdminPage>
  );
}

const Line = ({ label, value, bad }: { label: string; value: string; bad?: boolean }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-ink/70">{label}</dt>
    <dd className={`shrink-0 font-semibold tabular-nums ${bad ? "text-red-700" : "text-ink"}`}>{value}</dd>
  </div>
);
