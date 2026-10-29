import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { ErrorText, Modal, Spinner } from "./ui";
import { useToast } from "./toast";

type Group = { id: string; name: string; inviteCode: string };
type Person = { userId: string; name: string };

/**
 * Owner-only: rename, regenerate the invite code, transfer ownership, delete (transfer and delete are confirmed by
 * typing the group name). `others`: the members ownership can go to. `focus="transfer"` opens at that section
 * (from "Transfer ownership first" when the owner tries to leave).
 */
export function GroupSettings({ group, others, focus, onClose, onChanged, onDeleted, onTransferred }: {
  group: Group; others: Person[]; focus?: "transfer"; onClose: () => void; onChanged: () => void; onDeleted: () => void; onTransferred: (to: Person) => void;
}) {
  const [name, setName] = useState(group.name);
  const [code, setCode] = useState(group.inviteCode);
  const [confirm, setConfirm] = useState("");
  const [to, setTo] = useState("");
  const [confirmTransfer, setConfirmTransfer] = useState("");
  const transferRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (focus !== "transfer") return;
    const t = setTimeout(() => { transferRef.current?.scrollIntoView({ block: "center" }); transferRef.current?.focus(); }, 60); // after the modal's own focus
    return () => clearTimeout(t);
  }, [focus]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<Record<string, string>>({});
  const toast = useToast();

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setErr({});
    try { await fn(); } catch (x: any) { setErr({ [key]: x.message }); } finally { setBusy(""); }
  }
  const rename = (e: FormEvent) => { e.preventDefault(); run("name", async () => { await api(`/groups/${group.id}`, { method: "PATCH", body: JSON.stringify({ name }) }); toast("Group renamed"); onChanged(); }); };
  const regenerate = () => run("code", async () => { const r = await api(`/groups/${group.id}/invite-code`, { method: "POST" }); setCode(r.inviteCode); toast("New invite code created"); onChanged(); });
  const transfer = (e: FormEvent) => {
    e.preventDefault();
    const person = others.find(o => o.userId === to);
    if (!person) return;
    run("transfer", async () => {
      await api(`/groups/${group.id}/owner`, { method: "POST", body: JSON.stringify({ userId: to, confirmName: confirmTransfer }) });
      onTransferred(person);
    });
  };
  const remove = (e: FormEvent) => { e.preventDefault(); run("delete", async () => { await api(`/groups/${group.id}`, { method: "DELETE", body: JSON.stringify({ confirmName: confirm }) }); toast(`Deleted ${group.name}`); onDeleted(); }); };

  return (
    <Modal open title="Group settings" onClose={onClose} footer={<button data-sound="click" className="btn" onClick={onClose}>Done</button>}>
      <form className="modal-form" onSubmit={rename}>
        <label className="field">Group name
          <input value={name} required minLength={2} maxLength={100} onChange={e => setName(e.target.value)} />
        </label>
        <ErrorText text={err.name} />
        <div><button data-sound="click" className="btn sm" disabled={busy === "name" || name.trim() === group.name || name.trim().length < 2}>Save name</button></div>
      </form>
      <div className="settings-block">
        <h3>Invite code</h3>
        <div className="upi-id"><code>{code}</code><button className="link" onClick={regenerate} disabled={busy === "code"}>{busy === "code" ? "Creating…" : "Regenerate"}</button></div>
        <p className="hint">Regenerating stops the old code from working. People already in the group stay in.</p>
        <ErrorText text={err.code} />
      </div>
      <form className="settings-block" onSubmit={transfer}>
        <h3>Transfer ownership</h3>
        {others.length ? <>
          <p className="hint">The new owner can rename the group, manage the invite code and members, edit anyone's expenses and delete the group. You stay in the group as a normal member.</p>
          <label className="field">New owner
            <select ref={transferRef} value={to} onChange={e => setTo(e.target.value)}>
              <option value="">Choose a member</option>
              {others.map(o => <option key={o.userId} value={o.userId}>{o.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Type <b>{group.name}</b> to confirm</span>
            <input value={confirmTransfer} onChange={e => setConfirmTransfer(e.target.value)} autoComplete="off" />
          </label>
          <ErrorText text={err.transfer} />
          <div><button data-sound="click" className="btn sm" disabled={!to || confirmTransfer.trim() !== group.name || busy === "transfer"} aria-busy={busy === "transfer"}>{busy === "transfer" && <Spinner />}{busy === "transfer" ? "Transferring…" : "Transfer ownership"}</button></div>
        </> : <p className="hint">Invite someone first: ownership can only go to another member of the group.</p>}
      </form>
      <form className="settings-block danger-zone" onSubmit={remove}>
        <h3>Delete group</h3>
        <p className="hint">This removes the group, all of its expenses, payments and recurring bills for every member. It can't be undone.</p>
        <label className="field"><span>Type <b>{group.name}</b> to confirm</span>
          <input value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="off" />
        </label>
        <ErrorText text={err.delete} />
        <div><button className="btn danger sm" disabled={confirm.trim() !== group.name || busy === "delete"} aria-busy={busy === "delete"}>{busy === "delete" && <Spinner />}{busy === "delete" ? "Deleting…" : "Delete group"}</button></div>
      </form>
    </Modal>
  );
}

/**
 * Confirm dialog for leaving the group, or (owner) removing a member. Shows the server's "settle first" reason if
 * blocked. The owner can't leave: `owner` turns it into "Transfer ownership first" (or "delete the group" when alone).
 */
export function MemberExit({ groupId, member, self, owner, onClose, onDone }: {
  groupId: string; member: { userId: string; name: string }; self: boolean; onClose: () => void; onDone: () => void;
  owner?: { alone: boolean; openSettings: (focus?: "transfer") => void };
}) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function go() {
    setBusy(true); setErr("");
    try {
      await api(self ? `/groups/${groupId}/leave` : `/groups/${groupId}/members/${member.userId}`, { method: self ? "POST" : "DELETE" });
      toast(self ? "You left the group" : `Removed ${member.name}`);
      onDone();
    } catch (x: any) { setErr(x.message); setBusy(false); }
  }
  if (owner) {
    return (
      <Modal open title="Leave this group?" onClose={onClose}
        footer={<>
          <button data-sound="click" className="btn" onClick={onClose}>Cancel</button>
          {owner.alone
            ? <button data-sound="click" className="btn primary" onClick={() => owner.openSettings()} data-autofocus>Open group settings</button>
            : <button data-sound="click" className="btn primary" onClick={() => owner.openSettings("transfer")} data-autofocus>Transfer ownership first</button>}
        </>}>
        <p>{owner.alone
          ? "You're the only member, so there's nobody to hand the group to. Delete it from Group settings instead."
          : "You own this group, so someone else needs to take it over before you go. Transfer ownership to another member, then leave as a normal member."}</p>
      </Modal>
    );
  }
  return (
    <Modal open title={self ? "Leave this group?" : `Remove ${member.name}?`} onClose={onClose}
      footer={<>
        <button data-sound="click" className="btn" onClick={onClose} data-autofocus>Cancel</button>
        <button className="btn danger" onClick={go} disabled={busy || !!err}>{self ? "Leave group" : "Remove"}</button>
      </>}>
      <p>{self ? "You'll stop seeing this group. Past expenses stay in the group's history." : `${member.name} will lose access to the group. Their past expenses stay in its history.`}</p>
      <p className="hint">Only possible when the balance is ₹0.00 and no payment is pending.</p>
      <ErrorText text={err} />
    </Modal>
  );
}
