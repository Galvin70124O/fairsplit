/** Public marketing pages: the shared header/footer shell, /features and /how-it-works. All UI snippets use real components. */
import { ReactNode, useState } from "react";
import { ArrowRight, Repeat } from "lucide-react";
import TrendChart, { Trend } from "../TrendChart";
import ReceiptCard, { ReceiptExpense } from "../Receipt";
import HandoffCard from "../Handoff";
import { FairnessMeter, Shares } from "../Fairness";
import { previewSplit, SplitMethod } from "../split";
import { Avatar, AvatarRow, BalancePill, CategoryIcon, LogoMark, RingWithLegend, Segmented, memberColor, money } from "../ui";
import type { PublicPath } from "../App";

/** signedIn is undefined while GET /api/auth/me is still answering. */
type Nav = { path: PublicPath; navigate: (p: PublicPath) => void; signedIn?: boolean };

// ---- Sample data (amounts in paise, like the real app) ----
export const PEOPLE = [["p", "Priya Nair"], ["r", "Rahul Mehta"], ["s", "Sneha Iyer"], ["a", "Arjun Rao"]] as const;
export const color = (id: string) => memberColor(PEOPLE.findIndex(([k]) => k === id));
export const person = (id: string) => ({ id, name: PEOPLE.find(([k]) => k === id)![1] });
const first = (id: string) => person(id).name.split(" ")[0];
export const SAMPLE_TREND: Trend = {
  months: [["2026-05", 382000], ["2026-06", 410500], ["2026-07", 526000], ["2026-08", 448000], ["2026-09", 469000], ["2026-10", 421575]]
    .map(([month, spentCents]) => ({ month: month as string, spentCents: spentCents as number })),
  current: {
    month: "2026-10", spentCents: 421575, projectedCents: 484404, day: 22, daysInMonth: 31,
    fixedPaidCents: 312000, fixedExpectedCents: 18000, variableSoFarCents: 109575, variableProjectedCents: 44829, variablePerDayCents: 4981,
    method: "₹3,300.00 in recurring bills (₹3,120.00 paid, ₹180.00 still due) + ₹1,095.75 variable so far + 9 days at ₹49.81/day.",
  },
};
export const SAMPLE_RECEIPT: ReceiptExpense = {
  id: "sample", description: "Chai and samosas, canteen", amountCents: 34000, date: "2026-10-21T00:00:00Z", splitMethod: "SHARES",
  category: { name: "Food" }, payer: person("r"),
  participants: [["p", 8500], ["r", 8500], ["s", 5667], ["a", 11333]].map(([id, shareCents]) => ({ userId: id as string, shareCents: shareCents as number, user: person(id as string) })),
};
export const RING = [["p", 612000], ["r", 588000], ["s", 455000], ["a", 701000]] as const;
export const BUDGETS = [["Food", 200000, 121100], ["Transport", 120000, 104000], ["Entertainment", 80000, 91500]] as const;
const SHARES: Shares = {
  months: 3, from: "2026-08-01T00:00:00Z", expenseCount: 41, totalCents: 2356000, formerMembers: { paidCents: 0, shareCents: 0 },
  members: [["p", 712000, 612000], ["r", 498000, 588000], ["s", 455000, 455000], ["a", 691000, 701000]]
    .map(([id, paid, share]) => ({ userId: id as string, name: person(id as string).name, paidCents: paid as number, shareCents: share as number })),
};
const side = (id: string, me = "p") => ({ name: person(id).name, label: id === me ? "You" : first(id), color: color(id) });

// ---- Shell ----
const LINKS: [PublicPath, string][] = [["/features", "Features"], ["/how-it-works", "How it works"]];

