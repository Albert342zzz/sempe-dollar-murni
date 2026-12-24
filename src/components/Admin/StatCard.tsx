// Summary numbers used across the admin pages; always inside a <StatGrid>.
// Desktop: one card per number. The value's font size follows the card's own
// width (container query units), so long amounts like "Rp 801.233.650" shrink
// to fit and never spill out of the card.
// Phones: the whole group is one card, like the balance card on the home: the
// first number big, the others as "label … value" lines.

import type { ReactNode } from "react";

type Props = {
  label: string;
  value: string;
  sub?: string;
  tone?: "up" | "down";
  className?: string;
};

export function StatGrid({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`max-md:divide-y max-md:divide-brown/10 max-md:overflow-hidden max-md:rounded-3xl max-md:border max-md:border-brown/10 max-md:bg-white max-md:shadow-md max-md:shadow-brown/10 md:grid md:gap-4 ${className}`}
    >
      {children}
    </div>
  );
}

export default function StatCard({ label, value, sub, tone, className = "" }: Props) {
  const color = tone === "up" ? "text-olive" : tone === "down" ? "text-red-600" : "text-ink";
  return (
    <div
      className={`group/stat min-w-0 max-md:flex max-md:flex-wrap max-md:items-baseline max-md:justify-between max-md:gap-x-3 max-md:px-5 max-md:py-3 max-md:first:block max-md:first:py-4 md:@container md:rounded-2xl md:border md:border-brown/15 md:bg-cream md:p-5 ${className}`}
    >
      <p className="text-base text-ink/70 [overflow-wrap:anywhere] md:text-sm md:text-ink/60">{label}</p>
      <p
        className={`leading-tight font-semibold tabular-nums [overflow-wrap:anywhere] max-md:text-lg max-md:group-first/stat:text-[clamp(1.5rem,8vw,2rem)] max-md:group-first/stat:font-bold md:mt-2 md:text-[clamp(0.875rem,10cqw,1.5rem)] ${color}`}
      >
        {value}
      </p>
      {sub && (
        <p className="text-ink/60 [overflow-wrap:anywhere] max-md:w-full max-md:text-right max-md:text-sm max-md:group-first/stat:mt-1 max-md:group-first/stat:text-left md:mt-1 md:text-xs md:text-ink/50">
          {sub}
        </p>
      )}
    </div>
  );
}
