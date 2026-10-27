import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { AvatarRow, BalancePill, Empty, ErrorText, Modal, PageHead, Skeleton, SplitRing, User, memberColors, orderMembers, useOnExpenseSaved } from "../ui";
import { useToast } from "../toast";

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
  useOnExpenseSaved(() => { if (me) load(); });

  return (
    <>
      <PageHead title="Groups" sub="Rooms, trips and project teams you share costs with.">
        <button data-sound="click" className="btn" onClick={() => setDialog("join")}>Join group</button>
        <button data-sound="click" className="btn primary" onClick={() => setDialog("create")}>New group</button>
      </PageHead>
      <ErrorText text={err} />
      {!g ? (
        <div className="group-grid" aria-hidden="true">
          {[0, 1, 2].map(i => <div key={i} className="panel group-card"><Skeleton w="60%" h={20} /><Skeleton w="40%" h={12} /><Skeleton w="100%" h={28} /></div>)}
        </div>
      ) : g.length ? (
        <div className="group-grid">
          {g.map(x => {
            const members = orderMembers(x.members as any[]);
            const color = memberColors(members);
            return (
              <button key={x.id} className="panel group-card" onClick={() => openGroup(x.id)} aria-label={`${x.name}, ${members.length} members`}>
                <span className="gc-top">
                  <span style={{ minWidth: 0 }}>
                    <h2>{x.name}</h2>
                    <span className="gc-sub" style={{ display: "block" }}>{members.length} member{members.length === 1 ? "" : "s"} · {x._count.expenses} expense{x._count.expenses === 1 ? "" : "s"}</span>
                  </span>
                  {/* The logo's split circle, one segment per member in their colour. */}
                  <SplitRing size={44} thickness={7} slices={members.map((m: any) => ({ key: m.userId, name: m.user.name, value: 1, color: color(m.userId) }))} />
                </span>
                <span className="gc-bottom">
                  <AvatarRow people={members.map((m: any) => ({ name: m.user.name, color: color(m.userId) }))} />
                  {x.id in balances ? <BalancePill cents={balances[x.id]} /> : <Skeleton w={90} h={26} r={999} />}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="panel"><Empty art="notebook" title="No groups yet" text="Start one for your room, a trip or a project team, then share the invite code."
          action={<button data-sound="click" className="btn primary sm" onClick={() => setDialog("create")}>Create a group</button>} /></div>
      )}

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
        <button type="button" data-sound="click" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="group-form" data-sound="click" className="btn primary" disabled={busy || value.trim().length < (create ? 2 : 4)}>{create ? "Create group" : "Join group"}</button>
      </>}>
      <form id="group-form" className="modal-form" onSubmit={submit}>
        <label className="field">{create ? "Group name" : "Invite code"}
          <input value={value} onChange={e => setValue(e.target.value)} placeholder={create ? "Room 214" : "K7PX2M9QRT"} required />
          <span className="hint">{create ? "You can invite people after creating it." : "Ask a member for the code on their group page."}</span>
        </label>
        <ErrorText text={err} />
      </form>
    </Modal>
  );
}
