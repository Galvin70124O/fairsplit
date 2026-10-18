import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, Banknote, Check, Clock, Copy, Plus, Receipt, Smartphone, Users, X } from "lucide-react";
import { api } from "../api";
import ExpenseMenu from "../ExpenseMenu";
import { Avatar, AvatarStack, CatBubble, Empty, ErrorText, Loading, Modal, PageHead, SkeletonRows, User, money, shortDate } from "../ui";
import { useToast } from "../toast";

type Person = { id: string; name: string };
type Payment = {
  id: string; payerId: string; receiverId: string; amountCents: number; status: "PENDING" | "CONFIRMED" | "REJECTED";
  method: "UPI" | "CASH" | null; reference: string | null; createdAt: string; payer: Person; receiver: Person;
};
type Transfer = { from: string; to: string; amountCents: number };

const STATUS: Record<Payment["status"], { label: string; tone: string }> = {
  PENDING: { label: "Pending", tone: "warn" },
  CONFIRMED: { label: "Confirmed", tone: "good" },
  REJECTED: { label: "Rejected", tone: "bad" },
};

export default function GroupDetail({ id, me, go, onEdit }: { id: string; me?: User; go: (p: string) => void; onEdit: (expenseId: string) => void }) {
  const [g, setG] = useState<any>();
  const [s, setS] = useState<{ balances: Record<string, number>; transfers: Transfer[]; pending: Payment[] }>();
  const [history, setHistory] = useState<Payment[]>();
  const toast = useToast();
  const [err, setErr] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState<Transfer>();

  const loadMoney = () => Promise.all([
    api(`/groups/${id}/settlements`).then(setS),
    api(`/groups/${id}/settlements/history`).then(setHistory),
  ]).catch(e => setErr(e.message));

  const loadGroup = () => api(`/groups/${id}`).then(setG).catch(e => setErr(e.message));

  useEffect(() => {
    if (!id) return;
    setG(undefined);
    setErr("");
    loadGroup();
    loadMoney();
  }, [id]);

  if (!id) return <Empty icon={<Users size={20} />} title="No group selected" action={<button className="btn" onClick={() => go("groups")}>Back to groups</button>} />;
  if (err) return <ErrorText text={err} />;
  if (!g) return <Loading text="Loading group…" />;

  const nameOf = (uid: string) => g.members.find((m: any) => m.userId === uid)?.user.name ?? "Someone";
  const balances = s?.balances ?? {};
  const transfers = s?.transfers ?? [];
  const pending = s?.pending ?? [];
  const total = g.expenses.reduce((a: number, e: any) => a + e.amountCents, 0);

  async function act(key: string, path: string, done: string, method = "POST") {
    setBusy(key);
    setActionErr("");
    try { await api(path, { method }); toast(done); await loadMoney(); }
    catch (e: any) { setActionErr(e.message); toast(e.message, "error"); }
    finally { setBusy(""); }
  }

  function copy() {
    navigator.clipboard?.writeText(g.inviteCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  }

  return (
    <>
      <button className="link back" onClick={() => go("groups")}>← All groups</button>
      <PageHead title={g.name}
        sub={<span className="sub-row"><AvatarStack names={g.members.map((m: any) => m.user.name)} /> {g.members.length} members · {money(total)} spent together</span>}>
        <button className="btn primary" onClick={() => go("add")}><Plus size={18} /> Add expense</button>
      </PageHead>

      <div className="grid">
        <section className="card">
          <div className="card-head"><h2>Settle up</h2><small>Fewest payments</small></div>
          {!s ? <SkeletonRows rows={2} /> : transfers.length ? (
            <ul className="transfers">
              {transfers.map(t => {
                const mineOut = t.from === me?.id, mineIn = t.to === me?.id;
                return (
                  <li key={`${t.from}-${t.to}`} className={mineOut ? "you-pay" : mineIn ? "you-get" : ""}>
                    <Avatar name={nameOf(t.from)} />
                    <span className="t-text">
                      <b>{mineOut ? "You" : nameOf(t.from)}</b> <ArrowRight size={14} /> <b>{mineIn ? "you" : nameOf(t.to)}</b>
                    </span>
                    <strong className="num">{money(t.amountCents)}</strong>
                    {mineOut && <button className="btn sm primary" onClick={() => setPaying(t)}>Mark as paid</button>}
                  </li>
                );
              })}
            </ul>
          ) : <Empty icon={<Check size={20} />} title="All settled up" text="Nobody in this group owes anything." />}

          {pending.length > 0 && (
            <div className="pending">
              <h3><Clock size={14} /> Awaiting confirmation</h3>
              <ul className="list">
                {pending.map(p => {
                  const toMe = p.receiverId === me?.id, fromMe = p.payerId === me?.id;
                  return (
                    <li key={p.id} className="item pending-item">
                      <Avatar name={p.payer.name} size={28} />
                      <div className="item-main">
                        <b>{fromMe ? "You" : p.payer.name} paid {toMe ? "you" : p.receiver.name} <span className="num">{money(p.amountCents)}</span></b>
                        <small>{methodText(p)} · {shortDate(p.createdAt)}{fromMe ? ` · waiting for ${p.receiver.name}` : ""}</small>
                      </div>
                      {toMe && (
                        <div className="row-actions">
                          <button className="btn sm" disabled={!!busy} onClick={() => act(p.id + "r", `/settlements/${p.id}/reject`, `Rejected ${money(p.amountCents)} from ${p.payer.name}`)} aria-label="Reject payment">
                            <X size={14} /> Reject
                          </button>
                          <button className="btn sm primary" disabled={!!busy} onClick={() => act(p.id + "c", `/settlements/${p.id}/confirm`, `Confirmed ${money(p.amountCents)} from ${p.payer.name}`)}>
                            <Check size={14} /> {busy === p.id + "c" ? "Confirming…" : "Confirm"}
                          </button>
                        </div>
                      )}
                      {fromMe && (
                        <button className="btn sm" disabled={!!busy} onClick={() => act(p.id + "d", `/settlements/${p.id}`, "Payment cancelled", "DELETE")}>
                          {busy === p.id + "d" ? "Cancelling…" : "Cancel"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <ErrorText text={actionErr} />
        </section>

        <section className="card">
          <div className="card-head"><h2>Members</h2>
            <button className="chip-btn" onClick={copy} title="Copy invite code"><Copy size={14} /> {copied ? "Copied" : g.inviteCode}</button>
          </div>
          <ul className="list">
            {g.members.map((m: any) => {
              const b = balances[m.userId] ?? 0;
              return (
                <li key={m.id} className="item">
                  <Avatar name={m.user.name} />
                  <div className="item-main">
                    <b>{m.user.name}{m.userId === me?.id ? " (you)" : ""}</b>
                    <small>{m.role === "OWNER" ? "Owner" : "Member"}</small>
                  </div>
                  <span className={`pill ${b > 0 ? "good" : b < 0 ? "bad" : ""}`}>
                    {b > 0 ? `gets ${money(b)}` : b < 0 ? `owes ${money(-b)}` : "settled"}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="hint">Share the invite code so friends can join from their own account.</p>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>Expenses</h2><small>{g.expenses.length} total</small></div>
        {g.expenses.length ? (
          <ul className="list">
            {g.expenses.map((e: any) => {
              const myShare = e.participants.find((p: any) => p.userId === me?.id)?.shareCents ?? 0;
              const iPaid = e.payer.id === me?.id;
              const delta = iPaid ? e.amountCents - myShare : -myShare;
              return (
                <li key={e.id} className="item">
                  <CatBubble name={e.category.name} />
                  <div className="item-main">
                    <b>{e.description}</b>
                    <small>{iPaid ? "You" : e.payer.name} paid {money(e.amountCents)} · {shortDate(e.date)}</small>
                  </div>
                  <div className="item-amt">
                    <small>{delta > 0 ? "you lent" : delta < 0 ? "you borrowed" : "not involved"}</small>
                    <b className={`num ${delta > 0 ? "pos" : delta < 0 ? "neg" : ""}`}>{delta ? money(Math.abs(delta)) : "—"}</b>
                  </div>
                  <ExpenseMenu expense={e} meId={me?.id} ownerId={g.ownerId} onEdit={onEdit} onDeleted={() => { loadGroup(); loadMoney(); }} />
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={<Receipt size={20} />} title="No expenses yet" text="Add the first one and FairSplit works out who owes whom."
            action={<button className="btn primary" onClick={() => go("add")}><Plus size={16} /> Add expense</button>} />}
      </section>

      <section className="card">
        <div className="card-head"><h2>Payments</h2>{history && <small>{history.length} recorded</small>}</div>
        {!history ? <SkeletonRows rows={2} /> : history.length ? (
          <ul className="list">
            {history.map(p => (
              <li key={p.id} className="item">
                <span className="cat-bubble">{p.method === "CASH" ? <Banknote size={18} /> : <Smartphone size={18} />}</span>
                <div className="item-main">
                  <b>{p.payerId === me?.id ? "You" : p.payer.name} → {p.receiverId === me?.id ? "you" : p.receiver.name}</b>
                  <small>{methodText(p)} · {shortDate(p.createdAt)}</small>
                </div>
                <div className="item-amt">
                  <b className="num">{money(p.amountCents)}</b>
                  <span className={`pill ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<Banknote size={20} />} title="No payments yet" text="When someone settles up, it shows here." />}
      </section>

      {paying && (
        <PayModal transfer={paying} receiverName={nameOf(paying.to)} groupId={id}
          onClose={() => setPaying(undefined)} onPaid={() => { toast(`Marked ${nameOf(paying.to)} as paid. Waiting for them to confirm.`); setPaying(undefined); loadMoney(); }} />
      )}
    </>
  );
}

const methodText = (p: Payment) =>
  p.method === "CASH" ? "Cash" : p.reference ? `UPI · ref ${p.reference}` : "UPI";

function PayModal({ transfer, receiverName, groupId, onClose, onPaid }: {
  transfer: Transfer; receiverName: string; groupId: string; onClose: () => void; onPaid: () => void;
}) {
  const [amount, setAmount] = useState((transfer.amountCents / 100).toFixed(2));
  const [method, setMethod] = useState<"UPI" | "CASH">("UPI");
  const [reference, setReference] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const valid = Number(amount) > 0;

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
    <Modal open title={`Pay ${receiverName}`} onClose={onClose}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="pay-form" className="btn primary" disabled={!valid || saving}>{saving ? "Saving…" : "Mark as paid"}</button>
      </>}>
      <form id="pay-form" className="modal-form" onSubmit={submit}>
        <label>Amount (₹)
          <input type="number" min="0.01" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} />
        </label>
        {Math.round(Number(amount) * 100) < transfer.amountCents && valid && (
          <small>Partial payment: {money(transfer.amountCents - Math.round(Number(amount) * 100))} will still be owed.</small>
        )}
        <div className="field">
          <span>Method</span>
          <div className="segmented" role="radiogroup" aria-label="Payment method">
            {(["UPI", "CASH"] as const).map(m => (
              <button type="button" key={m} role="radio" aria-checked={method === m} className={method === m ? "on" : ""} onClick={() => setMethod(m)}>
                {m === "UPI" ? <><Smartphone size={14} /> UPI</> : <><Banknote size={14} /> Cash</>}
              </button>
            ))}
          </div>
        </div>
        {method === "UPI" && (
          <label><span>UPI reference <span className="muted">(optional)</span></span>
            <input value={reference} maxLength={64} placeholder="e.g. 4281 0093 1182" onChange={e => setReference(e.target.value)} />
          </label>
        )}
        <p className="hint">{receiverName} will be asked to confirm. Balances update once they do.</p>
        <ErrorText text={err} />
      </form>
    </Modal>
  );
}
