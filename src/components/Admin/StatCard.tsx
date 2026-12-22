// Summary number card used across the admin pages.
// The value's font size follows the card's own width (container query units),
// so long amounts like "Rp 801.233.650" shrink to fit a narrow phone card and
// stay large on desktop. As a last resort the value may break onto a new line,
// so it never spills out of the card.

type Props = {
  label: string;
  value: string;
  sub?: string;
  tone?: "up" | "down";
  className?: string;
};

export default function StatCard({ label, value, sub, tone, className = "" }: Props) {
  const color = tone === "up" ? "text-olive" : tone === "down" ? "text-red-600" : "text-ink";
  return (
    <div className={`@container min-w-0 rounded-2xl border border-brown/15 bg-cream p-4 sm:p-5 ${className}`}>
      <p className="text-sm text-ink/60 [overflow-wrap:anywhere]">{label}</p>
      <p
        className={`mt-1 text-[clamp(0.875rem,10cqw,1.5rem)] leading-tight font-semibold tabular-nums [overflow-wrap:anywhere] sm:mt-2 ${color}`}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-ink/50 [overflow-wrap:anywhere]">{sub}</p>}
    </div>
  );
}
