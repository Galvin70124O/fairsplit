import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money } from "./ui";

export type Trend = {
  months: { month: string; spentCents: number }[];
  current: {
    month: string; spentCents: number; projectedCents: number; method: string; day: number; daysInMonth: number;
    fixedPaidCents: number; fixedExpectedCents: number; variableSoFarCents: number; variableProjectedCents: number; variablePerDayCents: number;
  };
};
type Row = { label: string; actual: number; rest: number; current: boolean };

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
const compact = (paise: number) =>
  paise === 0 ? "0" : new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(paise / 100);

/** A column with a rounded top and a square base. */
function column(x: number, y: number, w: number, h: number, round: boolean) {
  if (h <= 0 || w <= 0) return "";
  const r = round ? Math.min(4, h, w / 2) : 0;
  return `M${x},${y + h}V${y + r}${r ? `A${r},${r} 0 0 1 ${x + r},${y}` : ""}H${x + w - r}${r ? `A${r},${r} 0 0 1 ${x + w},${y + r}` : ""}V${y + h}Z`;
}
// Spent: solid, rounded only when nothing is stacked above it.
const ActualShape = (p: any) => <path className="bar-actual" d={column(p.x, p.y, p.width, p.height, p.payload.rest === 0)} />;
// Projected remainder: dashed outline (inset by half the stroke) with a 2px gap above the spent part.
const RestShape = (p: any) => <path className="bar-rest" d={column(p.x + 0.75, p.y + 0.75, p.width - 1.5, p.height - 2.75, true)} />;

function Tip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const r: Row = payload[0].payload;
  return (
    <div className="chart-tip">
      <b>{money(r.actual)}</b>
      <span>{r.current ? "Spent so far" : "Spent"} in {r.label}</span>
      {r.current && r.rest > 0 && <><b style={{ marginTop: 4 }}>{money(r.actual + r.rest)}</b><span>Projected by month end</span></>}
    </div>
  );
}

/** My share per month for six months. The current month shows spent (solid) plus the projected rest (dashed). */
export default function TrendChart({ trend }: { trend: Trend }) {
  const c = trend.current;
  const rows: Row[] = trend.months.map(m => {
    const current = m.month === trend.current.month;
    return { label: monthLabel(m.month), actual: m.spentCents, rest: current ? Math.max(0, trend.current.projectedCents - m.spentCents) : 0, current };
  });
  const empty = rows.every(r => r.actual === 0 && r.rest === 0);
  return (
    <figure className="trend">
      <div aria-hidden="true">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: -8 }} barCategoryGap="38%">
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
            {/* With nothing spent yet, every tick would read "0": show a single 0 on the baseline instead. */}
            <YAxis tickFormatter={compact} tickLine={false} axisLine={false} width={44} tickCount={4} allowDecimals={false}
              {...(empty ? { domain: [0, 1], ticks: [0] } : {})} />
            <Tooltip content={<Tip />} cursor={{ className: "chart-cursor" } as any} isAnimationActive={false} />
            <Bar dataKey="actual" stackId="m" maxBarSize={22} shape={ActualShape} isAnimationActive={false} />
            <Bar dataKey="rest" stackId="m" maxBarSize={22} shape={RestShape} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Your share per month, in rupees</caption>
        <thead><tr><th>Month</th><th>Spent</th><th>Projected</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.label}><td>{r.label}</td><td>{money(r.actual)}</td><td>{r.current ? money(r.actual + r.rest) : "—"}</td></tr>)}</tbody>
      </table>
      <figcaption>
        <div>
          <p>
            Projected <b className="num">{money(c.projectedCents)}</b> by month end: <span className="num">{money(c.fixedPaidCents + c.fixedExpectedCents)}</span> fixed
            bills + <span className="num">{money(c.variableSoFarCents + c.variableProjectedCents)}</span> variable spending at <span className="num">{money(c.variablePerDayCents)}</span>/day.
          </p>
          <small>{c.method}</small>
        </div>
        <div className="trend-legend" aria-hidden="true"><span><i /> Spent</span><span><i className="dashed" /> Projected</span></div>
      </figcaption>
    </figure>
  );
}
