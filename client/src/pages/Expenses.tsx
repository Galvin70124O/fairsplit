import { useEffect, useState } from "react";
import { Plus, Receipt, Search } from "lucide-react";
import { api } from "../api";
import ExpenseMenu from "../ExpenseMenu";
import { CatBubble, Empty, ErrorText, PageHead, SkeletonRows, User, money, shortDate } from "../ui";

export default function Expenses({ me, go, onEdit }: { me?: User; go: (p: string) => void; onEdit: (expenseId: string) => void }) {
  const [x, setX] = useState<any[]>();
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const load = () => api(`/expenses?search=${encodeURIComponent(q)}`).then(setX).catch(e => setErr(e.message));
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <>
      <PageHead title="Expenses" sub="Everything you paid for or shared.">
        <button className="btn primary" onClick={() => go("add")}><Plus size={18} /> Add expense</button>
      </PageHead>
      <label className="search"><Search size={18} /><input placeholder="Search expenses…" value={q} onChange={e => setQ(e.target.value)} /></label>
      <ErrorText text={err} />
      <section className="card">
        {!x ? <SkeletonRows rows={5} /> : x.length ? (
          <ul className="list">
            {x.map(e => {
              // Show the signed-in user's own share, not whoever happens to be listed first.
              const mine = e.participants.find((p: any) => p.userId === me?.id)?.shareCents ?? 0;
              return (
                <li key={e.id} className="item">
                  <CatBubble name={e.category.name} />
                  <div className="item-main">
                    <b>{e.description}</b>
                    <small>{e.category.name} · {shortDate(e.date)} · {e.payer.id === me?.id ? "you paid" : `${e.payer.name} paid`}{e.group ? ` · ${e.group.name}` : ""}</small>
                  </div>
                  <div className="item-amt">
                    <b className="num">{money(e.amountCents)}</b>
                    <small>your share {money(mine)}</small>
                  </div>
                  <ExpenseMenu expense={e} meId={me?.id} onEdit={onEdit} onDeleted={load} />
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={q ? <Search size={20} /> : <Receipt size={20} />} title={q ? "No matches" : "No expenses yet"} text={q ? "Try a different word." : "Add one to start tracking."} />}
      </section>
    </>
  );
}
