import { useEffect, useState } from "react";
import { api } from "../api";
import { SearchX } from "lucide-react";
import ReceiptCard from "../Receipt";
import { Empty, ErrorText, MonthLabel, PageHead, SkeletonCards, User, byMonth, money, Spinner, memberColors, useOnExpenseSaved } from "../ui";

const PAGE = 15;

/** Last day of a "YYYY-MM" month, as YYYY-MM-DD (expense dates are stored at UTC midnight). */
const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

export default function Expenses({ me, go, onEdit }: { me?: User; go: (p: string) => void; onEdit: (expenseId: string) => void }) {
  const [x, setX] = useState<any[]>();
  const [page, setPage] = useState({ total: 0, myShareCents: 0 });
  const [more, setMore] = useState(false);
  const [groups, setGroups] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [q, setQ] = useState({ search: "", groupId: "", categoryId: "", month: "" });
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/groups").then(setGroups).catch(() => {});
    api("/categories").then(setCats).catch(() => {});
  }, []);

  const query = (take: number, skip = 0) => {
    const params = new URLSearchParams({ take: String(take), skip: String(skip) });
    if (q.search) params.set("search", q.search);
    if (q.groupId) params.set("groupId", q.groupId);
    if (q.categoryId) params.set("categoryId", q.categoryId);
    if (q.month) { params.set("from", `${q.month}-01`); params.set("to", monthEnd(q.month)); }
    return api(`/expenses?${params}`);
  };
  // Pages of 15, newest first; total and "your share" in the footer cover every matching expense.
  const load = (count = PAGE) => query(Math.max(PAGE, count)).then(r => { setX(r.items); setPage({ total: r.total, myShareCents: r.myShareCents }); }).catch(e => setErr(e.message));
  async function showMore() {
    setMore(true);
    try { const r = await query(PAGE, x?.length ?? 0); setX(cur => [...(cur ?? []), ...r.items]); setPage({ total: r.total, myShareCents: r.myShareCents }); }
    catch (e: any) { setErr(e.message); }
    finally { setMore(false); }
  }
  useOnExpenseSaved(() => load(x?.length));
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [q]);

  // Member colours per group, from the /groups data this page already loads for the filter.
  const colors = Object.fromEntries(groups.map(g => [g.id, memberColors(g.members)]));
  const filtered = !!(q.search || q.groupId || q.categoryId || q.month);

  return (
    <>
      <PageHead title="Expenses" sub="Every bill you paid for or were part of." />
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
      {!x ? <SkeletonCards count={5} /> : x.length ? (
        <>
          <div className="receipts">
            {byMonth<any>(x).map(([label, rows]) => (
              <div key={label} className="receipts">
                <MonthLabel label={label} />
                {rows.map(e => <ReceiptCard key={e.id} expense={e} meId={me?.id} showGroup onEdit={onEdit} onDeleted={() => load(x.length)}
                  colorOf={uid => (e.group ? colors[e.group.id]?.(uid) : "var(--brand)")} />)}
              </div>
            ))}
          </div>
          <div className="panel list-foot">
            <span className="text-2">{x.length < page.total ? `Showing ${x.length} of ${page.total} expenses` : `${page.total} expense${page.total === 1 ? "" : "s"}`} · your share <b className="num">{money(page.myShareCents)}</b></span>
            {x.length < page.total && <button data-sound="click" className="btn sm" onClick={showMore} disabled={more} aria-busy={more}>{more && <Spinner />}{more ? "Loading…" : `Show older (${page.total - x.length})`}</button>}
          </div>
        </>
      ) : (
        <div className="panel">
          {filtered
            ? <Empty icon={SearchX} title="Nothing matches" text="No expenses match these filters." action={<button className="link" onClick={() => setQ({ search: "", groupId: "", categoryId: "", month: "" })}>Clear filters</button>} />
            : <Empty art="chai" title="No expenses yet" text="Chai's on you? Add the first one and FairSplit splits it to the paisa." action={<button data-sound="click" className="btn primary sm" onClick={() => go("add")}>Add an expense</button>} />}
        </div>
      )}
    </>
  );
}
