// The frame of every admin page.
// Phones: like the home (MobileHome), a brown band with sempe rings holding
// one short line, the month switch and optionally a big card, then the
// content on a rounded sheet. The page's name is already in the top bar, so
// the heading is for screen readers only.
// From `md` up: the plain heading, description and switch on the right.
// No server-only code here: client components use it too.

import type { ReactNode } from "react";
import SempeRings from "./SempeRings";

type Props = {
  title: ReactNode;
  description?: ReactNode; // desktop
  short?: ReactNode; // phones: one short sentence (left out when absent)
  nav?: ReactNode; // month / year switch
  hero?: ReactNode; // phones only: a card on the brown band
  className?: string; // outer width limits (desktop)
  children: ReactNode;
};

export default function AdminPage({ title, description, short, nav, hero, className = "", children }: Props) {
  return (
    <div className={`md:p-8 ${className}`}>
      <header className="relative overflow-hidden bg-linear-to-b from-ink via-[#6b3a22] to-terracotta px-4 pt-3 pb-11 md:mb-6 md:overflow-visible md:bg-none md:p-0">
        <SempeRings className="md:hidden" />
        <div className="relative md:flex md:flex-wrap md:items-end md:justify-between md:gap-3">
          <div className="md:max-w-3xl">
            <h1 className="sr-only text-2xl font-semibold text-ink md:not-sr-only">{title}</h1>
            {description && <div className="hidden text-sm text-ink/60 md:block">{description}</div>}
            {short && <p className="text-base text-cream/85 md:hidden">{short}</p>}
          </div>
          {nav && <div className="mt-2 md:mt-0">{nav}</div>}
        </div>
        {hero && <div className="relative mt-3 md:hidden">{hero}</div>}
      </header>
      <div className="relative -mt-6 rounded-t-3xl bg-cream-soft px-4 pt-5 max-md:[&>*:first-child]:mt-0 md:mt-0 md:rounded-none md:bg-transparent md:p-0">{children}</div>
    </div>
  );
}
