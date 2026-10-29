import { useEffect, useState } from "react";
import { ArrowLeftRight, Plus } from "lucide-react";
import { api } from "../api";
import ReceiptCard from "../Receipt";
import TrendChart, { Trend } from "../TrendChart";
import InsightsCard from "../Insights";
import { BalancePill, Empty, ErrorText, Loading, Skeleton, User, money, useCountUp, useOnExpenseSaved, memberColors } from "../ui";

type GroupBalance = { id: string; name: string; members: number; balance: number; colorOf: (userId: string) => string };

export default function Dashboard({ me, go, openGroup, onEdit }: { me?: User; go: (p: string) => void; openGroup: (id: string) => void; onEdit: (expenseId: string) => void }) {
  const [d, setD] = useState<any>();
  const [trend, setTrend] = useState<Trend | null>(); // undefined = loading, null = unavailable
  const [groups, setGroups] = useState<GroupBalance[]>();
  const [budgets, setBudgets] = useState<{ limitCents: number; spentCents: number }[]>();
  const [err, setErr] = useState("");

  // Per-group balances (all expenses + confirmed payments) drive both the summary and "Balances by group".
  const loadBalances = () => api("/groups").then((gs: any[]) => Promise.all(gs.map(async g => {
    const s = await api(`/groups/${g.id}/settlements`);
    // Member colours come from the same /groups data, so avatars match the group page.
    return { id: g.id, name: g.name, members: g.members.length, balance: me ? s.balances[me.id] ?? 0 : 0, colorOf: memberColors(g.members) };
  }))).then(setGroups).catch(() => setGroups([]));
  const load = () => {
    api("/dashboard/trend").then(setTrend).catch(() => setTrend(null));
    loadBalances();
    // Same data as the Budgets page, so the Overview figure always matches it.
    api(`/budgets?month=${new Date().toISOString().slice(0, 7)}-01`).then(setBudgets).catch(() => setBudgets([]));
    return api("/dashboard").then(setD).catch(e => setErr(e.message));
  };
  useEffect(() => { if (me) load(); }, [me?.id]);
  // Spent this month, balances, budget and the forecast all change with a new or edited expense.
  useOnExpenseSaved(() => { if (me) load(); });

  const owed = (groups ?? []).reduce((a, g) => a + Math.max(0, g.balance), 0);
  const owe = (groups ?? []).reduce((a, g) => a + Math.max(0, -g.balance), 0);
  const net = owed - owe;
  const shownNet = useCountUp(groups ? net : 0);

  if (err) return <ErrorText text={err} />;
  if (!d) return <Loading text="Loading overview" />;

  const budgeted = (budgets ?? []).reduce((a, b) => ({ limit: a.limit + b.limitCents, spent: a.spent + b.spentCents }), { limit: 0, spent: 0 });
  const cats = Object.entries(d.categoryBreakdown as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map(([, v]) => v));
  const groupName = (id?: string) => groups?.find(g => g.id === id)?.name;
  const month = new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const hello = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 17 ? "Good afternoon" : "Good evening";
  // "Settle up" opens the group where you owe the most, else the group that owes you the most.
  const settleTarget = [...(groups ?? [])].filter(g => g.balance !== 0).sort((a, b) => a.balance - b.balance)[0];

  return (
    <>
      <div className="page-head"><div><h1>{hello}{me ? `, ${me.name.split(" ")[0]}` : ""}</h1><p>{month}</p></div></div>

      <section className="panel hero-card" aria-label="Your balance">
        <div>
          <span className="label">{net > 0 ? "Overall, you're owed" : net < 0 ? "Overall, you owe" : "Your net balance"}</span>
          {groups ? (
            <p className={`hero-figure${net > 0 ? " pos" : net < 0 ? " neg" : ""}`}>
              <span aria-hidden="true">{money(Math.abs(shownNet))}</span><span className="sr-only">{money(Math.abs(net))}</span>
            </p>
          ) : <div style={{ margin: "10px 0 16px" }}><Skeleton w={220} h={52} /></div>}
          <div className="hero-split">
            <span>Owed to you <b className={`num${owed ? " pos" : ""}`}>{money(owed)}</b></span>
            <span>You owe <b className={`num${owe ? " neg" : ""}`}>{money(owe)}</b></span>
          </div>
        </div>
        <div className="quick-actions">
          <button data-sound="click" className="btn primary" onClick={() => go("add")}><Plus size={18} /> Add expense</button>
          <button data-sound="click" className="btn" onClick={() => (settleTarget ? openGroup(settleTarget.id) : go("groups"))}><ArrowLeftRight size={16} /> Settle up</button>
        </div>
      </section>

      <div className="stat-row">
        <div className="panel stat">
          <span>Spent this month</span>
          <strong>{money(d.myShareCents)}</strong>
          <small>Your share, all groups</small>
        </div>
        <div className="panel stat">
          <span>Budget this month</span>
          {!budgets ? <Skeleton w={96} h={28} /> : budgets.length ? (
            <>
              <strong className={budgeted.spent > budgeted.limit ? "neg" : ""}>{money(budgeted.spent)}</strong>
              <small>of <span className="num">{money(budgeted.limit)}</span> · <button className="link small" onClick={() => go("budgets")}>Budgets</button></small>
            </>
          ) : (
            <>
              <strong className="muted">Not set</strong>
              <small><button className="link small" onClick={() => go("budgets")}>Set a budget</button></small>
            </>
          )}
        </div>
        <div className="panel stat">
          <span>Groups</span>
          <strong>{groups?.length ?? "…"}</strong>
          <small>{groups?.filter(g => g.balance === 0).length ?? 0} settled</small>
        </div>
      </div>

      <div className="layout-main" style={{ marginTop: 32 }}>
        <div>
          <section className="section">
            <div className="section-head"><h2>Where the month is heading</h2><small>Your share, last 6 months</small></div>
            <div className="panel">
              {trend ? <TrendChart trend={trend} /> : trend === null ? <Empty text="The forecast isn't available right now. Try again in a bit." /> : <div className="panel-pad"><Skeleton h={200} /></div>}
            </div>
          </section>

          <section className="section">
            <div className="section-head"><h2>Recent activity</h2><button className="link" onClick={() => go("expenses")}>See all</button></div>
            {d.recent.length ? (
              <div className="receipts">
                {d.recent.map((e: any) => (
                  <ReceiptCard key={e.id} expense={{ ...e, group: e.group ? { ...e.group, name: groupName(e.group.id) ?? "Group" } : null }}
                    meId={me?.id} showGroup onEdit={onEdit} onDeleted={load}
                    colorOf={uid => (e.group ? groups?.find(g => g.id === e.group.id)?.colorOf(uid) : "var(--brand)")} />
                ))}
              </div>
            ) : <div className="panel"><Empty art="chai" title="No expenses yet" text="Chai's on you? Add the first one and FairSplit will do the maths." action={<button data-sound="click" className="btn primary sm" onClick={() => go("add")}>Add an expense</button>} /></div>}
          </section>
        </div>

        <aside>
          <InsightsCard />
          <section className="section">
            <div className="section-head"><h2>Your groups</h2><button className="link" onClick={() => go("groups")}>All groups</button></div>
            <div className="panel">
              {!groups ? <div className="panel-pad stack-12"><Skeleton h={16} /><Skeleton h={16} w="70%" /></div> : groups.length ? (
                <ul className="rows">
                  {groups.map(g => (
                    <li key={g.id}>
                      <button className="row-btn" onClick={() => openGroup(g.id)}>
                        <span className="grow"><b>{g.name}</b><small>{g.members} members</small></span>
                        <BalancePill cents={g.balance} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <Empty art="notebook" text="No groups yet. Start one for your room, trip or project team." action={<button className="link" onClick={() => go("groups")}>Create a group</button>} />}
            </div>
          </section>

          <section className="section">
            <div className="section-head"><h2>By category</h2><small>This month</small></div>
            <div className="panel">
              {cats.length ? (
                <ul className="rows">
                  {cats.map(([name, v]) => (
                    <li key={name} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "8px 12px" }}>
                      <span>{name}</span>
                      <span className="num">{money(v)}</span>
                      <div className="bar slim" aria-hidden="true" style={{ gridColumn: "1 / -1" }}><i style={{ width: `${(v / maxCat) * 100}%`, background: "var(--chart)" }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <Empty art="piggy" text="Nothing spent this month. Your wallet says thanks." />}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

/** "You get ₹x" in green, "You owe ₹x" in clay, or "Settled". */
export const Balance = ({ cents }: { cents: number }) => <BalancePill cents={cents} />;
