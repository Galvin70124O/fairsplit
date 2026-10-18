import { FormEvent, useState } from "react";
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
        <div className="brand big">Fair<span>Split</span></div>
        <h2>Split bills.<br />Not friendships.</h2>
        <p>Rent, mess fees, midnight Maggi runs. FairSplit keeps hostel money simple and fair.</p>
        <div className="floaties">
          <span style={{ ["--d" as any]: "0s" }}>🍕</span>
          <span style={{ ["--d" as any]: ".6s" }}>🛺</span>
          <span style={{ ["--d" as any]: "1.2s" }}>🏠</span>
          <span style={{ ["--d" as any]: "1.8s" }}>🎬</span>
          <span style={{ ["--d" as any]: "2.4s" }}>💡</span>
        </div>
        <div className="hero-card">
          <b>Room 214 · Pizza night</b>
          <div><span>Arjun → Priya</span><b>₹180</b></div>
          <div><span>Rahul → Priya</span><b>₹180</b></div>
          <small>✨ settled in 2 taps</small>
        </div>
      </section>

      <section className="auth-card">
        <div className="brand mobile-only">Fair<span>Split</span></div>
        <h1>{reg ? "Join the squad 🎉" : "Welcome back 👋"}</h1>
        <p className="muted">{reg ? "Create an account to start splitting." : "Sign in to see who owes what."}</p>
        <form onSubmit={submit}>
          {reg && (
            <label>Name
              <input required minLength={2} placeholder="Your name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            </label>
          )}
          <label>Email
            <input required type="email" placeholder="you@college.edu" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          </label>
          <label>Password
            <input required type="password" minLength={8} placeholder="At least 8 characters" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
          </label>
          <ErrorText text={err} />
          <button className="btn primary block" disabled={busy}>{busy ? "Please wait…" : reg ? "Create account" : "Sign in"}</button>
        </form>
        <button className="link" onClick={() => setReg(!reg)}>
          {reg ? "Already have an account? Sign in" : "New here? Create an account"}
        </button>
      </section>
    </main>
  );
}
