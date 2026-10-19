import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { ErrorText, Loading, PageHead } from "../ui";
import { useToast } from "../toast";

/** Same rule as the server: "name@handle", e.g. priya.nair@okhdfcbank. */
const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

export default function Profile({ onSaved }: { onSaved: (u: any) => void }) {
  const [me, setMe] = useState<any>();
  const [f, setF] = useState({ name: "", upiId: "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [err, setErr] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [busy, setBusy] = useState("");
  const toast = useToast();

  useEffect(() => {
    api("/auth/me").then(u => { setMe(u); setF({ name: u.name, upiId: u.upiId ?? "" }); }).catch(e => setErr(e.message));
  }, []);
  if (!me) return err ? <ErrorText text={err} /> : <Loading text="Loading profile" />;

  const upiInvalid = f.upiId.trim() !== "" && !UPI_ID.test(f.upiId.trim());
  const pwMismatch = pw.confirm !== "" && pw.confirm !== pw.newPassword;

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setBusy("profile"); setErr("");
    try { const u = await api("/auth/me", { method: "PATCH", body: JSON.stringify({ name: f.name, upiId: f.upiId.trim() }) }); setMe(u); onSaved(u); toast("Profile saved"); }
    catch (x: any) { setErr(x.message); }
    finally { setBusy(""); }
  }
  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setBusy("password"); setPwErr("");
    try { await api("/auth/password", { method: "POST", body: JSON.stringify({ currentPassword: pw.currentPassword, newPassword: pw.newPassword }) }); setPw({ currentPassword: "", newPassword: "", confirm: "" }); toast("Password changed"); }
    catch (x: any) { setPwErr(x.message); }
    finally { setBusy(""); }
  }

  return (
    <>
      <PageHead title="Profile" sub={me.email} />
      <div className="settings">
        <section className="section">
          <div className="section-head"><h2>Details</h2></div>
          <form className="panel panel-pad settings-form" onSubmit={saveProfile}>
            <label className="field">Name
              <input required minLength={2} maxLength={80} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
            </label>
            <label className="field"><span>UPI ID <span className="hint">(optional)</span></span>
              <input value={f.upiId} placeholder="yourname@okhdfcbank" autoCapitalize="none" spellCheck={false} aria-invalid={upiInvalid} disabled={me.isDemo}
                onChange={e => setF({ ...f, upiId: e.target.value })} />
              <span className={upiInvalid ? "error" : "hint"}>{me.isDemo ? "Demo accounts keep a fake @fairsplit UPI ID, so no real money can be sent to them." : upiInvalid ? "Enter a UPI ID in the form name@bank." : "Group members see this so they can pay you with any UPI app."}</span>
            </label>
            <ErrorText text={err} />
            <div><button className="btn primary" disabled={busy === "profile" || upiInvalid}>{busy === "profile" ? "Saving…" : "Save changes"}</button></div>
          </form>
        </section>

        {me.isDemo ? <p className="hint section">Demo accounts don't have a password. They're opened from the Admin page and deleted when they expire.</p> : <section className="section">
          <div className="section-head"><h2>Password</h2></div>
          <form className="panel panel-pad settings-form" onSubmit={changePassword}>
            <label className="field">Current password
              <input type="password" required autoComplete="current-password" value={pw.currentPassword} onChange={e => setPw({ ...pw, currentPassword: e.target.value })} />
            </label>
            <label className="field">New password
              <input type="password" required minLength={8} autoComplete="new-password" value={pw.newPassword} onChange={e => setPw({ ...pw, newPassword: e.target.value })} />
              <span className="hint">At least 8 characters.</span>
            </label>
            <label className="field">Confirm new password
              <input type="password" required autoComplete="new-password" aria-invalid={pwMismatch} value={pw.confirm} onChange={e => setPw({ ...pw, confirm: e.target.value })} />
              {pwMismatch && <span className="error">The passwords don't match.</span>}
            </label>
            <ErrorText text={pwErr} />
            <div><button className="btn" disabled={busy === "password" || pwMismatch || pw.newPassword.length < 8 || !pw.currentPassword}>{busy === "password" ? "Changing…" : "Change password"}</button></div>
          </form>
        </section>}
      </div>
    </>
  );
}
