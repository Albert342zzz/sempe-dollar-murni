// Human labels for the tools the assistant used ("Penjualan November 2026"),
// shown under each answer so the admin can see which data it looked at.
// Pure, safe for the browser (no database imports).

import { monthLabel } from "@/lib/months";

export type StepInfo = { tool: string; input: unknown; ok: boolean };

const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : null);

export function stepLabel(step: StepInfo): string {
  const input = (step.input ?? {}) as Record<string, unknown>;
  switch (step.tool) {
    case "get_sales_summary": {
      const year = num(input.year);
      const month = num(input.month);
      if (!year) return "Penjualan";
      return month && month >= 1 && month <= 12 ? `Penjualan ${monthLabel(month, year)}` : `Penjualan tahun ${year}`;
    }
    default:
      return step.tool.replace(/^get_/, "").replace(/_/g, " ");
  }
}

// Same data asked twice (a retry) is shown once.
export function stepLabels(steps: StepInfo[]): { label: string; ok: boolean }[] {
  const seen = new Map<string, boolean>();
  for (const s of steps) {
    const label = stepLabel(s);
    seen.set(label, (seen.get(label) ?? false) || s.ok);
  }
  return [...seen].map(([label, ok]) => ({ label, ok }));
}
