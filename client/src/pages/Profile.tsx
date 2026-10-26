import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Bell, ChevronRight, LogOut, Moon, PiggyBank, ShieldCheck, Sun, Volume2 } from "lucide-react";
import { play, setSoundsEnabled, soundsEnabled } from "../feedback";
import { Avatar, ErrorText, Loading, PageHead, Spinner } from "../ui";
import { useToast } from "../toast";

/** Same rule as the server: "name@handle", e.g. priya.nair@okhdfcbank. */
const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

type Props = { onSaved: (u: any) => void; go: (p: string) => void; dark: boolean; toggleTheme: () => void; logout: () => void };

export default function Profile({ onSaved, go, dark, toggleTheme, logout }: Props) {
  const [me, setMe] = useState<any>();
  const [f, setF] = useState({ name: "", upiId: "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [err, setErr] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [busy, setBusy] = useState("");
  const [sounds, setSounds] = useState(soundsEnabled);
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
      <PageHead title="Profile" />
      <div className="settings">
        <div className="panel profile-card">
          <Avatar name={me.name} size={56} color="var(--brand)" />
          <div style={{ minWidth: 0 }}><b>{me.name}</b><small>{me.email}</small></div>
        </div>

        <section className="section">
          <div className="panel">
            <ul className="rows">
              <li>
                <Volume2 size={18} aria-hidden="true" />
                <label className="grow switch-row" htmlFor="sounds"><b>Sounds</b><small>A soft click on buttons, a clink when a payment is confirmed.</small></label>
                <input id="sounds" type="checkbox" role="switch" className="switch" checked={sounds}
                  onChange={e => { setSounds(e.target.checked); setSoundsEnabled(e.target.checked); if (e.target.checked) play("click"); }} />
              </li>
            </ul>
          </div>
        </section>

        {/* On phones the tab bar has no Budgets or menu, so this page doubles as the "more" list. */}
        <section className="section phone-only">
          <div className="panel">
            <ul className="rows">
              <li><button className="row-btn" onClick={() => go("budgets")}><PiggyBank size={18} /><span className="grow"><b>Budgets</b></span><ChevronRight size={16} className="muted" /></button></li>
              <li><button className="row-btn" onClick={() => go("notifications")}><Bell size={18} /><span className="grow"><b>Notifications</b></span><ChevronRight size={16} className="muted" /></button></li>
              {me.isAdmin && <li><button className="row-btn" onClick={() => go("admin")}><ShieldCheck size={18} /><span className="grow"><b>Admin</b></span><ChevronRight size={16} className="muted" /></button></li>}
              <li><button className="row-btn" onClick={toggleTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}<span className="grow"><b>{dark ? "Light theme" : "Dark theme"}</b></span></button></li>
              <li><button className="row-btn danger-link" onClick={logout}><LogOut size={18} /><span className="grow"><b>{me.isDemo ? "Exit demo" : "Sign out"}</b></span></button></li>
            </ul>
          </div>
        </section>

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
            <div><button data-sound="click" className="btn primary" disabled={busy === "profile" || upiInvalid} aria-busy={busy === "profile"}>{busy === "profile" && <Spinner />}{busy === "profile" ? "Saving…" : "Save changes"}</button></div>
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
            <div><button data-sound="click" className="btn" disabled={busy === "password" || pwMismatch || pw.newPassword.length < 8 || !pw.currentPassword} aria-busy={busy === "password"}>{busy === "password" && <Spinner />}{busy === "password" ? "Changing…" : "Change password"}</button></div>
          </form>
        </section>}
      </div>
    </>
  );
}
