import { useEffect, useState } from "react";
import { api } from "./api";
import { Empty, ErrorText, Modal, SkeletonRows, money, shortDate } from "./ui";
import { useToast } from "./toast";

type Template = {
  id: string; description: string; amountCents: number; dayOfMonth: number; nextRunAt: string; active: boolean;
  category: string; payer: { id: string; name: string }; people: number; myShareCents: number;
};

/** Group page section: monthly templates with next date and amount, plus Pause/Resume and Delete. */
export default function RecurringBills({ groupId, meId, ownerId, onChanged }: { groupId: string; meId?: string; ownerId: string; onChanged: () => void }) {
  const [list, setList] = useState<Template[]>();
  const [busy, setBusy] = useState("");
  const [deleting, setDeleting] = useState<Template>();
  const [err, setErr] = useState("");
  const toast = useToast();
  const load = () => api(`/recurring?groupId=${groupId}`).then(setList).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [groupId]);

  async function toggle(t: Template) {
    setBusy(t.id);
    try { await api(`/recurring/${t.id}`, { method: "PATCH", body: JSON.stringify({ active: !t.active }) }); toast(t.active ? `Paused ${t.description}` : `Resumed ${t.description}`); await load(); }
    catch (e: any) { toast(e.message, "error"); }
    finally { setBusy(""); }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(deleting.id);
    try { await api(`/recurring/${deleting.id}`, { method: "DELETE" }); toast(`Stopped ${deleting.description}`); setDeleting(undefined); await load(); onChanged(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(""); }
  }
  const canEdit = (t: Template) => t.payer.id === meId || ownerId === meId;

  return (
    <section className="section">
      <div className="section-head"><h2>Recurring bills</h2><small>Added automatically each month</small></div>
      <div className="panel">
        {!list ? <SkeletonRows rows={2} cols={4} /> : list.length ? (
          <table className="table">
            <thead><tr><th>Bill</th><th className="hide-sm">Next</th><th className="hide-sm">Paid by</th><th className="right">Your share</th><th className="right hide-sm">Amount</th><th className="right"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {list.map(t => (
                <tr key={t.id}>
                  <td>
                    <span className="cell-main">{t.description}</span>
                    <span className="cell-sub">{t.active ? `Next ${shortDate(t.nextRunAt)}` : "Paused"} · {t.payer.id === meId ? "You pay" : `${t.payer.name} pays`} {money(t.amountCents)}</span>
                  </td>
                  <td className="hide-sm text-2">{t.active ? <>{shortDate(t.nextRunAt)} <span className="muted">· day {t.dayOfMonth}</span></> : <span className="badge">Paused</span>}</td>
                  <td className="hide-sm text-2">{t.payer.id === meId ? "You" : t.payer.name}</td>
                  <td className="num">{t.myShareCents ? money(t.myShareCents) : <span className="muted">Not in split</span>}</td>
                  <td className="num hide-sm">{money(t.amountCents)}</td>
                  <td className="right">
                    {canEdit(t) && (
                      <span className="row-buttons">
                        <button className="btn sm" disabled={busy === t.id} onClick={() => toggle(t)}>{t.active ? "Pause" : "Resume"}</button>
                        <button className="link small danger-link" onClick={() => setDeleting(t)}>Delete</button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text="No recurring bills. Tick Repeats monthly when you add an expense." />}
      </div>
      <ErrorText text={err} />
      <Modal open={!!deleting} title="Stop this recurring bill?" onClose={() => setDeleting(undefined)}
        footer={<>
          <button className="btn" onClick={() => setDeleting(undefined)} data-autofocus>Cancel</button>
          <button className="btn danger" onClick={remove} disabled={busy === deleting?.id}>Stop repeating</button>
        </>}>
        <p>{deleting?.description} won't be added again. Bills it already created stay in the group's expenses.</p>
      </Modal>
    </section>
  );
}
