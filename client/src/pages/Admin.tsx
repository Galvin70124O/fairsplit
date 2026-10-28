import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { api } from "../api";
import { MonitorPlay } from "lucide-react";
import { Empty, ErrorText, Modal, PageHead, Skeleton, SkeletonRows, shortDate, Spinner } from "../ui";
import { useToast } from "../toast";

type Stats = { users: number; groups: number; expenses: number; settlements: number; activeDemos: number; receipts: { count: number; bytes: number } };
// Neon's free plan has 1 GB of storage in total, and receipt photos are stored in the database.
const NEON_FREE_BYTES = 1024 ** 3;
const mb = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0)} MB`;
type Demo = { userId: string; name: string; email: string; createdAt: string; expiresAt: string | null; groups: number };

const left = (iso: string | null) => {
  if (!iso) return "No expiry";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "Expired";
  const h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3);
  return h ? `in ${h}h ${m}m` : `in ${m}m`;
};
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

/** Admin only (the API answers 404 to anyone else): real-usage stats and per-session demo workspaces. */
export default function Admin() {
  const [stats, setStats] = useState<Stats>();
  const [demos, setDemos] = useState<Demo[]>();
  const [err, setErr] = useState("");
  const [launching, setLaunching] = useState(false);
  const [removing, setRemoving] = useState<Demo>();
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = () => Promise.all([api("/admin/stats").then(setStats), api("/admin/demos").then(setDemos)]).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function launch() {
    // Open the tab inside the click (so it isn't blocked as a popup), then point it at the demo once it exists.
    const tab = window.open("", "_blank");
    setLaunching(true); setErr("");
    try {
      const r = await api("/admin/demo", { method: "POST" });
      const url = `${window.location.origin}/#demo=${encodeURIComponent(r.token)}`;
      if (tab) tab.location.href = url; else window.open(url, "_blank");
      toast(`Demo workspace ready in ${(r.ms / 1000).toFixed(1)} s. It opened in a new tab.`);
      load();
    } catch (e: any) { tab?.close(); setErr(e.message); }
    finally { setLaunching(false); }
  }
  async function remove() {
    if (!removing) return;
    setBusy(true);
    try { await api(`/admin/demos/${removing.userId}`, { method: "DELETE" }); toast("Demo workspace deleted"); setRemoving(undefined); load(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHead title="Admin" sub="Real usage, and demo workspaces for showing FairSplit to people.">
        <button data-sound="click" className="btn primary" onClick={launch} disabled={launching}><ExternalLink size={16} /> {launching ? "Creating…" : "Launch demo workspace"}</button>
      </PageHead>
      <ErrorText text={err} />
      <section className="stat-row admin-stats" aria-label="Real usage (demo data excluded)">
        {([["Users", "users"], ["Groups", "groups"], ["Expenses", "expenses"], ["Settlements", "settlements"]] as const).map(([label, k]) => (
          <div key={k} className="panel stat"><span>{label}</span>{stats ? <strong className="num">{stats[k]}</strong> : <Skeleton w={48} h={28} />}<small>Real accounts only</small></div>
        ))}
      </section>
      <p className="muted small receipt-storage">
        Receipt photos: {stats ? <>{stats.receipts.count} using {mb(stats.receipts.bytes)}, {((stats.receipts.bytes / NEON_FREE_BYTES) * 100).toFixed(1)}% of Neon's 1 GB free storage (demo workspaces included)</> : "…"}
      </p>

      <section className="section">
        <div className="section-head"><h2>Active demo workspaces</h2><small>Each is deleted automatically 24 hours after it was created</small></div>
        <div className="panel">
          {!demos ? <SkeletonRows rows={2} cols={4} /> : demos.length ? (
            <table className="table">
              <thead><tr><th>Created</th><th className="hide-sm">Account</th><th>Expires</th><th className="right"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {demos.map(d => (
                  <tr key={d.userId}>
                    <td className="col-date">{shortDate(d.createdAt)} <span className="muted">{time(d.createdAt)}</span><span className="cell-sub">{d.email}</span></td>
                    <td className="hide-sm text-2"><code className="mono">{d.email}</code></td>
                    <td className="text-2">{left(d.expiresAt)}</td>
                    <td className="right"><button className="link small danger-link" onClick={() => setRemoving(d)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty icon={MonitorPlay} text="No demo workspaces right now." action={<button className="link" onClick={launch}>Launch one</button>} />}
        </div>
      </section>

      <Modal open={!!removing} title="Delete this demo workspace?" onClose={() => setRemoving(undefined)}
        footer={<>
          <button data-sound="click" className="btn" onClick={() => setRemoving(undefined)} data-autofocus>Cancel</button>
          <button className="btn danger" onClick={remove} disabled={busy} aria-busy={busy}>{busy && <Spinner />}{busy ? "Deleting…" : "Delete workspace"}</button>
        </>}>
        <p>Its 7 demo users, groups, expenses and payments are removed now. Any tab still showing it will be signed out.</p>
      </Modal>
    </>
  );
}
