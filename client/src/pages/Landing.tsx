import TrendChart, { Trend } from "../TrendChart";
import ReceiptCard, { ReceiptExpense } from "../Receipt";
import HandoffCard from "../Handoff";
import { BalancePill, CategoryIcon, LogoMark, RingWithLegend, memberColor, money } from "../ui";
import type { PublicPath } from "../App";

// Static sample data for the product previews (amounts in paise, like the real app).
const SAMPLE_TREND: Trend = {
  months: [["2026-05", 382000], ["2026-06", 410500], ["2026-07", 526000], ["2026-08", 448000], ["2026-09", 469000], ["2026-10", 421575]]
    .map(([month, spentCents]) => ({ month: month as string, spentCents: spentCents as number })),
  current: {
    month: "2026-10", spentCents: 421575, projectedCents: 484404, day: 22, daysInMonth: 31,
    fixedPaidCents: 312000, fixedExpectedCents: 18000, variableSoFarCents: 109575, variableProjectedCents: 44829, variablePerDayCents: 4981,
    method: "₹3,300.00 in recurring bills (₹3,120.00 paid, ₹180.00 still due) + ₹1,095.75 variable so far + 9 days at ₹49.81/day.",
  },
};
const PEOPLE = [["p", "Priya Nair"], ["r", "Rahul Mehta"], ["s", "Sneha Iyer"], ["a", "Arjun Rao"]] as const;
const color = (id: string) => memberColor(PEOPLE.findIndex(([k]) => k === id));
const person = (id: string) => ({ id, name: PEOPLE.find(([k]) => k === id)![1] });
const SAMPLE_RECEIPT: ReceiptExpense = {
  id: "sample", description: "Chai and samosas, canteen", amountCents: 34000, date: "2026-10-21T00:00:00Z", splitMethod: "SHARES",
  category: { name: "Food" }, payer: person("r"),
  participants: [["p", 8500], ["r", 8500], ["s", 5667], ["a", 11333]].map(([id, shareCents]) => ({ userId: id as string, shareCents: shareCents as number, user: person(id as string) })),
};
const RING = [["p", 612000], ["r", 588000], ["s", 455000], ["a", 701000]] as const;
const BUDGETS = [["Food", 200000, 121100], ["Transport", 120000, 104000], ["Entertainment", 80000, 91500]] as const;

