import { useEffect, useState } from "react";
import { api } from "./api";
import { Repeat } from "lucide-react";
import { Empty, ErrorText, Modal, SkeletonCards, money, shortDate } from "./ui";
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
        {!list ? <div className="panel-pad"><SkeletonCards count={2} /></div> : list.length ? (
          <ul className="rows recur-list">
            {list.map(t => (
              <li key={t.id}>
                <span className="note-icon pay" aria-hidden="true"><Repeat size={16} /></span>
                <span className="grow">
                  <b>{t.description}</b>
                  <small>{t.active ? `Next ${shortDate(t.nextRunAt)} · day ${t.dayOfMonth}` : "Paused"} · {t.payer.id === meId ? "You pay" : `${t.payer.name} pays`} {money(t.amountCents)}</small>
                </span>
                {t.active ? (t.myShareCents ? <span className="pill">Your share {money(t.myShareCents)}</span> : <span className="pill">Not in split</span>) : <span className="badge warn">Paused</span>}
                {canEdit(t) && (
                  <span className="row-actions">
                    <button data-sound="click" className="btn sm" disabled={busy === t.id} onClick={() => toggle(t)}>{t.active ? "Pause" : "Resume"}</button>
                    <button className="btn sm ghost danger-link" onClick={() => setDeleting(t)}>Delete</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : <Empty art="notebook" title="No recurring bills" text="Rent, mess and Wi-Fi can add themselves. Tick Repeats monthly when you add one." />}
      </div>
      <ErrorText text={err} />
      <Modal open={!!deleting} title="Stop this recurring bill?" onClose={() => setDeleting(undefined)}
        footer={<>
          <button data-sound="click" className="btn" onClick={() => setDeleting(undefined)} data-autofocus>Cancel</button>
          <button className="btn danger" onClick={remove} disabled={busy === deleting?.id}>Stop repeating</button>
        </>}>
        <p>{deleting?.description} won't be added again. Bills it already created stay in the group's expenses.</p>
      </Modal>
    </section>
  );
}
