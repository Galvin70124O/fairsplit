import { Slice, firstName, money, shortDate } from "./ui";

/** GET /api/groups/:id/shares: per member, paid and share in paise over the last N UTC months, from every expense. */
export type Shares = {
  months: number; from: string; expenseCount: number; totalCents: number;
  members: { userId: string; name: string; paidCents: number; shareCents: number }[];
  /** Everyone who has since left, totalled together. Shown in the ring, never in the fairness meter. */
  formerMembers: { paidCents: number; shareCents: number };
};

/**
 * evenness: 1 when everyone fronted exactly their own share; it drops as a few people cover the rest.
 * top: whoever has paid most beyond their share. Current members only (former members are left out).
 * Display only; balances and settle-up come from the server.
 */
export function fairness(s: Shares) {
  const over = s.members.map(m => ({ id: m.userId, name: m.name, by: m.paidCents - m.shareCents })).sort((a, b) => b.by - a.by);
  const fronted = over.reduce((a, p) => a + Math.max(0, p.by), 0);
  const total = s.members.reduce((a, m) => a + m.shareCents, 0);
  return { evenness: total ? Math.max(0, 1 - fronted / total) : 1, top: over[0] };
}

/** Ring slices: one per member with a share, in the group's member colours, then a grey "Former members" slice if any. */
export function shareSlices(s: Shares, colorOf: (id: string) => string, meId?: string): Slice[] {
  const current = s.members.filter(m => m.shareCents > 0)
    .map(m => ({ key: m.userId, name: m.userId === meId ? "You" : m.name, value: m.shareCents, color: colorOf(m.userId) }))
    .sort((a, b) => (a.color < b.color ? -1 : 1));
  const former = s.formerMembers.shareCents;
  return former > 0 ? [...current, { key: "former", name: "Former members", value: former, color: "var(--settled)" }] : current;
}

const VERDICT = (e: number) => (e >= 0.85 ? "Very even" : e >= 0.65 ? "Fairly even" : e >= 0.4 ? "A bit lopsided" : "Lopsided");

/** Slim bar: how evenly the group has paid over the last few months. */
export function FairnessMeter({ s, meId }: { s: Shares; meId?: string }) {
  if (!s.expenseCount) return (
    <div className="fairness"><div className="fairness-head"><b>Fairness</b><span>No spending since {shortDate(s.from)}.</span></div></div>
  );
  const { evenness, top } = fairness(s);
  const pct = Math.round(evenness * 100);
  const lead = top && top.by > 0 ? top : undefined;
  return (
    <div className="fairness">
      <div className="fairness-head">
        <b>Who's been paying · {VERDICT(evenness)}</b>
        <span>{lead ? `${lead.id === meId ? "You've" : `${firstName(lead.name)} has`} fronted ${money(lead.by)} more than ${lead.id === meId ? "your" : "their"} share` : "Everyone paid their own share"}</span>
      </div>
      <div className="fair-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}% even, ${VERDICT(evenness).toLowerCase()}`} aria-label="How evenly the group has paid">
        <i style={{ left: `${pct}%` }} />
      </div>
      <small>From all {s.expenseCount} expense{s.expenseCount === 1 ? "" : "s"} since {shortDate(s.from)}. Balances always use every expense.</small>
    </div>
  );
}
