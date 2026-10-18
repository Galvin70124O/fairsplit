import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money } from "./ui";

export type Trend = {
  months: { month: string; spentCents: number }[];
  current: { month: string; spentCents: number; projectedCents: number; method: string; day: number; daysInMonth: number };
};
type Row = { label: string; actual: number; rest: number; current: boolean };

const monthLabel = (m: string, long = false) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: long ? "long" : "short", timeZone: "UTC" });
const compact = (paise: number) =>
  paise === 0 ? "₹0" : "₹" + new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(paise / 100);

/** A column with a 4px rounded top and a square base (dataviz mark spec). */
function column(x: number, y: number, w: number, h: number, round: boolean) {
  if (h <= 0 || w <= 0) return "";
  const r = round ? Math.min(4, h, w / 2) : 0;
  return `M${x},${y + h}V${y + r}${r ? `A${r},${r} 0 0 1 ${x + r},${y}` : ""}H${x + w - r}${r ? `A${r},${r} 0 0 1 ${x + w},${y + r}` : ""}V${y + h}Z`;
}
// Actual spend: solid. Rounded only when it is the top of the stack (no projection above it).
const ActualShape = (p: any) => <path className="bar-actual" d={column(p.x, p.y, p.width, p.height, p.payload.rest === 0)} />;
// Projected remainder: lighter wash plus a 1.5px outline (inset, so it stays inside the column), rounded top,
// with a 2px surface gap above the actual segment. The outline keeps it visible against dark surfaces.
const RestShape = (p: any) => <path className="bar-rest" d={column(p.x + 0.75, p.y + 0.75, p.width - 1.5, p.height - 2.75, true)} />;

function Tip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const r: Row = payload[0].payload;
  return (
    <div className="chart-tip">
      <b className="num">{money(r.actual)}</b>
      <span>{r.current ? "spent so far" : "spent"} · {r.label}</span>
      {r.current && r.rest > 0 && <><b className="num">{money(r.actual + r.rest)}</b><span>projected by month end</span></>}
    </div>
  );
}

/** Six months of my share as columns; the current month shows actual (solid) + projected rest (light). */
export default function TrendChart({ trend }: { trend: Trend }) {
  const rows: Row[] = trend.months.map(m => {
    const current = m.month === trend.current.month;
    return { label: monthLabel(m.month), actual: m.spentCents, rest: current ? Math.max(0, trend.current.projectedCents - m.spentCents) : 0, current };
  });
  return (
    <figure className="trend">
      <div className="trend-chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickFormatter={compact} tickLine={false} axisLine={false} width={48} tickCount={4} allowDecimals={false} />
            <Tooltip content={<Tip />} cursor={{ className: "chart-cursor" } as any} isAnimationActive={false} />
            <Bar dataKey="actual" stackId="m" maxBarSize={24} shape={ActualShape} isAnimationActive={false} />
            <Bar dataKey="rest" stackId="m" maxBarSize={24} shape={RestShape} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* The same numbers without hovering, for screen readers. */}
      <table className="sr-only">
        <caption>Your share per month</caption>
        <thead><tr><th>Month</th><th>Spent</th><th>Projected</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.label}><td>{r.label}</td><td>{money(r.actual)}</td><td>{r.current ? money(r.actual + r.rest) : "—"}</td></tr>)}</tbody>
      </table>
      <figcaption>
        <b>Projected <span className="num">{money(trend.current.projectedCents)}</span> by month end</b>
        <small>{trend.current.method}</small>
      </figcaption>
    </figure>
  );
}
