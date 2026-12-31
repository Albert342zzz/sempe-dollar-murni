// The phone's home (/admin on small screens), laid out like a bank app: a
// greeting and the big balance card on a themed background, then the two
// things recorded most (sale, expense) and the round shortcuts. The full sales dashboard is one tap away ("Dashboard").

import { currentAccount } from "@/lib/admin-account";
import { loadHomeSummary } from "@/lib/home-data";
import { longDate } from "@/lib/nota";
import RecordChoices from "@/components/Admin/RecordChoices";
import SempeRings from "@/components/Admin/ui/SempeRings";
import { BalanceCard, HomeShortcuts, ReminderBanner } from "./HomeParts";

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
            <BalanceCard kas={summary.kas} salesToday={summary.salesToday} notaToday={summary.notaToday} />
          </div>
        </div>
      </div>

      <div className="relative -mt-6 space-y-5 rounded-t-3xl bg-cream-soft px-4 pt-6">
        <section aria-label="Catat">
          <RecordChoices side />
        </section>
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
