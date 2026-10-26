import { Slice, firstName, money, shortDate } from "./ui";

type Expense = { date: string; amountCents: number; payerId?: string; payer: { id: string; name: string }; participants: { userId: string; shareCents: number; user?: { name: string } }[] };

/** Start of the 3-month window (UTC), e.g. 26 Jul for 26 Oct. */
export const windowStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, now.getUTCDate()));

/**
 * Display-only summary of the group's last 3 months, from the expenses the page has loaded.
 * shares: what each person's split came to (the split ring). paid: what each person fronted.
 * evenness: 1 when everyone fronted exactly their own share; it drops as a few people cover the rest.
 * This never feeds balances or settle-up, which the server computes from every expense.
 */
export function groupWindow(expenses: Expense[], now = new Date()) {
  const since = windowStart(now);
  const inWindow = expenses.filter(e => new Date(e.date) >= since);
  const names: Record<string, string> = {};
  const share: Record<string, number> = {}, paid: Record<string, number> = {};
  let total = 0;
  for (const e of inWindow) {
    total += e.amountCents;
    names[e.payer.id] = e.payer.name;
    paid[e.payer.id] = (paid[e.payer.id] ?? 0) + e.amountCents;
    for (const p of e.participants) {
      share[p.userId] = (share[p.userId] ?? 0) + p.shareCents;
      if (p.user) names[p.userId] = p.user.name;
    }
  }
  const people = Object.keys({ ...share, ...paid });
  const over = people.map(id => ({ id, name: names[id] ?? "Someone", by: (paid[id] ?? 0) - (share[id] ?? 0) })).sort((a, b) => b.by - a.by);
  const fronted = over.reduce((a, p) => a + Math.max(0, p.by), 0);
  return { since, count: inWindow.length, total, share, names, evenness: total ? 1 - fronted / total : 1, top: over[0] };
}

/** Ring slices for the window: one per person, in the group's member colours. */
export function shareSlices(w: ReturnType<typeof groupWindow>, colorOf: (id: string) => string, meId?: string): Slice[] {
  return Object.entries(w.share).filter(([, v]) => v > 0)
    .map(([id, value]) => ({ key: id, name: id === meId ? "You" : w.names[id] ?? "Someone", value, color: colorOf(id) }))
    .sort((a, b) => (colorOf(a.key) < colorOf(b.key) ? -1 : 1));
}

const VERDICT = (e: number) => (e >= 0.85 ? "Very even" : e >= 0.65 ? "Fairly even" : e >= 0.4 ? "A bit lopsided" : "Lopsided");

/** Slim bar: how evenly the group has paid over the last 3 months. */
export function FairnessMeter({ w, truncated, meId }: { w: ReturnType<typeof groupWindow>; truncated: boolean; meId?: string }) {
  if (!w.count) return (
    <div className="fairness"><div className="fairness-head"><b>Fairness</b><span>No spending in the last 3 months.</span></div></div>
  );
  const pct = Math.round(w.evenness * 100);
  const top = w.top && w.top.by > 0 ? w.top : undefined;
  return (
    <div className="fairness">
      <div className="fairness-head">
        <b>Who's been paying · {VERDICT(w.evenness)}</b>
        <span>{top ? `${top.id === meId ? "You've" : `${firstName(top.name)} has`} fronted ${money(top.by)} more than ${top.id === meId ? "your" : "their"} share` : "Everyone paid their own share"}</span>
      </div>
      <div className="fair-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}% even, ${VERDICT(w.evenness).toLowerCase()}`} aria-label="How evenly the group has paid">
        <i style={{ left: `${pct}%` }} />
      </div>
      <small>
        {truncated
          ? `From the latest ${w.count} expenses (since ${shortDate(w.since)}). Load older expenses to include them.`
          : `From ${w.count} expense${w.count === 1 ? "" : "s"} since ${shortDate(w.since)}. Balances always use every expense.`}
      </small>
    </div>
  );
}
