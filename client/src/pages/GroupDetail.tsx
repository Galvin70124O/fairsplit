import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import ExpenseMenu from "../ExpenseMenu";
import UpiPay, { isDemoUpi } from "../UpiPay";
import { GroupSettings, MemberExit } from "../GroupManage";
import RecurringBills from "../RecurringBills";
import { AvatarRow, Empty, ErrorText, Loading, Modal, MonthRow, PageHead, SkeletonRows, User, byMonth, money, shortDate } from "../ui";

const PAGE = 15;
import { useToast } from "../toast";

type Person = { id: string; name: string };
type Payment = {
  id: string; payerId: string; receiverId: string; amountCents: number; status: "PENDING" | "CONFIRMED" | "REJECTED";
  method: "UPI" | "CASH" | null; reference: string | null; createdAt: string; payer: Person; receiver: Person;
};
type Transfer = { from: string; to: string; amountCents: number };

const STATUS: Record<Payment["status"], { label: string; tone: string }> = {
  PENDING: { label: "Pending", tone: "warn" },
  CONFIRMED: { label: "Confirmed", tone: "pos" },
  REJECTED: { label: "Rejected", tone: "neg" },
};
const methodText = (p: Payment) => (p.method === "CASH" ? "Cash" : p.reference ? `UPI · ${p.reference}` : "UPI");

