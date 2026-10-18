import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { AvatarRow, Empty, ErrorText, Modal, PageHead, SkeletonRows, User } from "../ui";
import { useToast } from "../toast";
import { Balance } from "./Dashboard";

export default function Groups({ me, openGroup }: { me?: User; openGroup: (id: string) => void }) {
  const [g, setG] = useState<any[]>();
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [err, setErr] = useState("");
  const [dialog, setDialog] = useState<"create" | "join">();
  const toast = useToast();

  const load = () => api("/groups").then((gs: any[]) => {
    setG(gs);
    Promise.all(gs.map(x => api(`/groups/${x.id}/settlements`).then(s => [x.id, me ? s.balances[me.id] ?? 0 : 0] as const)))
      .then(pairs => setBalances(Object.fromEntries(pairs))).catch(() => {});
  }).catch(e => setErr(e.message));
  useEffect(() => { if (me) load(); }, [me?.id]);

  return (
    <>
      <PageHead title="Groups" sub="Rooms, trips and project teams you share costs with.">
        <button className="btn" onClick={() => setDialog("join")}>Join group</button>
        <button className="btn primary" onClick={() => setDialog("create")}>New group</button>
      </PageHead>
      <ErrorText text={err} />
      <div className="panel">
        {!g ? <SkeletonRows rows={3} /> : g.length ? (
          <table className="table">
            <thead><tr><th>Name</th><th className="hide-sm">Members</th><th className="right hide-sm">Expenses</th><th className="right">Your balance</th></tr></thead>
            <tbody>
              {g.map(x => (
                <tr key={x.id} className="clickable" onClick={() => openGroup(x.id)}>
                  <td>
                    <button className="link-reset cell-main" onClick={e => { e.stopPropagation(); openGroup(x.id); }}>{x.name}</button>
                    <span className="cell-sub">{x.members.length} members · {x._count.expenses} expenses</span>
                  </td>
                  <td className="hide-sm"><span className="members-cell"><AvatarRow names={x.members.map((m: any) => m.user.name)} /><span className="text-2">{x.members.length}</span></span></td>
                  <td className="num hide-sm">{x._count.expenses}</td>
                  <td className="num">{x.id in balances ? <Balance cents={balances[x.id]} /> : <span className="muted">…</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text="You're not in any groups yet." action={<button className="link" onClick={() => setDialog("create")}>Create a group</button>} />}
      </div>

      {dialog && <GroupDialog kind={dialog} onClose={() => setDialog(undefined)}
        onDone={(msg, id) => { toast(msg); setDialog(undefined); load(); if (id) openGroup(id); }} />}
    </>
  );
}

function GroupDialog({ kind, onClose, onDone }: { kind: "create" | "join"; onClose: () => void; onDone: (msg: string, id?: string) => void }) {
  const [value, setValue] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const create = kind === "create";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = create
        ? await api("/groups", { method: "POST", body: JSON.stringify({ name: value.trim() }) })
        : await api("/groups/join", { method: "POST", body: JSON.stringify({ inviteCode: value.trim() }) });
      onDone(create ? `Created ${r.name}` : `Joined ${r.name}`, r.id);
    } catch (x: any) { setErr(x.message); setBusy(false); }
  }

  return (
    <Modal open title={create ? "New group" : "Join a group"} onClose={onClose}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="group-form" className="btn primary" disabled={busy || value.trim().length < (create ? 2 : 4)}>{create ? "Create group" : "Join group"}</button>
      </>}>
      <form id="group-form" className="modal-form" onSubmit={submit}>
        <label className="field">{create ? "Group name" : "Invite code"}
          <input value={value} onChange={e => setValue(e.target.value)} placeholder={create ? "Room 214" : "FAIRSPLIT-DEMO"} required />
          <span className="hint">{create ? "You can invite people after creating it." : "Ask a member for the code on their group page."}</span>
        </label>
        <ErrorText text={err} />
      </form>
    </Modal>
  );
}
