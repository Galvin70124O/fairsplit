import { Bell, MoreHorizontal, Plus } from "lucide-react";
import TrendChart, { Trend } from "../TrendChart";
import { Avatar, LogoMark, money } from "../ui";
import type { PublicPath } from "../App";

// Static sample data for the product preview (amounts in paise, like the real app).
const SAMPLE_TREND: Trend = {
  months: [["2026-05", 382000], ["2026-06", 410500], ["2026-07", 526000], ["2026-08", 448000], ["2026-09", 469000], ["2026-10", 421575]]
    .map(([month, spentCents]) => ({ month: month as string, spentCents: spentCents as number })),
  current: {
    month: "2026-10", spentCents: 421575, projectedCents: 484404, day: 22, daysInMonth: 31,
    fixedPaidCents: 312000, fixedExpectedCents: 18000, variableSoFarCents: 109575, variableProjectedCents: 44829, variablePerDayCents: 4981,
    method: "₹3,300.00 in recurring bills (₹3,120.00 paid, ₹180.00 still due) + ₹1,095.75 variable so far + 9 days at ₹49.81/day.",
  },
};
const SAMPLE_EXPENSES = [
  ["14 Oct", "Mess bill, October", "Room 214", "You", 145000],
  ["12 Oct", "Wi-Fi recharge, 3 months", "Room 214", "Arjun", 37475],
  ["11 Oct", "Groceries, D-Mart", "Room 214", "Sneha", 61240],
  ["9 Oct", "Train tickets to Madgaon", "Goa trip", "Rahul", 118000],
  ["6 Oct", "Printing, DBMS report", "DBMS project", "You", 9600],
] as const;
const SAMPLE_GROUPS = [["Room 214", 4, 184250], ["Goa trip", 6, -64000], ["DBMS project", 3, 0]] as const;
const SAMPLE_CATS = [["Rent and mess", 145000], ["Food", 121100], ["Transport", 118000], ["Utilities", 37475]] as const;

const bal = (c: number) => c > 0 ? <span className="num pos">Owed {money(c)}</span> : c < 0 ? <span className="num neg">You owe {money(-c)}</span> : <span className="muted">Settled</span>;

