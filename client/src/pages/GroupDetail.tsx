import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Copy, Link2, MessageCircle, Plus, ReceiptText, Settings, Share2 } from "lucide-react";
import { api } from "../api";
import ReceiptCard from "../Receipt";
import HandoffCard from "../Handoff";
import UpiPay, { isDemoUpi } from "../UpiPay";
import { GroupSettings, MemberExit } from "../GroupManage";
import RecurringBills from "../RecurringBills";
import { FairnessMeter, Shares, shareSlices } from "../Fairness";
import {
  Avatar, AvatarRow, BalancePill, Skeleton, Empty, ErrorText, Loading, MonthLabel, Modal, RingWithLegend, Segmented, SkeletonCards, Stamp, TabPanel, Tabs, User,
  byMonth, firstName, memberColors, money, orderMembers, shortDate, Spinner, useDismiss, useOnExpenseSaved, usePhone,
} from "../ui";
import { appUrl, inviteMessage, reminderMessage, whatsappUrl } from "../links";
import { useToast } from "../toast";
import { play } from "../feedback";

const PAGE = 15;

type Person = { id: string; name: string };
type Payment = {
  id: string; payerId: string; receiverId: string; amountCents: number; status: "PENDING" | "CONFIRMED" | "REJECTED";
  method: "UPI" | "CASH" | null; reference: string | null; createdAt: string; payer: Person; receiver: Person;
};
type Transfer = { from: string; to: string; amountCents: number };
type Tab = "expenses" | "balances" | "settle" | "recurring";
type SettleUp = { balances: Record<string, number>; transfers: Transfer[]; exact: boolean; pending: Payment[]; reminders: Record<string, string> };

const methodText = (p: Payment) => (p.method === "CASH" ? "Cash" : p.reference ? `UPI · ${p.reference}` : "UPI");