function Ring() {
  return (
    <div className="panel" style={{ padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <h3>Room 214</h3><BalancePill cents={184250} />
      </div>
      <RingWithLegend size={112} label="Sample: share of Room 214's spending" slices={RING.map(([id, v]) => ({ key: id, name: person(id).name, value: v, color: color(id) }))} />
    </div>
  );
}

export default function Landing({ navigate }: { navigate: (p: PublicPath) => void }) {
  const to = (p: PublicPath) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
  return (
    <div className="lp">
      <header className="lp-wrap lp-nav">
        <a className="logo" href="/" onClick={to("/")}><LogoMark size={28} />FairSplit</a>
        <nav aria-label="Sections"><a href="#features">Features</a><a href="#how">How it works</a></nav>
        <div className="lp-actions">
          <a href="/signin" data-sound="click" className="btn ghost" onClick={to("/signin")}>Sign in</a>
          <a href="/register" data-sound="click" className="btn primary" onClick={to("/register")}>Get started</a>
        </div>
      </header>

      <main>
        <section className="lp-wrap lp-hero">
          <div>
            <h1>Fair shares for <em>shared rooms.</em></h1>
            <p>Rent, mess fees, the 2 a.m. Maggi run. FairSplit keeps track of who paid for what in your room, trip or project team, splits every bill to the paisa, and tells you the fewest payments to square up.</p>
            <div className="lp-cta">
              <a href="/register" data-sound="click" className="btn primary" onClick={to("/register")}>Start splitting, it's free</a>
              <a href="/signin" data-sound="click" className="btn" onClick={to("/signin")}>Sign in</a>
            </div>
          </div>
          <div className="lp-stage" aria-hidden="true" {...{ inert: "" }}>
            <Ring />
            <ReceiptCard expense={SAMPLE_RECEIPT} meId="p" colorOf={color} onEdit={() => {}} onDeleted={() => {}} />
          </div>
        </section>

        <section className="lp-section" id="features">
          <div className="lp-wrap">
            <h2>Built around how hostel rooms actually spend</h2>
            <p className="lead">Bills rarely split evenly. Someone skipped dinner, someone had a double portion, someone paid for the cab. FairSplit handles all of it.</p>
            <div className="lp-features">
              <article className="lp-feature">
                <div>
                  <h3>Four ways to split a bill</h3>
                  <p>Equal, by percentage, by shares or by exact amounts. Leftover paise are handed out by a fixed rule, so every split adds up to the bill exactly.</p>
                  <ul><li>Leave out anyone who wasn't there</li><li>Record who actually paid</li><li>See each person's share before you save</li></ul>
                </div>
                <div className="lp-art" aria-hidden="true" {...{ inert: "" }}>
                  <div className="panel" style={{ padding: 20, display: "grid", gap: 16 }}>
                    <div className="split-head"><h3>Split between</h3>
                      <span className="segmented"><button>Equal</button><button>%</button><button className="on">Shares</button><button>Exact</button></span></div>
                    <div className="chips">{PEOPLE.map(([id, n]) => <span key={id} className="chip" aria-pressed="true"><span className="avatar" style={{ width: 28, height: 28, fontSize: 11, ["--av" as any]: color(id) }}>{n[0]}</span>{n.split(" ")[0]}</span>)}</div>
                  </div>
                </div>
              </article>

              <article className="lp-feature">
                <div>
                  <h3>Settle with the fewest payments</h3>
                  <p>FairSplit nets every balance in the group and suggests who pays whom. Four people never need more than three payments, however many bills there were.</p>
                  <ul><li>Pay over UPI from your phone, or record cash</li><li>The receiver confirms before balances change</li><li>Every payment keeps its stamp in the history</li></ul>
                </div>
                <div className="lp-art" aria-hidden="true" {...{ inert: "" }}>
                  <HandoffCard from={{ name: "Rahul Mehta", label: "Rahul", color: color("r") }} to={{ name: "Priya Nair", label: "Priya", color: color("p") }} amountCents={34000} status="PENDING" meta="UPI · 21 Oct" />
                  <HandoffCard from={{ name: "Arjun Rao", label: "Arjun", color: color("a") }} to={{ name: "Priya Nair", label: "Priya", color: color("p") }} amountCents={81200} status="CONFIRMED" meta="Cash · 18 Oct" />
                </div>
              </article>

              <article className="lp-feature">
                <div>
                  <h3>Budgets with a month-end forecast</h3>
                  <p>Set a monthly limit per category and get a nudge at 80%. The forecast counts rent and mess once, at their usual amount, and projects only the rest from your daily pace.</p>
                </div>
                <div className="lp-art" aria-hidden="true" {...{ inert: "" }}>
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
                  <div className="panel"><TrendChart trend={SAMPLE_TREND} /></div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="lp-section" id="how">
          <div className="lp-wrap">
            <h2>How it works</h2>
            <ol className="lp-steps">
              <li className="panel"><span className="step-no">1</span><h3>Start a group</h3><p>Name it after your room, trip or project and share the invite code.</p></li>
              <li className="panel"><span className="step-no">2</span><h3>Add bills as they happen</h3><p>Amount, who paid, who was in. Everyone's balance updates straight away.</p></li>
              <li className="panel"><span className="step-no">3</span><h3>Settle up over chai</h3><p>Follow the suggested payments. The receiver confirms, and the group is square.</p></li>
            </ol>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <span className="logo"><LogoMark size={22} />FairSplit</span>
          <span>© 2026 FairSplit. Made for students sharing rooms, trips and projects.</span>
          <nav aria-label="Footer"><a href="#features">Features</a><a href="#how">How it works</a><a href="/signin" onClick={to("/signin")}>Sign in</a></nav>
        </div>
      </footer>
    </div>
  );
}
