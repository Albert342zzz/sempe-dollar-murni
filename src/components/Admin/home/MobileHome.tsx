// The phone's home (/admin on small screens), laid out like a bank app: a
// greeting and the big balance card on a themed background, then the
// round shortcuts. The full sales dashboard is one tap away ("Dashboard").

import { currentAccount } from "@/lib/admin-account";
import { loadHomeSummary } from "@/lib/home-data";
import { longDate } from "@/lib/nota";
import { BalanceCard, HomeShortcuts, ReminderBanner } from "./HomeParts";

// The theme: ring-shaped "dollar" sempe drawn as soft rings on the brand brown.
function SempeRings() {
  const rings = [
    { cx: 340, cy: 30, r: 70, w: 26 },
    { cx: 300, cy: 150, r: 34, w: 13 },
    { cx: 30, cy: 190, r: 48, w: 18 },
    { cx: 140, cy: -10, r: 26, w: 10 },
  ];
  return (
    <svg aria-hidden viewBox="0 0 390 260" preserveAspectRatio="xMidYMin slice" className="pointer-events-none absolute inset-0 h-full w-full">
      {rings.map((c) => (
        <circle key={`${c.cx}-${c.cy}`} cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="#f4ebe1" strokeOpacity="0.09" strokeWidth={c.w} />
      ))}
      {rings.map((c) => (
        <circle key={`d-${c.cx}-${c.cy}`} cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="#f4ebe1" strokeOpacity="0.12" strokeWidth="1.5" strokeDasharray="2 7" />
      ))}
    </svg>
  );
}

export default async function MobileHome() {
  const [account, summary] = await Promise.all([currentAccount(), loadHomeSummary()]);
  return (
    <div>
      <h1 className="sr-only">Beranda</h1>
      <div className="relative overflow-hidden bg-linear-to-b from-ink via-[#6b3a22] to-terracotta px-4 pt-5 pb-12">
        <SempeRings />
        <div className="relative">
          <p className="text-xl text-cream">
            Halo, <span className="font-semibold">{account.name}</span>
          </p>
          <p className="text-base text-cream/75">{longDate(summary.today)}</p>
          <div className="mt-4">
            <BalanceCard cash={summary.cash} accountCount={summary.accountCount} salesToday={summary.salesToday} notaToday={summary.notaToday} />
          </div>
        </div>
      </div>

      <div className="relative -mt-6 space-y-5 rounded-t-3xl bg-cream-soft px-4 pt-6">
        <ReminderBanner />
        <section aria-labelledby="home-menu">
          <h2 id="home-menu" className="mb-3 text-xl font-semibold text-ink">
            Menu Utama
          </h2>
          <HomeShortcuts />
        </section>
      </div>
    </div>
  );
}

export function MobileHomeSkeleton() {
  return (
    <div aria-hidden>
      <div className="bg-linear-to-b from-ink via-[#6b3a22] to-terracotta px-4 pt-5 pb-12">
        <div className="h-6 w-40 rounded bg-cream/20" />
        <div className="mt-2 h-4 w-52 rounded bg-cream/15" />
        <div className="mt-4 h-56 rounded-3xl bg-cream-soft/90" />
      </div>
      <div className="relative -mt-6 grid grid-cols-3 gap-4 rounded-t-3xl bg-cream-soft px-4 pt-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="mx-auto h-16 w-16 rounded-full bg-terracotta/10" />
        ))}
      </div>
    </div>
  );
}
