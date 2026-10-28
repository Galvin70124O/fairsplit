import { FormEvent, useState } from "react";
import { api } from "../api";
import { ErrorText, LogoMark, Spinner, WakeNote, useSlow } from "../ui";
import type { PublicPath } from "../App";
import type { DeepLink } from "../links";

/** `next`: the invite or group link that brought them here; it opens once they're signed in. */
export default function Auth({ mode, navigate, done, next }: { mode: "signin" | "register"; navigate: (p: PublicPath) => void; done: () => Promise<unknown>; next?: DeepLink }) {
  const reg = mode === "register";
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const slow = useSlow(busy);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api(`/auth/${reg ? "register" : "login"}`, { method: "POST", body: JSON.stringify(f) });
      // The server set the httpOnly session cookie; App re-checks /api/auth/me with a fresh request cache.
      await done();
    } catch (x: any) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="panel auth-box">
        <a className="logo" href="/" onClick={e => { e.preventDefault(); navigate("/"); }}><LogoMark size={28} />FairSplit</a>
        <h1>{reg ? "Pull up a chair" : "Welcome back"}</h1>
        <p>{reg ? "Free for students. Invite your roommates once you're in." : "Sign in with the email you registered with."}</p>
        {next && (
          <p className="auth-next" role="note">
            {next.kind === "join"
              ? <>You've been invited to a FairSplit group. {reg ? "Create an account" : "Sign in"} and we'll take you straight to it.</>
              : <>{reg ? "Create an account or sign in" : "Sign in"} to open the group you were sent.</>}
          </p>
        )}
        <form className="auth-form" onSubmit={submit}>
          {reg && (
            <label className="field">Name
              <input required minLength={2} autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            </label>
          )}
          <label className="field">Email
            <input required type="email" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          </label>
          <label className="field">Password
            <input required type="password" minLength={8} autoComplete={reg ? "new-password" : "current-password"} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
            {reg && <span className="hint">At least 8 characters.</span>}
          </label>
          <ErrorText text={err} />
          <button data-sound="click" className="btn primary block" disabled={busy} aria-busy={busy}>{busy && <Spinner />}{busy ? "Please wait…" : reg ? "Create account" : "Sign in"}</button>
          <WakeNote show={slow} />
        </form>
        <p className="auth-alt">
          {reg ? "Already have an account? " : "New to FairSplit? "}
          <a href={reg ? "/signin" : "/register"} onClick={e => { e.preventDefault(); navigate(reg ? "/signin" : "/register"); }}>
            {reg ? "Sign in" : "Create an account"}
          </a>
        </p>
      </div>
    </main>
  );
}
