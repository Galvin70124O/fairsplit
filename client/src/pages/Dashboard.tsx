import { useEffect, useState } from "react";
import { api } from "../api";
import ExpenseMenu from "../ExpenseMenu";
import TrendChart, { Trend } from "../TrendChart";
import { Empty, ErrorText, Loading, Skeleton, SkeletonRows, User, money, shortDate } from "../ui";

type GroupBalance = { id: string; name: string; members: number; balance: number };

export default function Dashboard({ me, go, openGroup, onEdit }: { me?: User; go: (p: string) => void; openGroup: (id: string) => void; onEdit: (expenseId: string) => void }) {
  const [d, setD] = useState<any>();
  const [trend, setTrend] = useState<Trend | null>(); // undefined = loading, null = unavailable
  const [groups, setGroups] = useState<GroupBalance[]>();
  const [budgets, setBudgets] = useState<{ limitCents: number; spentCents: number }[]>();
  const [err, setErr] = useState("");

  // Per-group balances (all expenses + confirmed payments) drive both the summary and "Balances by group".
  const loadBalances = () => api("/groups").then((gs: any[]) => Promise.all(gs.map(async g => {
    const s = await api(`/groups/${g.id}/settlements`);
    return { id: g.id, name: g.name, members: g.members.length, balance: me ? s.balances[me.id] ?? 0 : 0 };
  }))).then(setGroups).catch(() => setGroups([]));
  const load = () => {
    api("/dashboard/trend").then(setTrend).catch(() => setTrend(null));
    loadBalances();
    // Same data as the Budgets page, so the Overview figure always matches it.
    api(`/budgets?month=${new Date().toISOString().slice(0, 7)}-01`).then(setBudgets).catch(() => setBudgets([]));
    return api("/dashboard").then(setD).catch(e => setErr(e.message));
  };
  useEffect(() => { if (me) load(); }, [me?.id]);

  if (err) return <ErrorText text={err} />;
  if (!d) return <Loading text="Loading overview" />;

  const owed = (groups ?? []).reduce((a, g) => a + Math.max(0, g.balance), 0);
  const owe = (groups ?? []).reduce((a, g) => a + Math.max(0, -g.balance), 0);
  const budgeted = (budgets ?? []).reduce((a, b) => ({ limit: a.limit + b.limitCents, spent: a.spent + b.spentCents }), { limit: 0, spent: 0 });
  const cats = Object.entries(d.categoryBreakdown as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map(([, v]) => v));
  const groupName = (id?: string) => groups?.find(g => g.id === id)?.name;
  const month = new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <>
      <div className="page-head"><div><h1>Overview</h1><p>{month}</p></div></div>

      <section className="summary" aria-label="Summary">
        <div>
          <span>You are owed</span>
          {groups ? <strong className={`num${owed ? " pos" : ""}`}>{money(owed)}</strong> : <Skeleton w={96} h={28} />}
          <small>Across {groups?.length ?? 0} group{groups?.length === 1 ? "" : "s"}</small>
        </div>
        <div>
          <span>You owe</span>
          {groups ? <strong className={`num${owe ? " neg" : ""}`}>{money(owe)}</strong> : <Skeleton w={96} h={28} />}
          <small>{owe ? "Settle from the group page" : "Nothing to pay"}</small>
        </div>
        <div>
          <span>Budget this month</span>
          {!budgets ? <Skeleton w={96} h={28} /> : budgets.length ? (
            <>
              <strong className={`num${budgeted.spent > budgeted.limit ? " neg" : ""}`}>{money(budgeted.spent)}</strong>
              <small>of <span className="num">{money(budgeted.limit)}</span> budgeted · <button className="link small" onClick={() => go("budgets")}>Budgets</button></small>
            </>
          ) : (
            <>
              <strong className="muted">No budget set</strong>
              <small><button className="link small" onClick={() => go("budgets")}>Set a budget</button></small>
            </>
          )}
        </div>
      </section>

      <div className="layout-main">
        <div>
          <section className="section">
            <div className="section-head"><h2>Spending trend</h2><small>Your share, last 6 months</small></div>
            <div className="panel">
              {trend ? <TrendChart trend={trend} /> : trend === null ? <Empty text="The trend isn't available right now." /> : <div className="panel-pad"><Skeleton h={200} /></div>}
            </div>
          </section>

          <section className="section">
            <div className="section-head"><h2>Recent expenses</h2><button className="link" onClick={() => go("expenses")}>View all</button></div>
            <div className="panel">
              {d.recent.length ? (
                <table className="table">
                  <thead><tr><th>Date</th><th>Description</th><th className="hide-sm">Group</th><th className="hide-sm">Paid by</th><th className="right">Your share</th><th className="col-menu"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {d.recent.map((e: any) => {
                      const paidBy = e.payer.id === me?.id ? "You" : e.payer.name;
                      const group = e.group ? groupName(e.group.id) ?? "Group" : "Personal";
                      return (
                        <tr key={e.id}>
                          <td className="col-date">{shortDate(e.date)}</td>
                          <td><span className="cell-main">{e.description}</span><span className="cell-sub">{paidBy} paid · {group}</span></td>
                          <td className="hide-sm text-2">{group}</td>
                          <td className="hide-sm text-2">{paidBy}</td>
                          <td className="num">{money(e.participants?.[0]?.shareCents ?? 0)}</td>
                          <td className="col-menu"><ExpenseMenu expense={e} meId={me?.id} onEdit={onEdit} onDeleted={load} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : <Empty text="No expenses yet." action={<button className="link" onClick={() => go("add")}>Add an expense</button>} />}
            </div>
          </section>
        </div>

        <aside>
          <section className="section">
            <div className="section-head"><h2>Balances by group</h2></div>
            <div className="panel">
              {!groups ? <SkeletonRows rows={2} cols={2} /> : groups.length ? (
                <ul className="rows">
                  {groups.map(g => (
                    <li key={g.id}>
                      <button className="row-btn" onClick={() => openGroup(g.id)}>
                        <span className="grow"><b>{g.name}</b><small>{g.members} members</small></span>
                        <Balance cents={g.balance} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <Empty text="You're not in any groups." action={<button className="link" onClick={() => go("groups")}>Create a group</button>} />}
            </div>
          </section>

          <section className="section">
            <div className="section-head"><h2>Spending by category</h2><small>This month</small></div>
            <div className="panel">
              {cats.length ? (
                <ul className="rows cat-list">
                  {cats.map(([name, v]) => (
                    <li key={name}>
                      <span>{name}</span>
                      <span className="num">{money(v)}</span>
                      <div className="bar" aria-hidden="true"><i style={{ width: `${(v / maxCat) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <Empty text="Nothing spent this month." />}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

/** "Owed ₹x" in green, "You owe ₹x" in red, or "Settled". Text colour only, no tinted background. */
export function Balance({ cents }: { cents: number }) {
  if (cents > 0) return <span className="num pos">Owed {money(cents)}</span>;
  if (cents < 0) return <span className="num neg">You owe {money(-cents)}</span>;
  return <span className="muted">Settled</span>;
}
