import { Slice, firstName, money, shortDate } from "./ui";

/** GET /api/groups/:id/shares: per member, paid and share in paise over the last N UTC months, from every expense. */
export type Shares = {
  months: number; from: string; expenseCount: number; totalCents: number;
  members: { userId: string; name: string; paidCents: number; shareCents: number }[];
  /** Everyone who has since left, totalled together. Shown in the ring, never in the fairness meter. */
  formerMembers: { paidCents: number; shareCents: number };
};

/**
 * One measure drives the bubble, the verdict and the sentence: the largest overpayment (what the person
 * who has fronted the most paid beyond their own share) as a fraction of the group's spending, scaled by the
 * most that's possible ((n-1)/n, when one person paid for everything). 0 = perfectly even, 1 = one person paid it all.
 * Current members only (former members are left out). Display only; balances and settle-up come from the server.
 */
export function fairness(s: Shares) {
  const over = s.members.map(m => ({ id: m.userId, name: m.name, by: m.paidCents - m.shareCents })).sort((a, b) => b.by - a.by);
  const total = s.members.reduce((a, m) => a + m.shareCents, 0);
  const n = s.members.length;
  const top = over[0] && over[0].by > 0 ? over[0] : undefined;
  const ofTotal = top && total ? top.by / total : 0;          // e.g. 0.04 = 4% of the group's spending
  const lean = n > 1 ? Math.min(1, ofTotal / ((n - 1) / n)) : 0;
  return { lean, ofTotal, top };
}

/** Ring slices: one per member with a share, in the group's member colours, then a grey "Former members" slice if any. */
export function shareSlices(s: Shares, colorOf: (id: string) => string, meId?: string): Slice[] {
  const current = s.members.filter(m => m.shareCents > 0)
    .map(m => ({ key: m.userId, name: m.userId === meId ? "You" : m.name, value: m.shareCents, color: colorOf(m.userId) }))
    .sort((a, b) => (a.color < b.color ? -1 : 1));
  const former = s.formerMembers.shareCents;
  return former > 0 ? [...current, { key: "former", name: "Former members", value: former, color: "var(--settled)" }] : current;
}

const VERDICT = (lean: number) => (lean < 0.1 ? "Very even" : lean < 0.25 ? "Fairly even" : lean < 0.5 ? "A bit lopsided" : "Lopsided");
const pctText = (x: number) => (x > 0 && x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);

/**
 * A spirit level: the bubble rests in the middle when the group pays evenly and drifts toward the person
 * who has been fronting the money, as far as the measure above says.
 */
export function FairnessMeter({ s, meId }: { s: Shares; meId?: string }) {
  if (!s.expenseCount) return (
    <div className="fairness"><div className="fairness-head"><b>Who's been paying</b><span>No spending since {shortDate(s.from)}.</span></div></div>
  );
  const { lean, ofTotal, top } = fairness(s);
  const verdict = VERDICT(lean);
  const who = top ? (top.id === meId ? "You" : firstName(top.name)) : "";
  const sentence = !top ? "Everyone has paid their own share."
    : `${who} ${top.id === meId ? "have" : "has"} paid ${money(top.by)} more than ${top.id === meId ? "your" : "their"} share, ${pctText(ofTotal)} of the group's spending.`;
  return (
    <div className="fairness">
      <div className="fairness-head">
        <b>Who's been paying · {verdict}</b>
        <span>{lean < 0.1 && top ? `Close to even. ${sentence}` : sentence}</span>
      </div>
      <div className="level" role="meter" aria-label="How evenly the group has paid" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round((1 - lean) * 100)} aria-valuetext={`${verdict}. ${sentence}`}>
        <span className="level-end">Everyone else</span>
        <span className="level-tube">
          <i className="level-mark" aria-hidden="true" />
          <i className="level-bubble" style={{ left: `${50 + lean * 50}%` }} aria-hidden="true" />
        </span>
        <span className="level-end">{top ? who : "No one"}</span>
      </div>
      <small>From all {s.expenseCount} expense{s.expenseCount === 1 ? "" : "s"} since {shortDate(s.from)}. Balances always use every expense.</small>
    </div>
  );
}
