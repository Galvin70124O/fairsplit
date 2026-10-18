import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, Plus, Receipt, Users } from "lucide-react";
import { api } from "../api";
import { Avatar, AvatarStack, CatBubble, Empty, ErrorText, Loading, PageHead, User, money, shortDate } from "../ui";

export default function GroupDetail({ id, me, go }: { id: string; me?: User; go: (p: string) => void }) {
  const [g, setG] = useState<any>();
  const [s, setS] = useState<any>();
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!id) return;
    setG(undefined);
    api(`/groups/${id}`).then(setG).catch(e => setErr(e.message));
    api(`/groups/${id}/settlements`).then(setS).catch(e => setErr(e.message));
  }, [id]);

  if (!id) return <Empty icon={<Users size={20} />} title="No group selected" action={<button className="btn" onClick={() => go("groups")}>Back to groups</button>} />;
  if (err) return <ErrorText text={err} />;
  if (!g) return <Loading text="Loading group…" />;

  const nameOf = (uid: string) => g.members.find((m: any) => m.userId === uid)?.user.name ?? "Someone";
  const balances: Record<string, number> = s?.balances ?? {};
  const transfers: any[] = s?.transfers ?? [];
  const total = g.expenses.reduce((a: number, e: any) => a + e.amountCents, 0);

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
          {transfers.length ? (
            <ul className="transfers">
              {transfers.map(t => {
                const mineOut = t.from === me?.id, mineIn = t.to === me?.id;
                return (
                  <li key={`${t.from}-${t.to}`} className={mineOut ? "you-pay" : mineIn ? "you-get" : ""}>
                    <Avatar name={nameOf(t.from)} />
                    <span className="t-text">
                      <b>{mineOut ? "You" : nameOf(t.from)}</b> <ArrowRight size={14} /> <b>{mineIn ? "you" : nameOf(t.to)}</b>
                    </span>
                    <Avatar name={nameOf(t.to)} />
                    <strong className="num">{money(t.amountCents)}</strong>
                  </li>
                );
              })}
            </ul>
          ) : <Empty icon={<Check size={20} />} title="All settled up" text="Nobody in this group owes anything." />}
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
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={<Receipt size={20} />} title="No expenses yet" text="Add the first one and FairSplit works out who owes whom."
            action={<button className="btn primary" onClick={() => go("add")}><Plus size={16} /> Add expense</button>} />}
      </section>
    </>
  );
}
