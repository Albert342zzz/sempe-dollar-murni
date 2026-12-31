"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";

const TERRACOTTA = "#b8623d";
const OLIVE = "#7c8a4e";

// Categorical palette for the pie (validated colorblind-safe).
export const SIZE_PIE_COLORS = [
  "#b5471f", // terracotta
  "#2f7fb0", // blue
  "#e0a615", // amber
  "#7b4fa3", // purple
  "#4a9a3f", // green
  "#c74a86", // magenta
];

const rupiahShort = (v: number) => {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}M`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}jt`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}rb`;
  return String(v);
};

const rupiahFull = (v: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(v);

const axis = { fontSize: 12, fill: "#6b5b4d" };

// Horizontal bar chart for per-category breakdown (flavor / size / product).
export function BreakdownChart({
  data,
}: {
  data: { label: string; amount: number; qty: number }[];
}) {
  if (data.length === 0) {
    return <p className="text-sm text-ink/50">Belum ada data penjualan.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={Math.max(data.length * 40, 120)}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e7ddd0" horizontal={false} />
        <XAxis
          type="number"
          tickFormatter={rupiahShort}
          tick={axis}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          type="category"
          dataKey="label"
          tick={axis}
          tickLine={false}
          axisLine={false}
          width={110}
        />
        <Tooltip
          formatter={(v) => [rupiahFull(Number(v)), "Penjualan"]}
          contentStyle={{ borderRadius: 12, border: "1px solid #e7ddd0" }}
          cursor={{ fill: "#f3ece2" }}
        />
        <Bar dataKey="amount" radius={[0, 6, 6, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={i % 2 === 0 ? TERRACOTTA : OLIVE} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// Composition donut (e.g. sales share per size). Color identity is paired with
// a labelled %-legend outside this component, so it does not rely on color alone.
export function SizePie({
  data,
}: {
  data: { label: string; amount: number; qty: number }[];
}) {
  if (data.length === 0) {
    return <p className="text-sm text-ink/50">Belum ada data penjualan.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={data}
          dataKey="amount"
          nameKey="label"
          innerRadius="58%"
          outerRadius="82%"
          paddingAngle={2}
          stroke="none"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={SIZE_PIE_COLORS[i % SIZE_PIE_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip
          formatter={(v, name) => [rupiahFull(Number(v)), String(name)]}
          contentStyle={{ borderRadius: 12, border: "1px solid #e7ddd0" }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

// Line chart of total sales per month (across reports).
export function TrendLineChart({
  data,
}: {
  data: { label: string; amount: number }[];
}) {
  if (data.length === 0) {
    return <p className="text-sm text-ink/50">Belum ada data.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7ddd0" vertical={false} />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
        <YAxis
          tickFormatter={rupiahShort}
          tick={axis}
          tickLine={false}
          axisLine={false}
          width={48}
        />
        <Tooltip
          formatter={(v) => [rupiahFull(Number(v)), "Penjualan"]}
          contentStyle={{ borderRadius: 12, border: "1px solid #e7ddd0" }}
        />
        <Line
          type="monotone"
          dataKey="amount"
          stroke={TERRACOTTA}
          strokeWidth={2.5}
          dot={{ r: 3, fill: TERRACOTTA }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

// Total sales per year, as stacked bars: the part from the old workbooks (the
// archive) in a quieter color under the part from the web books.
const ARCHIVE_BAR = "#c9a98f";

export function YearlySalesChart({
  data,
}: {
  data: { year: number; archive: number; web: number; partial: boolean }[];
}) {
  if (data.length === 0) {
    return <p className="text-sm text-ink/50">Belum ada data.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7ddd0" vertical={false} />
        <XAxis dataKey="year" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tickFormatter={rupiahShort} tick={axis} tickLine={false} axisLine={false} width={52} />
        <Tooltip
          formatter={(v, name) => [rupiahFull(Number(v)), name === "archive" ? "Arsip pembukuan lama" : "Pembukuan web"]}
          labelFormatter={(y, items) => {
            const d = items?.[0]?.payload as { archive: number; web: number; partial: boolean } | undefined;
            const total = d ? rupiahFull(d.archive + d.web) : "";
            return `Tahun ${y}: ${total}${d?.partial ? " (tidak semua bulan tercatat)" : ""}`;
          }}
          contentStyle={{ borderRadius: 12, border: "1px solid #e7ddd0" }}
          cursor={{ fill: "#f4ebe1" }}
        />
        <Bar dataKey="archive" stackId="year" fill={ARCHIVE_BAR} />
        <Bar dataKey="web" stackId="year" fill={TERRACOTTA} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