export default function GroupDetail({ id, me, go, onEdit }: { id: string; me?: User; go: (p: string) => void; onEdit: (expenseId: string) => void }) {
  const [g, setG] = useState<any>();
  const [s, setS] = useState<SettleUp>();
  const [history, setHistory] = useState<Payment[]>();
  const [shares, setShares] = useState<Shares>();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState<Transfer>();
  const [tab, setTab] = useState<Tab>("expenses");
  const tabsRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  // Resolves with the fresh settlements so callers can react to the group becoming settled.
  const loadMoney = () => Promise.all([
    api(`/groups/${id}/settlements`).then(x => { setS(x); return x; }),
    api(`/groups/${id}/settlements/history`).then(setHistory),
    // Split ring + fairness: every expense in the last 3 UTC months, not just the loaded page.
    api(`/groups/${id}/shares?months=3`).then(setShares),
  ]).then(([x]) => x as { transfers: Transfer[]; pending: Payment[] }).catch(e => { setErr(e.message); return undefined; });
  const [more, setMore] = useState(false);
  // "transfer" opens Group settings at Transfer ownership (from the owner's "Leave group").
  const [manage, setManage] = useState<"settings" | "transfer" | { userId: string; name: string }>();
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
  useOnExpenseSaved(() => { if (id) { loadGroup(g?.expenses.length); loadMoney(); } });

  if (!id) return <Empty icon={ReceiptText} text="No group selected." action={<button className="link" onClick={() => go("groups")}>Back to groups</button>} />;
  if (err) return <ErrorText text={err} />;
  if (!g) return <Loading text="Loading group" />;

  const members = orderMembers(g.members as any[]);
  const colorOf = memberColors(members);
  const nameOf = (uid: string) => (uid === me?.id ? "You" : g.members.find((m: any) => m.userId === uid)?.user.name ?? "Someone");
  const userOf = (uid: string) => g.members.find((m: any) => m.userId === uid)?.user;
  const balances = s?.balances ?? {};
  const transfers = s?.transfers ?? [];
  const pending = s?.pending ?? [];
  const myBalance = me ? balances[me.id] ?? 0 : 0;
  const owner = g.ownerId === me?.id;

  const myActions = transfers.filter(t => t.from === me?.id).length + pending.filter(p => p.receiverId === me?.id).length;

  async function act(key: string, path: string, done: string, method = "POST", confirmed = false) {
    setBusy(key);
    try {
      await api(path, { method });
      toast(done);
      if (confirmed) play("clink");
      const next = await loadMoney();
      // A confirmed payment that squares the whole group gets the settled chime after the clink.
      if (confirmed && next && !next.transfers.length && !next.pending.length) setTimeout(() => play("chime"), 160);
    }
    catch (e: any) { toast(e.message, "error"); }
    finally { setBusy(""); }
  }

  // "Remind": WhatsApp opens from the link itself (no popup blocker); the in-app reminder is at most one per 24 hours.
  async function remind(t: Transfer) {
    const first = firstName(userOf(t.from)?.name ?? "them");
    try {
      const r = await api(`/groups/${id}/reminders`, { method: "POST", body: JSON.stringify({ userId: t.from }) });
      setS(cur => cur && { ...cur, reminders: { ...cur.reminders, [t.from]: r.sentAt } });
      toast(r.sent ? `Reminder sent. ${first} will see it in FairSplit too.` : `Reminder sent. ${first} already has one from you in FairSplit from the last 24 hours.`);
    } catch (e: any) { toast(e.message, "error"); }
  }
  const myUpi = me ? userOf(me.id)?.upiId : undefined;
  const reminderText = (t: Transfer) => reminderMessage({
    name: userOf(t.from)?.name ?? "there", amount: money(t.amountCents), group: g.name, link: appUrl(`/groups/${g.id}`),
    upiId: myUpi && !isDemoUpi(myUpi) ? myUpi : null,
  });

  function copy() {
    navigator.clipboard?.writeText(g.inviteCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  }
  function openSettle() {
    setTab("settle");
    requestAnimationFrame(() => tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  }

  const side = (uid: string) => ({ name: userOf(uid)?.name ?? "Someone", label: nameOf(uid), color: colorOf(uid) });

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb"><button onClick={() => go("groups")}>Groups</button><span aria-hidden="true">/</span><span aria-current="page">{g.name}</span></nav>

      <section className="panel group-hero" aria-label={`${g.name} summary`}>
        <div style={{ minWidth: 0 }}>
          <h1>{g.name}</h1>
          <div className="group-meta">
            <AvatarRow people={members.map((m: any) => ({ name: m.user.name, color: colorOf(m.userId) }))} size={26} />
            <span>{members.length} member{members.length === 1 ? "" : "s"}</span>
            <span>Invite code <code>{g.inviteCode}</code> <button className="link small" onClick={copy} aria-label="Copy invite code"><Copy size={13} style={{ verticalAlign: -2 }} /> {copied ? "Copied" : "Copy"}</button></span>
            {/* Demo groups can't be joined, so their invites aren't shared. */}
            {!me?.isDemo && <ShareInvite name={g.name} code={g.inviteCode} />}
          </div>
          <div className="group-actions">
            {s ? <BalancePill cents={myBalance} lg /> : null}
            <button data-sound="click" className="btn primary sm" onClick={() => go("add")}><Plus size={16} /> Add expense</button>
            <button data-sound="click" className="btn sm" onClick={openSettle}><ArrowLeftRight size={15} /> Settle up</button>
            {owner && <button data-sound="click" className="btn ghost sm" onClick={() => setManage("settings")}><Settings size={15} /> Group settings</button>}
            <button data-sound="click" className="btn ghost sm" onClick={() => me && setManage({ userId: me.id, name: me.name })}>Leave group</button>
          </div>
        </div>
        <div className="hero-side">
          {!shares ? <Skeleton w={124} h={124} r={999} /> : shares.totalCents > 0
            ? <RingWithLegend size={124} label={`Share of spending since ${shortDate(shares.from)}`} slices={shareSlices(shares, colorOf, me?.id)}
                center={<span className="stack-8" style={{ gap: 0 }}><b className="num" style={{ fontFamily: "var(--font-display)", fontSize: 15 }}>{money(shares.totalCents).replace(/\.00$/, "")}</b><small className="muted">{shares.months} months</small></span>} />
            : <p className="muted small" style={{ maxWidth: 200 }}>The split ring fills in once the group logs some spending.</p>}
        </div>
        {shares && <FairnessMeter s={shares} meId={me?.id} />}
      </section>

      <div ref={tabsRef}>
        <Tabs id="group" label="Group sections" value={tab} onChange={setTab} sound tabs={[
          { id: "expenses", label: "Expenses", count: g._count.expenses },
          { id: "balances", label: "Balances" },
          { id: "settle", label: "Settle up", count: myActions, tone: "warn" },
          { id: "recurring", label: "Recurring" },
        ]} />
      </div>

      {tab === "expenses" && (
        <TabPanel id="group" tab="expenses">
          {g.expenses.length ? (
            <div className="receipts">
              {byMonth<any>(g.expenses).map(([label, rows]) => (
                <div key={label} className="receipts">
                  <MonthLabel label={label} />
                  {rows.map((e: any) => (
                    <ReceiptCard key={e.id} expense={e} meId={me?.id} ownerId={g.ownerId} colorOf={colorOf} collapsible onEdit={onEdit}
                      onDeleted={() => { loadGroup(g.expenses.length); loadMoney(); }} />
                  ))}
                </div>
              ))}
            </div>
          ) : <div className="panel"><Empty art="chai" title="No expenses yet" text="Chai's on you? Add the first bill and everyone's share is worked out for you."
            action={<button data-sound="click" className="btn primary sm" onClick={() => go("add")}>Add the first one</button>} /></div>}
          {g.expenses.length < g._count.expenses && (
            <div className="more-row">
              <span className="muted">Showing {g.expenses.length} of {g._count.expenses}</span>
              <button data-sound="click" className="btn sm" onClick={showMore} disabled={more} aria-busy={more}>{more && <Spinner />}{more ? "Loading…" : "Show older"}</button>
            </div>
          )}
        </TabPanel>
      )}

      {tab === "balances" && (
        <TabPanel id="group" tab="balances">
          <div className="section-head"><h2>Where everyone stands</h2><small>Every expense plus confirmed payments</small></div>
          <div className="panel">
            {!s ? <div className="panel-pad"><SkeletonCards count={2} /></div> : (
              <ul className="rows">
                {members.map((m: any) => (
                  <li key={m.id} className="member-row">
                    <Avatar name={m.user.name} size={36} color={colorOf(m.userId)} />
                    <span className="grow"><b>{m.user.name}{m.userId === me?.id ? " (you)" : ""}</b><small>{m.role === "OWNER" ? "Owner" : "Member"}</small></span>
                    <BalancePill cents={balances[m.userId] ?? 0} them={m.userId !== me?.id} />
                    {owner && m.userId !== me?.id && <button className="link small danger-link" onClick={() => setManage({ userId: m.userId, name: m.user.name })}>Remove</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabPanel>
      )}

      {tab === "settle" && (
        <TabPanel id="group" tab="settle">
          <section className="section">
            <div className="section-head"><h2>Suggested payments</h2><small>{s?.exact ? "The fewest payments that square the group" : "Payments that square the group"}</small></div>
            {!s ? <SkeletonCards count={2} /> : transfers.length ? (
              <div className="handoffs">
                {transfers.map(t => {
                  const receiver = userOf(t.to);
                  const fromMe = t.from === me?.id, toMe = t.to === me?.id;
                  return (
                    <HandoffCard key={`${t.from}-${t.to}`} from={side(t.from)} to={side(t.to)} amountCents={t.amountCents} mine={fromMe}
                      tone={fromMe ? "neg" : toMe ? "pos" : undefined}
                      meta={fromMe
                        ? (receiver?.upiId ? (isDemoUpi(receiver.upiId) ? <span className="warn-text">Demo account: don't send real money.</span> : <>To {receiver.upiId}</>) : <span className="ask-upi">Ask {receiver?.name ?? "them"} to add a UPI ID, or pay in cash.</span>)
                        : toMe ? `${s.reminders?.[t.from] ? `Reminder sent ${sentWhen(s.reminders[t.from])}. ` : ""}${nameOf(t.from)} will mark it paid, then you confirm.` : "Between the two of them."}>
                      {toMe && (
                        <a data-sound="click" className="btn sm" href={whatsappUrl(reminderText(t))} target="_blank" rel="noopener noreferrer" onClick={() => remind(t)}>
                          <MessageCircle size={15} /> {s.reminders?.[t.from] ? "Remind again" : "Remind"}
                        </a>
                      )}
                      {fromMe && <>
                        {receiver?.upiId && <UpiPay receiver={{ name: receiver.name, upiId: receiver.upiId }} amountCents={t.amountCents} groupName={g.name} onPaid={() => setPaying(t)} />}
                        <button data-sound="click" className="btn sm" onClick={() => setPaying(t)}>Mark as paid</button>
                      </>}
                    </HandoffCard>
                  );
                })}
              </div>
            ) : <div className="panel"><Empty art="chai" title="All square" text={`Nobody owes anybody in ${g.name}. Chai to celebrate?`} /></div>}
          </section>

          {pending.length > 0 && (
            <section className="section">
              <div className="section-head"><h2>Waiting for a thumbs-up</h2><small>Balances change once the receiver confirms</small></div>
              <div className="handoffs">
                {pending.map(p => {
                  const toMe = p.receiverId === me?.id, fromMe = p.payerId === me?.id;
                  return (
                    <HandoffCard key={p.id} from={side(p.payerId)} to={side(p.receiverId)} amountCents={p.amountCents} status="PENDING"
                      meta={`${methodText(p)} · ${shortDate(p.createdAt)}`}>
                      {toMe && <>
                        <button data-sound="click" className="btn sm primary" disabled={!!busy} onClick={() => act(p.id, `/settlements/${p.id}/confirm`, `Confirmed ${money(p.amountCents)} from ${p.payer.name}`, "POST", true)}>Confirm</button>
                        <button data-sound="click" className="btn sm" disabled={!!busy} onClick={() => act(p.id, `/settlements/${p.id}/reject`, `Rejected ${money(p.amountCents)} from ${p.payer.name}`)}>Reject</button>
                      </>}
                      {fromMe && <button data-sound="click" className="btn sm" disabled={!!busy} onClick={() => act(p.id, `/settlements/${p.id}`, "Payment cancelled", "DELETE")}>Cancel payment</button>}
                    </HandoffCard>
                  );
                })}
              </div>
            </section>
          )}

          <section className="section">
            <div className="section-head"><h2>Payment history</h2></div>
            <div className="panel">
              {!history ? <div className="panel-pad"><SkeletonCards count={2} /></div> : history.length ? (
                <ul className="rows history-list">
                  {history.map(p => (
                    <li key={p.id}>
                      <AvatarRow people={[side(p.payerId), side(p.receiverId)]} size={28} />
                      <span className="grow"><b>{nameOf(p.payerId)} → {p.receiverId === me?.id ? "you" : nameOf(p.receiverId)}</b><small>{methodText(p)} · {shortDate(p.createdAt)}</small></span>
                      <span className="hist-end"><span className="num">{money(p.amountCents)}</span><Stamp status={p.status} /></span>
                    </li>
                  ))}
                </ul>
              ) : <Empty art="notebook" text="No payments recorded yet. They'll show up here with a stamp." />}
            </div>
          </section>
        </TabPanel>
      )}

      {tab === "recurring" && (
        <TabPanel id="group" tab="recurring">
          <RecurringBills groupId={id} meId={me?.id} ownerId={g.ownerId} onChanged={() => { loadGroup(g.expenses.length); loadMoney(); }} />
        </TabPanel>
      )}

      {paying && (
        <PayModal transfer={paying} receiverName={nameOf(paying.to)} groupId={id}
          onClose={() => setPaying(undefined)} onPaid={() => { toast(`Marked as paid. Waiting for ${nameOf(paying.to)} to confirm.`); setPaying(undefined); loadMoney(); }} />
      )}
      {(manage === "settings" || manage === "transfer") && (
        <GroupSettings group={g} focus={manage === "transfer" ? "transfer" : undefined}
          others={members.filter((m: any) => m.userId !== me?.id).map((m: any) => ({ userId: m.userId, name: m.user.name }))}
          onClose={() => setManage(undefined)} onChanged={() => loadGroup(g.expenses.length)} onDeleted={() => go("groups")}
          onTransferred={to => { setManage(undefined); toast(`${to.name} is now the owner. You're a member, so you can leave once you're settled.`); loadGroup(g.expenses.length); }} />
      )}
      {manage && typeof manage === "object" && (
        <MemberExit groupId={id} member={manage} self={manage.userId === me?.id} onClose={() => setManage(undefined)}
          owner={owner && manage.userId === me?.id ? { alone: members.length === 1, openSettings: f => setManage(f === "transfer" ? "transfer" : "settings") } : undefined}
          onDone={() => { setManage(undefined); if (manage.userId === me?.id) go("groups"); else { loadGroup(g.expenses.length); loadMoney(); } }} />
      )}
    </>
  );
}

const sentWhen = (iso: string) => new Date(iso).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Phones: the native share sheet. Elsewhere (or if it's missing): Share on WhatsApp and Copy link. */
function ShareInvite({ name, code }: { name: string; code: string }) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const link = appUrl(`/join/${code}`);
  const text = inviteMessage(name, link);
  const native = phone && typeof navigator.share === "function";

  async function share() {
    if (!native) { setOpen(!open); return; }
    // Cancelling the sheet rejects with AbortError; anything else falls back to the menu.
    try { await navigator.share({ title: `Join ${name} on FairSplit`, text }); }
    catch (e: any) { if (e?.name !== "AbortError") setOpen(true); }
  }
  function copyLink() {
    navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => { setCopied(false); setOpen(false); }, 1200); });
  }
  return (
    <span className="menu share-invite" ref={ref}>
      <button className="link small" onClick={share} aria-haspopup={native ? undefined : "menu"} aria-expanded={native ? undefined : open}>
        <Share2 size={13} style={{ verticalAlign: -2 }} /> Share invite
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          <a role="menuitem" href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><MessageCircle size={16} /> Share on WhatsApp</a>
          <button role="menuitem" onClick={copyLink}><Link2 size={16} /> {copied ? "Link copied" : "Copy link"}</button>
        </div>
      )}
    </span>
  );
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
        <button type="button" data-sound="click" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="pay-form" data-sound="click" className="btn primary" disabled={!valid || saving} aria-busy={saving}>{saving && <Spinner />}{saving ? "Saving…" : "Mark as paid"}</button>
      </>}>
      <form id="pay-form" className="modal-form" onSubmit={submit}>
        <label className="field">Amount (₹)
          <input type="number" min="0.01" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} />
          {valid && left > 0 && <span className="hint">Partial payment. {money(left)} will still be owed.</span>}
        </label>
        <div className="field">
          <span>Method</span>
          <div><Segmented label="Payment method" value={method} onChange={setMethod} options={[{ value: "UPI", label: "UPI" }, { value: "CASH", label: "Cash" }]} /></div>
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