export default function GroupDetail({ id, me, go, onEdit }: { id: string; me?: User; go: (p: string) => void; onEdit: (expenseId: string) => void }) {
  const [g, setG] = useState<any>();
  const [s, setS] = useState<{ balances: Record<string, number>; transfers: Transfer[]; pending: Payment[] }>();
  const [history, setHistory] = useState<Payment[]>();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState<Transfer>();
  const toast = useToast();

  const loadMoney = () => Promise.all([
    api(`/groups/${id}/settlements`).then(setS),
    api(`/groups/${id}/settlements/history`).then(setHistory),
  ]).catch(e => setErr(e.message));
  const [more, setMore] = useState(false);
  const [manage, setManage] = useState<"settings" | { userId: string; name: string }>();
  // Expenses are paged (newest first); balances and suggested payments come from /settlements over ALL expenses.
  const loadGroup = (count = PAGE) => api(`/groups/${id}?take=${Math.max(PAGE, count)}`).then(setG).catch(e => setErr(e.message));
  async function showMore() {
    setMore(true);
    try {
      const next = await api(`/groups/${id}?take=${PAGE}&skip=${g.expenses.length}`);
      setG((cur: any) => ({ ...cur, expenses: [...cur.expenses, ...next.expenses], _count: next._count }));
    } catch (e: any) { toast(e.message, "error"); }
    finally { setMore(false); }
  }

  useEffect(() => {
    if (!id) return;
    setG(undefined);
    setErr("");
    loadGroup();
    loadMoney();
  }, [id]);

  if (!id) return <Empty text="No group selected." action={<button className="link" onClick={() => go("groups")}>Back to groups</button>} />;
  if (err) return <ErrorText text={err} />;
  if (!g) return <Loading text="Loading group" />;

  const nameOf = (uid: string) => (uid === me?.id ? "You" : g.members.find((m: any) => m.userId === uid)?.user.name ?? "Someone");
  const balances = s?.balances ?? {};
  const transfers = s?.transfers ?? [];
  const pending = s?.pending ?? [];
  const names: string[] = g.members.map((m: any) => m.user.name);

  async function act(key: string, path: string, done: string, method = "POST") {
    setBusy(key);
    try { await api(path, { method }); toast(done); await loadMoney(); }
    catch (e: any) { toast(e.message, "error"); }
    finally { setBusy(""); }
  }

  function copy() {
    navigator.clipboard?.writeText(g.inviteCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  }

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb"><button onClick={() => go("groups")}>Groups</button><span>/</span><span>{g.name}</span></nav>
      <PageHead title={g.name} sub={
        <span className="group-meta">
          <span className="members-cell"><AvatarRow names={names} /><span>{names.join(", ")}</span></span>
          <span className="sep" />
          <span>Invite code <code>{g.inviteCode}</code> <button className="link" onClick={copy}>{copied ? "Copied" : "Copy"}</button></span>
        </span>
      }>
        {g.ownerId === me?.id
          ? <button className="btn" onClick={() => setManage("settings")}>Group settings</button>
          : <button className="btn" onClick={() => me && setManage({ userId: me.id, name: me.name })}>Leave group</button>}
      </PageHead>

      <section className="section">
        <div className="section-head"><h2>Suggested payments</h2><small>Fewest payments to settle the group</small></div>
        <div className="panel">
          {!s ? <SkeletonRows rows={2} cols={3} /> : transfers.length ? (
            <ul className="rows">
              {transfers.map(t => (
                <li key={`${t.from}-${t.to}`}>
                  <span className="grow">
                    {nameOf(t.from)} {t.from === me?.id ? "pay" : "pays"} {t.to === me?.id ? "you" : nameOf(t.to)}
                    {t.from === me?.id && isDemoUpi(g.members.find((m: any) => m.userId === t.to)?.user.upiId ?? "") && <small className="warn-text">Demo account: don't send real money</small>}
                  </span>
                  <span className={`num${t.from === me?.id ? " neg" : t.to === me?.id ? " pos" : ""}`}>{money(t.amountCents)}</span>
                  {t.from === me?.id && (() => {
                    const receiver = g.members.find((m: any) => m.userId === t.to)?.user;
                    return (
                      <span className="row-actions">
                        {receiver?.upiId
                          ? <UpiPay receiver={{ name: receiver.name, upiId: receiver.upiId }} amountCents={t.amountCents} groupName={g.name} onPaid={() => setPaying(t)} />
                          : <span className="ask-upi">Ask {receiver?.name ?? "them"} to add a UPI ID</span>}
                        <button className="btn sm" onClick={() => setPaying(t)}>Mark as paid</button>
                      </span>
                    );
                  })()}
                </li>
              ))}
            </ul>
          ) : <Empty text="Everyone is settled up." />}
        </div>
      </section>

      {pending.length > 0 && (
        <section className="section">
          <div className="section-head"><h2>Awaiting confirmation</h2><small>Balances update once the receiver confirms</small></div>
          <div className="panel">
            <ul className="rows">
              {pending.map(p => {
                const toMe = p.receiverId === me?.id, fromMe = p.payerId === me?.id;
                return (
                  <li key={p.id}>
                    <span className="grow">
                      <b>{(p.payerId === me?.id ? "You" : p.payer.name)} paid {toMe ? "you" : (p.receiverId === me?.id ? "You" : p.receiver.name)}</b>
                      <small>{methodText(p)} · {shortDate(p.createdAt)}</small>
                    </span>
                    <span className="num">{money(p.amountCents)}</span>
                    {toMe && <span className="row-actions">
                      <button className="btn sm" disabled={!!busy} onClick={() => act(p.id, `/settlements/${p.id}/reject`, `Rejected ${money(p.amountCents)} from ${p.payer.name}`)}>Reject</button>
                      <button className="btn sm primary" disabled={!!busy} onClick={() => act(p.id, `/settlements/${p.id}/confirm`, `Confirmed ${money(p.amountCents)} from ${p.payer.name}`)}>Confirm</button>
                    </span>}
                    {fromMe && <span className="row-actions"><button className="btn sm" disabled={!!busy} onClick={() => act(p.id, `/settlements/${p.id}`, "Payment cancelled", "DELETE")}>Cancel</button></span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head"><h2>Balances</h2></div>
        <div className="panel">
          <table className="table">
            <thead><tr><th>Member</th><th className="hide-sm">Role</th><th className="right">Balance</th>{g.ownerId === me?.id && <th className="col-menu"><span className="sr-only">Actions</span></th>}</tr></thead>
            <tbody>
              {g.members.map((m: any) => (
                <tr key={m.id}>
                  <td><span className="cell-main">{m.user.name}{m.userId === me?.id ? " (you)" : ""}</span><span className="cell-sub">{m.role === "OWNER" ? "Owner" : "Member"}</span></td>
                  <td className="hide-sm text-2">{m.role === "OWNER" ? "Owner" : "Member"}</td>
                  <td className="num">{s ? <MemberBalance cents={balances[m.userId] ?? 0} /> : <span className="muted">…</span>}</td>
                  {g.ownerId === me?.id && <td className="col-menu">{m.userId !== me?.id && <button className="link small" onClick={() => setManage({ userId: m.userId, name: m.user.name })}>Remove</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Expenses</h2><small>{g._count.expenses} total</small></div>
        <div className="panel">
          {g.expenses.length ? (
            <table className="table">
              <thead><tr><th>Date</th><th>Description</th><th className="hide-sm">Paid by</th><th className="right hide-sm">Amount</th><th className="right">Your share</th><th className="col-menu"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {byMonth<any>(g.expenses).flatMap(([label, rows]) => [<MonthRow key={label} label={label} cols={6} />, ...rows.map((e: any) => {
                  const mine = e.participants.find((p: any) => p.userId === me?.id)?.shareCents;
                  const paidBy = e.payer.id === me?.id ? "You" : e.payer.name;
                  return (
                    <tr key={e.id}>
                      <td className="col-date">{shortDate(e.date)}</td>
                      <td><span className="cell-main">{e.description}</span><span className="cell-sub">{paidBy} paid {money(e.amountCents)}</span></td>
                      <td className="hide-sm text-2">{paidBy}</td>
                      <td className="num hide-sm">{money(e.amountCents)}</td>
                      <td className="num">{mine === undefined ? <span className="muted">Not in split</span> : money(mine)}</td>
                      <td className="col-menu"><ExpenseMenu expense={e} meId={me?.id} ownerId={g.ownerId} onEdit={onEdit} onDeleted={() => { loadGroup(g.expenses.length); loadMoney(); }} /></td>
                    </tr>
                  );
                })])}
              </tbody>
            </table>
          ) : <Empty text="No expenses in this group yet." action={<button className="link" onClick={() => go("add")}>Add the first one</button>} />}
          {g.expenses.length < g._count.expenses && (
            <div className="table-more">
              <span className="muted">Showing {g.expenses.length} of {g._count.expenses}</span>
              <button className="btn sm" onClick={showMore} disabled={more}>{more ? "Loading…" : "Show more"}</button>
            </div>
          )}
        </div>
      </section>

      <RecurringBills groupId={id} meId={me?.id} ownerId={g.ownerId} onChanged={() => { loadGroup(g.expenses.length); loadMoney(); }} />

      <section className="section">
        <div className="section-head"><h2>Payment history</h2></div>
        <div className="panel">
          {!history ? <SkeletonRows rows={2} cols={4} /> : history.length ? (
            <table className="table">
              <thead><tr><th>Date</th><th>Payment</th><th className="hide-sm">Method</th><th className="right">Amount</th><th className="right">Status</th></tr></thead>
              <tbody>
                {history.map(p => (
                  <tr key={p.id}>
                    <td className="col-date">{shortDate(p.createdAt)}</td>
                    <td><span className="cell-main">{(p.payerId === me?.id ? "You" : p.payer.name)} → {p.receiverId === me?.id ? "you" : (p.receiverId === me?.id ? "You" : p.receiver.name)}</span><span className="cell-sub">{methodText(p)}</span></td>
                    <td className="hide-sm text-2">{methodText(p)}</td>
                    <td className="num">{money(p.amountCents)}</td>
                    <td className="right"><span className={`badge ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty text="No payments recorded yet." />}
        </div>
      </section>

      {paying && (
        <PayModal transfer={paying} receiverName={nameOf(paying.to)} groupId={id}
          onClose={() => setPaying(undefined)} onPaid={() => { toast(`Marked as paid. Waiting for ${nameOf(paying.to)} to confirm.`); setPaying(undefined); loadMoney(); }} />
      )}
      {manage === "settings" && <GroupSettings group={g} onClose={() => setManage(undefined)} onChanged={() => loadGroup(g.expenses.length)} onDeleted={() => go("groups")} />}
      {manage && manage !== "settings" && (
        <MemberExit groupId={id} member={manage} self={manage.userId === me?.id} onClose={() => setManage(undefined)}
          onDone={() => { setManage(undefined); if (manage.userId === me?.id) go("groups"); else { loadGroup(g.expenses.length); loadMoney(); } }} />
      )}
    </>
  );
}

/** Balance for a member row: "Gets back" / "Owes" read better than "Owed" from a third-person view. */
function MemberBalance({ cents }: { cents: number }) {
  if (cents > 0) return <span className="num pos">Gets back {money(cents)}</span>;
  if (cents < 0) return <span className="num neg">Owes {money(-cents)}</span>;
  return <span className="muted">Settled</span>;
}

function PayModal({ transfer, receiverName, groupId, onClose, onPaid }: {
  transfer: Transfer; receiverName: string; groupId: string; onClose: () => void; onPaid: () => void;
}) {
  const [amount, setAmount] = useState((transfer.amountCents / 100).toFixed(2));
  const [method, setMethod] = useState<"UPI" | "CASH">("UPI");
  const [reference, setReference] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const valid = Number(amount) > 0;
  const left = transfer.amountCents - Math.round(Number(amount) * 100);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setErr("");
    try {
      await api(`/groups/${groupId}/settlements`, {
        method: "POST",
        body: JSON.stringify({ receiverId: transfer.to, amount, method, reference: method === "UPI" && reference.trim() ? reference.trim() : undefined }),
      });
      onPaid();
    } catch (x: any) { setErr(x.message); setSaving(false); }
  }

  return (
    <Modal open title={`Record a payment to ${receiverName}`} onClose={onClose}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="pay-form" className="btn primary" disabled={!valid || saving}>{saving ? "Saving…" : "Mark as paid"}</button>
      </>}>
      <form id="pay-form" className="modal-form" onSubmit={submit}>
        <label className="field">Amount (₹)
          <input type="number" min="0.01" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} />
          {valid && left > 0 && <span className="hint">Partial payment. {money(left)} will still be owed.</span>}
        </label>
        <div className="field">
          <span>Method</span>
          <div className="segmented" role="radiogroup" aria-label="Payment method" style={{ justifySelf: "start" }}>
            {(["UPI", "CASH"] as const).map(m => (
              <button type="button" key={m} role="radio" aria-checked={method === m} className={method === m ? "on" : ""} onClick={() => setMethod(m)}>
                {m === "UPI" ? "UPI" : "Cash"}
              </button>
            ))}
          </div>
        </div>
        {method === "UPI" && (
          <label className="field">UPI reference (optional)
            <input value={reference} maxLength={64} placeholder="4281 0093 1182" onChange={e => setReference(e.target.value)} />
          </label>
        )}
        <p className="hint">{receiverName} will be asked to confirm. Balances update once they do.</p>
        <ErrorText text={err} />
      </form>
    </Modal>
  );
}
