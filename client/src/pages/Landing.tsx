import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { startDemo } from "../api";
import { ErrorText, Spinner, WakeNote, useSlow } from "../ui";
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

/* Tiny original line drawings for the teasers: ink in currentColor, one teal or saffron accent each. */
const Mini = ({ children }: { children: React.ReactNode }) => (
  <svg className="mini" width="44" height="44" viewBox="0 0 44 44" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const MINI = {
  // A circle cut into four uneven slices, one lifted out.
  split: <Mini><path d="M22 6a16 16 0 0 1 15.4 11.6L22 22Z" fill="var(--brand)" fillOpacity=".2" stroke="var(--brand)" strokeWidth="1.8" /><path d="M20 24 4.9 28.3A16 16 0 0 1 20 6v18Z" stroke="currentColor" strokeWidth="1.8" /><path d="M21.5 25.5 36.8 21A16 16 0 0 1 9 34.6Z" stroke="currentColor" strokeWidth="1.8" /></Mini>,
  // Three people, three arrows converging on one: fewer payments.
  fewest: <Mini><circle cx="8" cy="9" r="4" stroke="currentColor" strokeWidth="1.8" /><circle cx="8" cy="22" r="4" stroke="currentColor" strokeWidth="1.8" /><circle cx="8" cy="35" r="4" stroke="currentColor" strokeWidth="1.8" /><circle cx="36" cy="22" r="5" fill="var(--brand)" fillOpacity=".2" stroke="var(--brand)" strokeWidth="1.8" /><path d="M13 10.5 29 19M13 22h16M13 33.5 29 25" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.5 2.5" /><path d="m27 17 3.5 2.3-1.8 3.7" stroke="var(--brand)" strokeWidth="1.6" /></Mini>,
  // A phone with a tap ripple: UPI in one tap.
  upi: <Mini><rect x="11" y="4" width="20" height="36" rx="4" stroke="currentColor" strokeWidth="1.8" /><path d="M18 8h6" stroke="currentColor" strokeWidth="1.6" /><circle cx="21" cy="24" r="3" fill="var(--brand)" stroke="var(--brand)" strokeWidth="1.6" /><path d="M14.5 24a6.5 6.5 0 0 1 13 0M11.5 24a9.5 9.5 0 0 1 19 0" stroke="var(--brand)" strokeWidth="1.5" strokeOpacity=".6" /></Mini>,
  // Three heads around a table: a group.
  group: <Mini><circle cx="12" cy="14" r="4.5" stroke="currentColor" strokeWidth="1.8" /><circle cx="32" cy="14" r="4.5" stroke="currentColor" strokeWidth="1.8" /><circle cx="22" cy="10" r="4.5" fill="var(--warn)" fillOpacity=".25" stroke="var(--warn)" strokeWidth="1.8" /><path d="M6 32h32M10 32v6M34 32v6" stroke="currentColor" strokeWidth="1.8" /><path d="M5 27c1-4 4-6 7-6s6 2 7 6M25 27c1-4 4-6 7-6s6 2 7 6" stroke="currentColor" strokeWidth="1.6" /></Mini>,
  // A small receipt with a torn edge.
  receipt: <Mini><path d="M11 5h22v32l-3.7-2.4-3.6 2.4-3.7-2.4-3.7 2.4-3.6-2.4L11 37Z" stroke="currentColor" strokeWidth="1.8" /><path d="M16 13h12M16 19h8M16 25h12" stroke="currentColor" strokeWidth="1.5" strokeOpacity=".55" /><path d="M24 19h4" stroke="var(--warn)" strokeWidth="2" /></Mini>,
  // A tiny split ring.
  ring: <Mini><circle cx="22" cy="22" r="14" stroke="var(--fill)" strokeWidth="6" /><path d="M22 8a14 14 0 0 1 13.3 9.7" stroke="var(--m1)" strokeWidth="6" /><path d="M35.9 20.6A14 14 0 0 1 24.6 35.8" stroke="var(--m2)" strokeWidth="6" /><path d="M21.4 36A14 14 0 0 1 8.2 25.4" stroke="var(--m3)" strokeWidth="6" /><path d="M8 22.4A14 14 0 0 1 19.4 8.2" stroke="var(--m4)" strokeWidth="6" /></Mini>,
  // Two circles, a hand-off arrow and a tick: settled.
  settle: <Mini><circle cx="9" cy="22" r="5.5" stroke="currentColor" strokeWidth="1.8" /><circle cx="35" cy="22" r="5.5" stroke="currentColor" strokeWidth="1.8" /><path d="M16 22h11" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.5 2.5" /><path d="m25 19 3 3-3 3" stroke="currentColor" strokeWidth="1.6" /><circle cx="35" cy="9" r="5" fill="var(--pos)" fillOpacity=".18" stroke="var(--pos)" strokeWidth="1.6" /><path d="m32.8 9 1.6 1.6 3-3" stroke="var(--pos)" strokeWidth="1.6" /></Mini>,
};

const TEASE_FEATURES = [
  ["Four ways to split", "Equal, %, shares or exact. Every paisa adds up.", MINI.split],
  ["Fewer payments", "FairSplit works out who pays whom to square up.", MINI.fewest],
  ["UPI in one tap", "Pay from your phone, then the receiver confirms.", MINI.upi],
] as const;
const TEASE_STEPS = [
  ["Create a group", "Name it, share the invite code.", MINI.group],
  ["Add expenses", "Who paid, and who was in on it.", MINI.receipt],
  ["See who owes whom", "Balances update straight away.", MINI.ring],
  ["Settle with UPI", "Pay, they confirm, all square.", MINI.settle],
] as const;

export default function Landing(nav: Nav & { onDemo: (token: string, groupId: string) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const slow = useSlow(busy);
  // If the visitor has moved on (e.g. to Sign in) when the demo arrives, don't switch them into it.
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  async function tryDemo() {
    setBusy(true); setErr("");
    try {
      const r = await startDemo();
      if (here.current) await nav.onDemo(r.token, r.groupId);
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }
  const to = (p: PublicPath) => (e: React.MouseEvent) => { e.preventDefault(); nav.navigate(p); };
  return (
    <MarketingShell {...nav}>
      <section className="lp-wrap lp-hero">
        <div>
          <h1>Fair shares for <em className="underlined">shared rooms.<Underline /></em></h1>
          <p>Rent, mess fees, the 2 a.m. Maggi run. FairSplit keeps track of who paid for what in your room, trip or project team, splits every bill to the paisa, and works out who should pay whom to square up.</p>
          <div className="lp-cta">
            <a href="/register" data-sound="click" className="btn primary" onClick={to("/register")}>Start splitting, it's free</a>
            <button type="button" data-sound="click" className="btn" onClick={tryDemo} disabled={busy}>
              {busy ? <><Spinner /> Setting up your demo…</> : "Try a demo"}
            </button>
          </div>
          <p className="lp-demo-note">No sign-up. A private sample group with made-up data, deleted after 24 hours.</p>
          <WakeNote show={slow} />
          <ErrorText text={err} />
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
            {TEASE_FEATURES.map(([t, d, art]) => <div key={t} className="panel teaser">{art}<h3>{t}</h3><p>{d}</p></div>)}
          </div>
          <a className="more-link" href="/features" onClick={to("/features")}>See all features <ArrowRight size={16} /></a>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap">
          <h2>How it works</h2>
          <ol className="teaser-steps">
            {TEASE_STEPS.map(([t, d, art], i) => (
              <li key={t} className="panel">
                <span className="step-top"><span className="step-no">{i + 1}</span>{art}</span>
                <h3>{t}</h3><p>{d}</p>
              </li>
            ))}
          </ol>
          <a className="more-link" href="/how-it-works" onClick={to("/how-it-works")}>See how it works <ArrowRight size={16} /></a>
        </div>
      </section>

      <Cta navigate={nav.navigate} signedIn={nav.signedIn} />
    </MarketingShell>
  );
}