/** Same header and footer on the landing page, /features and /how-it-works. */
export function MarketingShell({ path, navigate, signedIn, children }: Nav & { children: ReactNode }) {
  const to = (p: PublicPath) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
  const link = ([p, label]: [PublicPath, string]) => (
    <a key={p} href={p} onClick={to(p)} className={path === p ? "active" : ""} aria-current={path === p ? "page" : undefined}>{label}</a>
  );
  return (
    <div className="lp">
      <header className="lp-wrap lp-nav">
        <a className="logo" href="/" onClick={to("/")}><LogoMark size={28} />FairSplit</a>
        <nav aria-label="Sections">{LINKS.map(link)}</nav>
        <div className="lp-actions" aria-busy={signedIn === undefined}>
          {signedIn === undefined ? <span className="lp-actions-wait" aria-hidden="true" /> : signedIn
            ? <a href="/" data-sound="click" className="btn primary" onClick={to("/")}>Go to app <ArrowRight size={16} /></a>
            : <>
                <a href="/signin" data-sound="click" className="btn ghost" onClick={to("/signin")}>Sign in</a>
                <a href="/register" data-sound="click" className="btn primary" onClick={to("/register")}>Get started</a>
              </>}
        </div>
      </header>
      <main className="lp-main">{children}</main>
      <footer className="lp-footer">
        <div className="lp-wrap">
          <span className="logo"><LogoMark size={22} />FairSplit</span>
          <span>© 2026 FairSplit. Made for students sharing rooms, trips and projects.</span>
          <nav aria-label="Footer">
            {LINKS.map(link)}
            {signedIn === undefined ? null : signedIn ? <a href="/" onClick={to("/")}>Go to app</a> : <a href="/signin" onClick={to("/signin")}>Sign in</a>}
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** Call to action at the end of a page: sign up, or back to the app when signed in. */
export function Cta({ navigate, signedIn, title = "Ready when your room is." }: Omit<Nav, "path"> & { title?: string }) {
  const to = (p: PublicPath) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
  return (
    <section className="lp-wrap lp-cta-band">
      <div className="panel">
        <div>
          <h2>{title}</h2>
          <p>Free for students. Start a group, share the invite code, and FairSplit keeps the maths honest.</p>
        </div>
        {signedIn === undefined ? <span className="lp-actions-wait" aria-hidden="true" /> : signedIn
          ? <a href="/" data-sound="click" className="btn primary" onClick={to("/")}>Go to app <ArrowRight size={16} /></a>
          : <a href="/register" data-sound="click" className="btn primary" onClick={to("/register")}>Create your free account <ArrowRight size={16} /></a>}
      </div>
    </section>
  );
}

// ---- Snippets built from the real components ----
/** Inert wrapper for decorative, non-interactive previews. */
const Art = ({ children }: { children: ReactNode }) => <div className="lp-art" aria-hidden="true" {...{ inert: "" }}>{children}</div>;

export function GroupRingCard({ title = "Room 214", balance = 184250 }: { title?: string; balance?: number }) {
  return (
    <div className="panel" style={{ padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <h3>{title}</h3><BalancePill cents={balance} />
      </div>
      <RingWithLegend size={112} label="Sample: share of Room 214's spending" slices={RING.map(([id, v]) => ({ key: id, name: person(id).name, value: v, color: color(id) }))} />
    </div>
  );
}

export function BudgetBars() {
  return (
    <div className="panel">
      <ul className="rows budget-list">
        {BUDGETS.map(([n, l, sp]) => {
          const pct = Math.round((sp / l) * 100);
          return (
            <li key={n}><CategoryIcon name={n} />
              <span className="b-name"><b>{n}</b><small className="num">{money(sp)} of {money(l)} · {pct}%</small></span>
              <span className="b-left"><b className={`num${sp > l ? " neg" : ""}`}>{sp > l ? `${money(sp - l)} over` : `${money(l - sp)} left`}</b></span>
              <div className="bar"><i className={pct > 100 ? "neg" : pct >= 80 ? "warn" : ""} style={{ width: `${Math.min(100, pct)}%` }} /></div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const MODES: { value: SplitMethod; label: string; aria: string }[] = [
  { value: "EQUAL", label: "Equal", aria: "Equal" }, { value: "PERCENTAGE", label: "%", aria: "Percentages" },
  { value: "SHARES", label: "Shares", aria: "Shares" }, { value: "EXACT", label: "Exact", aria: "Exact amounts" },
];
const DEMO_VALUES: Record<SplitMethod, string[]> = {
  EQUAL: ["", "", "", ""], PERCENTAGE: ["30", "30", "20", "20"], SHARES: ["1.5", "1.5", "1", "2"], EXACT: ["100", "85", "55", "100"],
};

/** A working split control: pick a mode and the receipt lines recompute with the app's own split maths. */
function SplitDemo() {
  const [mode, setMode] = useState<SplitMethod>("SHARES");
  const total = 34000;
  const shares = previewSplit(total, mode, DEMO_VALUES[mode]).shares;
  const unit = (v: string) => (mode === "PERCENTAGE" ? `${v}%` : mode === "SHARES" ? `×${v}` : mode === "EXACT" ? "" : "");
  return (
    <div className="panel split-demo">
      <div className="split-head"><h3>Chai and samosas · {money(total)}</h3>
        <Segmented label="Try a split type" options={MODES} value={mode} onChange={setMode} sound /></div>
      <ul className="receipt-lines" aria-live="polite">
        {PEOPLE.map(([id, name], i) => (
          <li key={id}>
            <Avatar name={name} size={22} color={color(id)} />
            <span className="who">{first(id)} <span className="muted">{unit(DEMO_VALUES[mode][i])}</span></span>
            <span className="num">{money(shares[i])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Feature({ id, title, children, art, flip }: { id: string; title: string; children: ReactNode; art: ReactNode; flip?: boolean }) {
  return (
    <article className={`lp-feature${flip ? " flip" : ""}`} aria-labelledby={id}>
      <div><h2 id={id}>{title}</h2>{children}</div>
      {art}
    </article>
  );
}

// ---- /features ----
export function Features(nav: Nav) {
  return (
    <MarketingShell {...nav}>
      <section className="lp-wrap lp-page-head">
        <p className="eyebrow">Features</p>
        <h1>Everything a shared room needs. <span className="scribble">Nothing it doesn't.</span></h1>
        <p className="lead">Seven things FairSplit does well, each shown with the real thing.</p>
      </section>
      <div className="lp-wrap lp-features">
        <Feature id="f-split" title="Four ways to split a bill" art={<SplitDemo />}>
          <p>Equal, by percentage, by shares or by exact amounts. Leftover paise go out by a fixed rule, so every split adds up to the bill exactly. Try it: the lines on the right use the app's own maths.</p>
          <ul><li>Leave out anyone who wasn't there</li><li>Record who actually paid</li><li>See each share before you save</li></ul>
        </Feature>
        <Feature id="f-settle" flip title="Settle with fewer payments" art={<Art>
          <HandoffCard from={side("r")} to={side("p")} amountCents={62000} meta="Fewest payments: 3 for this group of 4" />
          <HandoffCard from={side("s")} to={side("p")} amountCents={41050} status="PENDING" meta="UPI · waiting for you to confirm" />
        </Art>}>
          <p>FairSplit nets every balance in the group and suggests who pays whom. Four people never need more than three payments, however many bills there were. With up to 15 people owing or owed, the list is the shortest possible.</p>
          <ul><li>The receiver confirms before balances change</li><li>Every payment keeps its stamp in the history</li></ul>
        </Feature>
        <Feature id="f-upi" title="Pay over UPI in one tap" art={<Art>
          <HandoffCard from={side("p")} to={side("a")} amountCents={81200} tone="neg" mine meta="To arjun.rao@okaxis">
            <span className="btn sm primary">Pay via UPI</span><span className="btn sm">Mark as paid</span>
          </HandoffCard>
        </Art>}>
          <p>On a phone, Pay via UPI opens GPay, PhonePe, Paytm or BHIM with the amount and a note filled in. On a laptop you get a QR code to scan. Then mark it paid and your roommate confirms.</p>
        </Feature>
        <Feature id="f-recurring" flip title="Rent and mess add themselves" art={<Art>
          <div className="panel"><ul className="rows recur-list">
            {[["Room rent", "1 Nov", "Sneha", 2400000], ["Mess fee", "10 Nov", "Priya", 1400000], ["ACT Fibernet", "5 Nov", "Arjun", 119900]].map(([d, next, who, amt]) => (
              <li key={d as string}><span className="note-icon pay"><Repeat size={16} /></span>
                <span className="grow"><b>{d}</b><small>Next {next} · {who} pays {money(amt as number)}</small></span>
                <span className="pill">Your share {money((amt as number) / 4)}</span></li>
            ))}
          </ul></div>
        </Art>}>
          <p>Mark a bill as repeating monthly and FairSplit adds it on the same day each month, split the same way. Pause or stop it from the group page.</p>
        </Feature>
        <Feature id="f-forecast" title="A month-end forecast that gets rent right" art={<Art><div className="panel"><TrendChart trend={SAMPLE_TREND} /></div></Art>}>
          <p>Fixed bills like rent and mess count once, at their usual amount. Only the rest is projected from your daily pace, so paying rent on the 1st doesn't make the month look like a disaster.</p>
        </Feature>
        <Feature id="f-budgets" flip title="Budgets that nudge, not nag" art={<Art><BudgetBars /></Art>}>
          <p>Set a monthly limit per category. Bars go green, saffron near the limit and clay when you're over, and you get one notification at 80%.</p>
        </Feature>
        <Feature id="f-fair" title="A fairness meter for the group" art={<Art><div className="panel" style={{ padding: "4px 20px 20px" }}><FairnessMeter s={SHARES} meId="p" /></div></Art>}>
          <p>See at a glance whether one person keeps fronting the money. It looks at the last three months of every expense and shows who's paid more than their share.</p>
        </Feature>
      </div>
      <Cta navigate={nav.navigate} signedIn={nav.signedIn} title="Want to try it with your room?" />
    </MarketingShell>
  );
}

// ---- /how-it-works ----
const STEPS: { title: string; text: string; art: ReactNode }[] = [
  { title: "Create a group", text: "Name it after your room, trip or project team, then share the invite code. Everyone joins in a few seconds.", art: (
    <div className="panel group-card" style={{ padding: 20 }}>
      <span className="gc-top"><span><h3>Room 214</h3><span className="gc-sub" style={{ display: "block" }}>4 members · invite code K7PX-2M9QRT</span></span></span>
      <span className="gc-bottom"><AvatarRow people={PEOPLE.map(([id, n]) => ({ name: n, color: color(id) }))} /><BalancePill cents={0} /></span>
    </div>) },
  { title: "Add expenses as they happen", text: "Amount, who paid and who was in on it. Split equally or any other way; the receipt shows everyone's share before you save.", art: <ReceiptCard expense={SAMPLE_RECEIPT} meId="p" colorOf={color} onEdit={() => {}} onDeleted={() => {}} /> },
  { title: "See who owes whom", text: "Balances update straight away, and the split ring shows who's been carrying the group. No spreadsheet, no arguments.", art: <GroupRingCard /> },
  { title: "Settle with UPI", text: "Follow the suggested payments, pay over UPI, and the receiver confirms. The group is square, and the chai is on whoever's turn it is.", art: (
    <HandoffCard from={side("r")} to={side("p")} amountCents={34000} status="CONFIRMED" meta="UPI · 21 Oct" />) },
];

export function HowItWorks(nav: Nav) {
  return (
    <MarketingShell {...nav}>
      <section className="lp-wrap lp-page-head">
        <p className="eyebrow">How it works</p>
        <h1>From the first bill to <span className="scribble">all square</span> in four steps.</h1>
      </section>
      <ol className="lp-wrap lp-steps-full">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <div className="step-text"><span className="step-no">{i + 1}</span><h2>{s.title}</h2><p>{s.text}</p></div>
            <Art>{s.art}</Art>
          </li>
        ))}
      </ol>
      <Cta navigate={nav.navigate} signedIn={nav.signedIn} />
    </MarketingShell>
  );
}
