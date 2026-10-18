import { FormEvent, useEffect, useState } from "react";
import { Plus, Ticket, Users } from "lucide-react";
import { api } from "../api";
import { AvatarStack, Empty, ErrorText, PageHead, SkeletonRows } from "../ui";
import { useToast } from "../toast";

export default function Groups({ openGroup }: { openGroup: (id: string) => void }) {
  const [g, setG] = useState<any[]>();
  const toast = useToast();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const load = () => api("/groups").then(setG).catch(e => setErr(e.message));
  useEffect(() => { void load(); }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    try { await api("/groups", { method: "POST", body: JSON.stringify({ name }) }); toast(`Created ${name}`); setName(""); load(); }
    catch (x: any) { setErr(x.message); }
  }
  async function join(e: FormEvent) {
    e.preventDefault();
    try { const joined = await api("/groups/join", { method: "POST", body: JSON.stringify({ inviteCode: code.trim() }) }); toast(`Joined ${joined.name}`); setCode(""); load(); }
    catch (x: any) { setErr(x.message); }
  }

  return (
    <>
      <PageHead title="Groups" sub="Rooms, trips and project teams you split costs with." />
      <ErrorText text={err} />
      <div className="grid wide-left">
        <section className="card">
          <div className="card-head"><h2>Your groups</h2></div>
          {!g ? <SkeletonRows rows={2} /> : g.length ? (
            <div className="group-tiles">
              {g.map(x => (
                <button className="group-tile" key={x.id} onClick={() => openGroup(x.id)}>
                  <span className="cat-bubble"><Users size={18} /></span>
                  <b>{x.name}</b>
                  <small>{x.members.length} members · {x._count.expenses} expenses</small>
                  <AvatarStack names={x.members.map((m: any) => m.user.name)} />
                </button>
              ))}
            </div>
          ) : <Empty icon={<Users size={20} />} title="No groups yet" text="Create one, or join with a friend's invite code." />}
        </section>
        <div className="stack">
          <section className="card">
            <h2><Plus size={16} /> New group</h2>
            <form className="row-form" onSubmit={create}>
              <input placeholder="Group name, e.g. Room 214" value={name} onChange={e => setName(e.target.value)} required minLength={2} />
              <button className="btn primary">Create</button>
            </form>
          </section>
          <section className="card">
            <h2><Ticket size={16} /> Join with a code</h2>
            <form className="row-form" onSubmit={join}>
              <input placeholder="Invite code" value={code} onChange={e => setCode(e.target.value)} required />
              <button className="btn">Join</button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
