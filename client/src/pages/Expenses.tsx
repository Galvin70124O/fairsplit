import { useEffect, useState } from "react";
import { api } from "../api";
import ExpenseMenu from "../ExpenseMenu";
import { Empty, ErrorText, PageHead, SkeletonRows, User, money, shortDate } from "../ui";

/** Last day of a "YYYY-MM" month, as YYYY-MM-DD (expense dates are stored at UTC midnight). */
const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

export default function Expenses({ me, go, onEdit }: { me?: User; go: (p: string) => void; onEdit: (expenseId: string) => void }) {
  const [x, setX] = useState<any[]>();
  const [groups, setGroups] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [q, setQ] = useState({ search: "", groupId: "", categoryId: "", month: "" });
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/groups").then(setGroups).catch(() => {});
    api("/categories").then(setCats).catch(() => {});
  }, []);

  const load = () => {
    const params = new URLSearchParams();
    if (q.search) params.set("search", q.search);
    if (q.groupId) params.set("groupId", q.groupId);
    if (q.categoryId) params.set("categoryId", q.categoryId);
    if (q.month) { params.set("from", `${q.month}-01`); params.set("to", monthEnd(q.month)); }
    return api(`/expenses?${params}`).then(setX).catch(e => setErr(e.message));
  };
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [q]);

  const filtered = !!(q.search || q.groupId || q.categoryId || q.month);
  const total = (x ?? []).reduce((a, e) => a + (e.participants.find((p: any) => p.userId === me?.id)?.shareCents ?? 0), 0);

  return (
    <>
      <PageHead title="Expenses" sub="Everything you paid for or were included in." />
      <div className="filters" role="search">
        <input type="search" placeholder="Search descriptions" aria-label="Search descriptions" value={q.search} onChange={e => setQ({ ...q, search: e.target.value })} />
        <select aria-label="Group" value={q.groupId} onChange={e => setQ({ ...q, groupId: e.target.value })}>
          <option value="">All groups</option>
          {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select aria-label="Category" value={q.categoryId} onChange={e => setQ({ ...q, categoryId: e.target.value })}>
          <option value="">All categories</option>
          {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input type="month" aria-label="Month" value={q.month} onChange={e => setQ({ ...q, month: e.target.value })} />
      </div>
      <ErrorText text={err} />
      <div className="panel">
        {!x ? <SkeletonRows rows={6} cols={5} /> : x.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>Date</th><th>Description</th><th className="hide-sm">Category</th><th className="hide-sm">Group</th><th className="hide-sm">Paid by</th>
                <th className="right hide-sm">Amount</th><th className="right">Your share</th><th className="col-menu"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {x.map(e => {
                // The signed-in user's own share, not whoever happens to be listed first.
                const mine = e.participants.find((p: any) => p.userId === me?.id)?.shareCents ?? 0;
                const paidBy = e.payer.id === me?.id ? "You" : e.payer.name;
                return (
                  <tr key={e.id}>
                    <td className="col-date">{shortDate(e.date)}</td>
                    <td><span className="cell-main">{e.description}</span><span className="cell-sub">{e.category.name} · {e.group?.name ?? "Personal"} · {paidBy} paid {money(e.amountCents)}</span></td>
                    <td className="hide-sm text-2">{e.category.name}</td>
                    <td className="hide-sm text-2">{e.group?.name ?? "Personal"}</td>
                    <td className="hide-sm text-2">{paidBy}</td>
                    <td className="num hide-sm">{money(e.amountCents)}</td>
                    <td className="num">{money(mine)}</td>
                    <td className="col-menu"><ExpenseMenu expense={e} meId={me?.id} onEdit={onEdit} onDeleted={load} /></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr><td colSpan={2} className="text-2">{x.length} expense{x.length === 1 ? "" : "s"}</td><td className="hide-sm" colSpan={4} /><td className="num"><b>{money(total)}</b></td><td /></tr>
            </tfoot>
          </table>
        ) : filtered
          ? <Empty text="No expenses match these filters." action={<button className="link" onClick={() => setQ({ search: "", groupId: "", categoryId: "", month: "" })}>Clear filters</button>} />
          : <Empty text="No expenses yet." action={<button className="link" onClick={() => go("add")}>Add an expense</button>} />}
      </div>
    </>
  );
}
