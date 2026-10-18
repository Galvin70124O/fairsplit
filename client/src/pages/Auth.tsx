import { FormEvent, useState } from "react";
import { ArrowRight, ShieldCheck, Zap, Users } from "lucide-react";
import { api } from "../api";
import { ErrorText } from "../ui";

export default function Auth({ done }: { done: () => void }) {
  const [reg, setReg] = useState(false);
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api(`/auth/${reg ? "register" : "login"}`, { method: "POST", body: JSON.stringify(f) });
      localStorage.setItem("fairsplit_token", r.token);
      done();
    } catch (x: any) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="auth-hero" aria-hidden="true">
        <div className="brand"><span className="logo-mark">F</span>FairSplit</div>
        <div>
          <h2>Shared expenses,<br /><span className="accent-text">settled.</span></h2>
          <p>Track what your room, trip or project team spends, split it any way you like, and settle with the fewest payments.</p>
        </div>
        <div className="preview-card">
          <small>NET BALANCE</small>
          <strong className="num pos">+₹1,240.00</strong>
          <div className="preview-row"><span>Rahul → you</span><b className="num">₹620.00</b></div>
          <div className="preview-row"><span>Sneha → you</span><b className="num">₹620.00</b></div>
        </div>
        <ul className="auth-points">
          <li><Zap size={16} /> Four split modes, exact to the paisa</li>
          <li><Users size={16} /> Fewest transfers to settle a group</li>
          <li><ShieldCheck size={16} /> Budgets that warn you at 80%</li>
        </ul>
      </section>

      <section className="auth-card">
        <div className="brand mobile-only"><span className="logo-mark">F</span>FairSplit</div>
        <h1>{reg ? "Create your account" : "Welcome back"}</h1>
        <p className="muted">{reg ? "Start splitting in under a minute." : "Sign in to see your balances."}</p>
        <form onSubmit={submit}>
          {reg && (
            <label>Name
              <input required minLength={2} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            </label>
          )}
          <label>Email
            <input required type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          </label>
          <label>Password
            <input required type="password" minLength={8} autoComplete={reg ? "new-password" : "current-password"} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
          </label>
          <ErrorText text={err} />
          <button className="btn primary block" disabled={busy}>{busy ? "Please wait…" : reg ? "Create account" : "Sign in"} {!busy && <ArrowRight size={16} />}</button>
        </form>
        <button className="link" onClick={() => setReg(!reg)}>
          {reg ? "Already have an account? Sign in" : "New to FairSplit? Create an account"}
        </button>
      </section>
    </main>
  );
}