/** The real Overview layout rendered with sample data, used as the hero "screenshot". */
function PreviewOverview() {
  return (
    <div className="lp-shot" aria-hidden="true">
      <div className="lp-shot-bar"><i /><i /><i /><span>fairsplit.app</span></div>
      <div className="lp-shot-inner" {...{ inert: "" }}>
        <header className="header">
          <div className="header-inner">
            <span className="logo"><LogoMark />FairSplit</span>
            <nav className="main-nav"><button className="active">Overview</button><button>Groups</button><button>Expenses</button><button>Budgets</button></nav>
            <div className="header-actions">
              <span className="btn primary sm"><Plus size={16} /> Add expense</span>
              <span className="icon-btn"><Bell size={18} /></span>
              <Avatar name="Priya Nair" size={32} />
            </div>
          </div>
        </header>
        <div className="content">
          <div className="page-head"><div><h1>Overview</h1><p>October 2026</p></div></div>
          <section className="summary">
            <div><span>You are owed</span><strong className="num pos">{money(184250)}</strong><small>Across 3 groups</small></div>
            <div><span>You owe</span><strong className="num neg">{money(64000)}</strong><small>Settle from the group page</small></div>
            <div><span>Spent this month</span><strong className="num">{money(421575)}</strong><small>of {money(600000)} budget</small></div>
          </section>
          <div className="layout-main">
            <div>
              <section className="section">
                <div className="section-head"><h2>Spending trend</h2><small>Your share, last 6 months</small></div>
                <div className="panel"><TrendChart trend={SAMPLE_TREND} /></div>
              </section>
              <section className="section">
                <div className="section-head"><h2>Recent expenses</h2><span className="link">View all</span></div>
                <div className="panel">
                  <table className="table static">
                    <thead><tr><th>Date</th><th>Description</th><th className="hide-sm">Group</th><th className="hide-sm">Paid by</th><th className="right">Amount</th><th className="col-menu" /></tr></thead>
                    <tbody>
                      {SAMPLE_EXPENSES.map(([d, desc, g, by, amt]) => (
                        <tr key={desc}><td className="col-date">{d}</td><td className="cell-main">{desc}</td><td className="hide-sm text-2">{g}</td><td className="hide-sm text-2">{by}</td><td className="num">{money(amt)}</td><td className="col-menu"><span className="icon-btn"><MoreHorizontal size={16} /></span></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
            <aside>
              <section className="section">
                <div className="section-head"><h2>Balances by group</h2></div>
                <div className="panel"><ul className="rows">{SAMPLE_GROUPS.map(([n, m, c]) => <li key={n}><span className="grow"><b>{n}</b><small>{m} members</small></span>{bal(c)}</li>)}</ul></div>
              </section>
              <section className="section">
                <div className="section-head"><h2>Spending by category</h2><small>This month</small></div>
                <div className="panel">
                  <ul className="rows cat-list">{SAMPLE_CATS.map(([n, v]) => <li key={n}><span>{n}</span><span className="num">{money(v)}</span><div className="bar"><i style={{ width: `${(v / 145000) * 100}%` }} /></div></li>)}</ul>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing({ navigate }: { navigate: (p: PublicPath) => void }) {
  const to = (p: PublicPath) => (e: React.MouseEvent) => { e.preventDefault(); navigate(p); };
  return (
    <div className="lp">
      <header className="lp-wrap lp-nav">
        <a className="logo" href="/" onClick={to("/")}><LogoMark size={24} />FairSplit</a>
        <nav aria-label="Sections"><a href="#features">Features</a><a href="#how">How it works</a></nav>
        <div className="lp-actions">
          <a href="/signin" className="btn" onClick={to("/signin")}>Sign in</a>
          <a href="/register" className="btn primary" onClick={to("/register")}>Get started</a>
        </div>
      </header>

      <main>
        <section className="lp-wrap lp-hero">
          <div className="lp-hero-text">
            <h1>Split hostel expenses without the spreadsheet.</h1>
            <p>FairSplit records who paid for what in your room, trip or project team, splits each bill to the paisa, and works out the fewest payments needed to settle up.</p>
            <div className="lp-cta">
              <a href="/register" className="btn primary" onClick={to("/register")}>Get started, it's free</a>
              <a href="/signin" className="btn" onClick={to("/signin")}>Sign in</a>
            </div>
          </div>
          <PreviewOverview />
        </section>

        <section className="lp-section" id="features">
          <div className="lp-wrap">
            <h2>Built around how shared rooms actually spend</h2>
            <p className="lead">Rent, mess fees, groceries and the odd trip rarely split evenly. FairSplit handles the uneven ones too.</p>
            <div className="lp-features">
              <article className="lp-feature">
                <div>
                  <h3>Four ways to split a bill</h3>
                  <p>Split equally, by exact amounts, by percentage or by shares. Leftover paise are assigned deterministically, so every split adds up to the bill exactly.</p>
                  <ul><li>Leave out anyone who wasn't there</li><li>Record who actually paid</li><li>See each person's share before saving</li></ul>
                </div>
                <div className="panel" aria-hidden="true">
                  <div className="panel-pad split-head"><h3>Pizza night · {money(120000)}</h3><span className="segmented"><button>Equal</button><button><span className="lbl-long">Exact amounts</span><span className="lbl-short">Exact</span></button><button><span className="lbl-long">Percentages</span><span className="lbl-short">Percent</span></button><button className="on">Shares</button></span></div>
                  <table className="table static">
                    <thead><tr><th>Person</th><th className="right">Shares</th><th className="right">Owes</th></tr></thead>
                    <tbody>{[["Arjun", 2, 48000], ["Priya", 1, 24000], ["Rahul", 1, 24000], ["Sneha", 1, 24000]].map(([n, w, c]) => <tr key={n}><td>{n}</td><td className="num">{w}</td><td className="num">{money(c as number)}</td></tr>)}</tbody>
                  </table>
                </div>
              </article>

              <article className="lp-feature">
                <div>
                  <h3>Settle with the fewest payments</h3>
                  <p>FairSplit nets every balance in the group and suggests who should pay whom. A group of four never needs more than three payments, however many bills there were.</p>
                  <ul><li>Mark a payment as UPI or cash</li><li>The receiver confirms before balances change</li><li>A full payment history for the group</li></ul>
                </div>
                <div className="panel" aria-hidden="true">
                  <div className="panel-pad"><h3>Suggested payments · Room 214</h3></div>
                  <ul className="rows" style={{ borderTop: "1px solid var(--border)" }}>
                    <li><span className="grow">Rahul pays Priya</span><span className="num">{money(62000)}</span><span className="row-actions"><span className="btn sm">Mark as paid</span></span></li>
                    <li><span className="grow">Sneha pays Priya</span><span className="num">{money(41050)}</span><span className="badge warn">Pending</span></li>
                    <li><span className="grow">Arjun pays Priya</span><span className="num">{money(81200)}</span><span className="badge pos">Confirmed</span></li>
                  </ul>
                </div>
              </article>

              <article className="lp-feature">
                <div>
                  <h3>Budgets with a month-end forecast</h3>
                  <p>Set a monthly limit per category and get a notification at 80%. The forecast counts recurring bills such as rent once, at their usual amount, and projects only the rest from your daily pace, so paying rent on the 1st doesn't inflate the month.</p>
                </div>
                <div className="panel" aria-hidden="true">
                  <table className="table static">
                    <thead><tr><th>Category</th><th className="right">Budget</th><th className="right">Spent</th><th style={{ width: "34%" }}>Progress</th></tr></thead>
                    <tbody>
                      {[["Food", 200000, 121100], ["Transport", 120000, 118000], ["Utilities", 60000, 37475]].map(([n, l, sp]) => {
                        const pct = Math.round(((sp as number) / (l as number)) * 100);
                        return <tr key={n}><td>{n}</td><td className="num">{money(l as number)}</td><td className="num">{money(sp as number)}</td>
                          <td><div className="progress-cell"><div className="bar"><i className={pct >= 80 ? "warn" : ""} style={{ width: `${pct}%` }} /></div><span className="num text-2">{pct}%</span></div></td></tr>;
                      })}
                    </tbody>
                  </table>
                  <p className="panel-pad text-2" style={{ borderTop: "1px solid var(--border)" }}>Projected <b className="num">{money(SAMPLE_TREND.current.projectedCents)}</b> by month end</p>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="lp-section" id="how">
          <div className="lp-wrap">
            <h2>How it works</h2>
            <ol className="lp-steps">
              <li><span className="step-no">1</span><h3>Create a group</h3><p>Name it after your room, trip or project, and share the invite code with the others.</p></li>
              <li><span className="step-no">2</span><h3>Add expenses as they happen</h3><p>Enter the amount, who paid and how to split it. Everyone's balance updates straight away.</p></li>
              <li><span className="step-no">3</span><h3>Settle up</h3><p>Follow the suggested payments. The person receiving the money confirms it, and the group is square.</p></li>
            </ol>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <span className="logo"><LogoMark size={20} />FairSplit</span>
          <span>© 2026 FairSplit. Built for students sharing rooms, trips and projects.</span>
          <nav aria-label="Footer"><a href="#features">Features</a><a href="#how">How it works</a><a href="/signin" onClick={to("/signin")}>Sign in</a></nav>
        </div>
      </footer>
    </div>
  );
}
