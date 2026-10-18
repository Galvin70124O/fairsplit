import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Plus, Receipt, Target, Users } from "lucide-react";
import { api } from "../api";
import ExpenseMenu from "../ExpenseMenu";
import TrendChart, { Trend } from "../TrendChart";
import { AvatarStack, CatBubble, CatIcon, Empty, ErrorText, Loading, Skeleton, User, catColor, firstName, money, shortDate } from "../ui";

export default function Dashboard({ me, go, openGroup, onEdit }: { me?: User; go: (p: string) => void; openGroup: (id: string) => void; onEdit: (expenseId: string) => void }) {
  const [d, setD] = useState<any>();
  const [groups, setGroups] = useState<any[]>([]);
  const [trend, setTrend] = useState<Trend | null>(); // undefined = loading, null = unavailable
  const [err, setErr] = useState("");

  const load = () => {
    api("/dashboard/trend").then(setTrend).catch(() => setTrend(null));
    return api("/dashboard").then(setD).catch(e => setErr(e.message));
  };
  useEffect(() => {
    load();
    api("/groups").then(setGroups).catch(() => setGroups([]));
  }, []);

  if (err) return <ErrorText text={err} />;
  if (!d) return <Loading text="Loading your overview…" variant="dashboard" />;

  const net = d.owedCents - d.oweCents;
  const cats = Object.entries(d.categoryBreakdown as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map(([, v]) => v));
  const month = new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{month}</p>
          <h1>Good to see you, {firstName(me?.name)}</h1>
        </div>
      </div>

      <section className="balance-card">
        <div className="balance-main">
          <small>NET BALANCE</small>
          <strong className={`num big ${net > 0 ? "pos" : net < 0 ? "neg" : ""}`}>{net > 0 ? "+" : net < 0 ? "−" : ""}{money(Math.abs(net))}</strong>
          <p>{net > 0 ? "Overall, your groups owe you." : net < 0 ? "Overall, you owe your groups." : "You're fully settled up."}</p>
          <div className="balance-actions">
            <button className="btn primary" onClick={() => go("add")}><Plus size={16} /> Add expense</button>
            <button className="btn outline" onClick={() => go("groups")}>Settle up</button>
          </div>
        </div>
        <div className="balance-split">
          <div><span className="chip pos"><ArrowDownLeft size={14} /></span><small>Owed to you</small><b className="num">{money(d.owedCents)}</b></div>
          <div><span className="chip neg"><ArrowUpRight size={14} /></span><small>You owe</small><b className="num">{money(d.oweCents)}</b></div>
        </div>
      </section>

      <div className="stats">
        <Stat icon={<Receipt size={16} />} label="Your spending this month" value={money(d.totalSpendingCents)} />
        <Stat icon={<Target size={16} />} label="Budget remaining" value={money(d.remainingBudgetCents)}
          tone={d.remainingBudgetCents < 0 ? "neg" : undefined} sub={d.remainingBudgetCents < 0 ? "Over budget" : undefined} />
        <Stat icon={<Users size={16} />} label="Active groups" value={String(groups.length)} />
      </div>

      {trend !== null && (
        <section className="card">
          <div className="card-head"><h2>Spending trend</h2><small>Your share, last 6 months</small></div>
          {trend ? <TrendChart trend={trend} /> : <div aria-hidden="true"><Skeleton h={200} r={10} /></div>}
        </section>
      )}

      <div className="grid">
        <section className="card">
          <div className="card-head"><h2>Spending by category</h2><small>Your share</small></div>
          {cats.length ? (
            <ul className="cat-bars" aria-label="Spending by category">
              {cats.map(([name, v]) => (
                <li key={name} title={`${name}: ${money(v)}`}>
                  <span className="cat-name"><span className="dot" style={{ background: catColor(name) }} />{name}</span>
                  <b className="num">{money(v)}</b>
                  <i style={{ width: `${(v / maxCat) * 100}%`, background: catColor(name) }} />
                </li>
              ))}
            </ul>
          ) : <Empty icon={<CatIcon size={20} />} title="No spending yet" text="Your categories appear here once you add expenses." />}
        </section>

        <section className="card">
          <div className="card-head"><h2>Recent activity</h2><button className="link" onClick={() => go("expenses")}>View all</button></div>
          {d.recent.length ? (
            <ul className="list">
              {d.recent.map((e: any) => (
                <li key={e.id} className="item">
                  <CatBubble name={e.category.name} />
                  <div className="item-main">
                    <b>{e.description}</b>
                    <small>{e.payer.id === me?.id ? "You paid" : `${e.payer.name} paid`} · {shortDate(e.date)}</small>
                  </div>
                  <div className="item-amt">
                    <b className="num">{money(e.amountCents)}</b>
                    <small>Your share {money(e.participants?.[0]?.shareCents ?? 0)}</small>
                  </div>
                  <ExpenseMenu expense={e} meId={me?.id} onEdit={onEdit} onDeleted={load} />
                </li>
              ))}
            </ul>
          ) : <Empty icon={<Receipt size={20} />} title="No expenses yet" text="Add your first expense to get started."
              action={<button className="btn primary" onClick={() => go("add")}><Plus size={16} /> Add expense</button>} />}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>Groups</h2><button className="link" onClick={() => go("groups")}>Manage</button></div>
        {groups.length ? (
          <ul className="list">
            {groups.map(g => (
              <li key={g.id}>
                <button className="item item-btn" onClick={() => openGroup(g.id)}>
                  <span className="cat-bubble"><Users size={18} /></span>
                  <div className="item-main"><b>{g.name}</b><small>{g.members.length} members · {g._count.expenses} expenses</small></div>
                  <AvatarStack names={g.members.map((m: any) => m.user.name)} />
                </button>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<Users size={20} />} title="No groups yet" text="Create a group for your room, trip or project team."
            action={<button className="btn primary" onClick={() => go("groups")}>Create a group</button>} />}
      </section>
    </>
  );
}

function Stat({ icon, label, value, tone, sub }: { icon: React.ReactNode; label: string; value: string; tone?: string; sub?: string }) {
  return (
    <article className="stat">
      <span className="stat-icon">{icon}</span>
      <small>{label}</small>
      <strong className={`num ${tone ?? ""}`}>{value}</strong>
      {sub && <em>{sub}</em>}
    </article>
  );
}
