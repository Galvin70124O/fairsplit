import { ArrowRight } from "lucide-react";
import ReceiptCard from "../Receipt";
import HandoffCard from "../Handoff";
import { Cta, GroupRingCard, MarketingShell, SAMPLE_RECEIPT, color, person } from "./Marketing";
import type { PublicPath } from "../App";

type Nav = { path: PublicPath; navigate: (p: PublicPath) => void; signedIn: boolean };

/** A hand-drawn style underline that inks itself in under the hero phrase. */
const Underline = () => (
  <svg className="hand-underline" viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true">
    <path d="M4 12.5C48 6 96 4.5 148 6.5c40 1.5 78 3.5 118 2.2 10-.3 20-1.2 30-2.4" fill="none" stroke="var(--warn)" strokeWidth="5" strokeLinecap="round" />
    <path d="M30 15c50-4 120-5 190-3" fill="none" stroke="var(--warn)" strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
  </svg>
);

const TEASE_FEATURES = [
  ["Four ways to split", "Equal, %, shares or exact. Every paisa adds up."],
  ["Fewest payments", "FairSplit works out who pays whom to square up."],
  ["UPI in one tap", "Pay from your phone, then the receiver confirms."],
] as const;
const TEASE_STEPS = ["Create a group", "Add expenses", "See who owes whom", "Settle with UPI"];

export default function Landing(nav: Nav) {
  const to = (p: PublicPath) => (e: React.MouseEvent) => { e.preventDefault(); nav.navigate(p); };
  return (
    <MarketingShell {...nav}>
      <section className="lp-wrap lp-hero">
        <div>
          <h1>Fair shares for <em className="underlined">shared rooms.<Underline /></em></h1>
          <p>Rent, mess fees, the 2 a.m. Maggi run. FairSplit keeps track of who paid for what in your room, trip or project team, splits every bill to the paisa, and tells you the fewest payments to square up.</p>
          <div className="lp-cta">
            <a href="/register" data-sound="click" className="btn primary" onClick={to("/register")}>Start splitting, it's free</a>
            <a href="/how-it-works" data-sound="click" className="btn" onClick={to("/how-it-works")}>See how it works</a>
          </div>
        </div>
        {/* Papers on a table: tilted and overlapping, they straighten when you hover the stack. */}
        <div className="lp-stage" aria-hidden="true">
          <div className="paper" {...{ inert: "" }}><GroupRingCard /></div>
          <div className="paper" {...{ inert: "" }}><ReceiptCard expense={SAMPLE_RECEIPT} meId="p" colorOf={color} onEdit={() => {}} onDeleted={() => {}} /></div>
          <div className="paper" {...{ inert: "" }}>
            <HandoffCard from={{ name: person("r").name, label: "Rahul", color: color("r") }} to={{ name: person("p").name, label: "You", color: color("p") }} amountCents={34000} status="PENDING" meta="UPI · just now" />
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap">
          <h2>Built around how hostel rooms actually spend</h2>
          <div className="teasers">
            {TEASE_FEATURES.map(([t, d]) => <div key={t} className="panel teaser"><h3>{t}</h3><p>{d}</p></div>)}
          </div>
          <a className="more-link" href="/features" onClick={to("/features")}>See all features <ArrowRight size={16} /></a>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap">
          <h2>How it works</h2>
          <ol className="teaser-steps">
            {TEASE_STEPS.map((s, i) => <li key={s}><span className="step-no">{i + 1}</span>{s}</li>)}
          </ol>
          <a className="more-link" href="/how-it-works" onClick={to("/how-it-works")}>See how it works <ArrowRight size={16} /></a>
        </div>
      </section>

      <Cta navigate={nav.navigate} signedIn={nav.signedIn} />
    </MarketingShell>
  );
}
