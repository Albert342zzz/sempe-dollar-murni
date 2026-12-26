"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const TERRACOTTA = "#b8623d";
const INK_SOFT = "#7a6a5c";
const axis = { fontSize: 12, fill: "#6b5a4a" };

const rupiahShort = (v: number) =>
  v >= 1_000 ? `${(v / 1_000).toLocaleString("id-ID", { maximumFractionDigits: v < 10_000 ? 1 : 0 })}rb` : String(Math.round(v));
const rupiahFull = (v: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(v);

// Same pair as the first two colors of SIZE_PIE_COLORS (colorblind-safe).
export const COST_COLOR = "#b5471f";
export const PRICE_COLOR = "#2f7fb0";

// A cost per year, with the selling price next to it when there is one. Years
// without records stay on the axis and leave a gap in the line.
export function YearlyCostChart({
  data,
  costName,
  unit,
}: {
  data: { year: number; cost: number | null; price: number | null; months: number }[];
  costName: string;
  unit: string;
}) {
  const priced = data.some((d) => d.price !== null);
  const dot = (fill: string) => ({ r: 4, fill, stroke: "#fff", strokeWidth: 1.5 });
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#efe6da" vertical={false} />
        <XAxis dataKey="year" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={14} />
        <YAxis tickFormatter={rupiahShort} tick={axis} tickLine={false} axisLine={false} width={48} domain={[0, "auto"]} />
        <Tooltip
          formatter={(v, name) => [`${rupiahFull(Number(v))} / ${unit}`, name]}
          labelFormatter={(year, items) => {
            const months = items?.[0]?.payload?.months;
            return months ? `Tahun ${year} · rata-rata ${months} bulan` : `Tahun ${year}`;
          }}
          contentStyle={{ borderRadius: 12, border: "1px solid #e7ddd0" }}
        />
        {priced && (
          <Line dataKey="price" name="Harga jual" stroke={PRICE_COLOR} strokeWidth={2} dot={dot(PRICE_COLOR)} activeDot={{ r: 6 }} isAnimationActive={false} />
        )}
        <Line dataKey="cost" name={costName} stroke={COST_COLOR} strokeWidth={2} dot={dot(COST_COLOR)} activeDot={{ r: 6 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

// HPP per kg of one flavor, one point per production run.
export function HppTrendChart({
  data,
  current,
}: {
  data: { label: string; perKg: number; kg: number }[];
  current: number | null; // HPP/kg at today's purchase prices
}) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 16, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7ddd0" vertical={false} />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
        <YAxis
          tickFormatter={rupiahShort}
          tick={axis}
          tickLine={false}
          axisLine={false}
          width={48}
          domain={[0, "auto"]}
        />
        <Tooltip
          formatter={(v) => [`${rupiahFull(Number(v))}/kg`, "HPP"]}
          labelFormatter={(label, items) => {
            const kg = items?.[0]?.payload?.kg;
            return kg ? `${label} · ${kg.toLocaleString("id-ID")} kg` : String(label);
          }}
          contentStyle={{ borderRadius: 12, border: "1px solid #e7ddd0" }}
        />
        {current !== null && (
          <ReferenceLine
            y={current}
            stroke={INK_SOFT}
            strokeDasharray="4 4"
            label={{
              value: `Harga beli terbaru ${rupiahShort(current)}/kg`,
              position: "insideTopLeft",
              fontSize: 11,
              fill: INK_SOFT,
            }}
          />
        )}
        <Line
          type="linear"
          dataKey="perKg"
          stroke={TERRACOTTA}
          strokeWidth={2}
          dot={{ r: 4, fill: TERRACOTTA }}
          activeDot={{ r: 6 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
