// What a page looks like while its data loads: the brown band, then grey
// blocks where the numbers and the list will be. Used by the loading.tsx of
// each admin page, so a tap shows the new page at once.

import Skeleton from "@/components/Skeleton";
import SempeRings from "./SempeRings";

type Props = {
  nav?: boolean; // has a month / year switch
  hero?: boolean; // has the big card on the band (phones)
  stats?: number; // summary numbers
  actions?: number; // big buttons
  tabs?: number;
  list?: "rows" | "cards" | "form" | "chart";
};

export default function PageSkeleton({ nav, hero, stats = 0, actions = 0, tabs = 0, list = "rows" }: Props) {
  return (
    <div role="status" aria-label="Memuat halaman" className="md:p-8">
      <div className="relative overflow-hidden bg-linear-to-b from-ink via-[#6b3a22] to-terracotta px-4 pt-3 pb-11 md:mb-6 md:bg-none md:p-0">
        <SempeRings className="md:hidden" />
        <div className="relative md:flex md:items-end md:justify-between">
          <div>
            <Skeleton className="h-5 w-56 rounded-md max-md:bg-cream/20 md:h-7 md:w-44" />
            <Skeleton className="mt-2 hidden h-4 w-96 max-w-full rounded-md md:block" />
          </div>
          {nav && <Skeleton className="mt-3 h-12 rounded-2xl max-md:bg-cream-soft/90 md:mt-0 md:h-8 md:w-44 md:rounded-lg" />}
        </div>
        {hero && <div className="relative mt-3 h-44 animate-pulse rounded-3xl bg-cream-soft/90 md:hidden" />}
      </div>

      <div className="relative -mt-6 space-y-5 rounded-t-3xl bg-cream-soft px-4 pt-5 md:mt-0 md:rounded-none md:bg-transparent md:p-0">
        {stats > 0 && (
          <>
            <Skeleton className={`rounded-3xl md:hidden ${stats > 2 ? "h-52" : "h-32"}`} />
            <div className="hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: stats }, (_, i) => (
                <Skeleton key={i} className="h-28 rounded-2xl" />
              ))}
            </div>
          </>
        )}
        {actions > 0 && (
          <div className="space-y-2 md:flex md:gap-2 md:space-y-0">
            {Array.from({ length: actions }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-2xl md:h-10 md:w-40 md:rounded-lg" />
            ))}
          </div>
        )}
        {tabs > 0 && (
          <div className="flex gap-2 overflow-hidden">
            {Array.from({ length: tabs }, (_, i) => (
              <Skeleton key={i} className="h-11 w-28 shrink-0 rounded-full md:h-9" />
            ))}
          </div>
        )}
        {list === "chart" && <Skeleton className="h-72 rounded-3xl md:rounded-2xl" />}
        {list === "form" && <Skeleton className="h-96 rounded-3xl md:rounded-2xl" />}
        {(list === "rows" || list === "chart") && (
          <div className="admin-card divide-y divide-brown/10">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 px-4 py-4">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3 rounded" />
                  <Skeleton className="h-3 w-1/3 rounded" />
                </div>
                <Skeleton className="h-4 w-20 rounded" />
              </div>
            ))}
          </div>
        )}
        {list === "cards" && (
          <div className="space-y-3 md:grid md:grid-cols-2 md:gap-4 md:space-y-0">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-3xl md:rounded-2xl" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
