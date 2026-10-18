import { useEffect, useState } from "react";
import { Plus, ArrowRight } from "lucide-react";
import { api } from "../api";
import { AvatarStack, CatBubble, Empty, ErrorText, Loading, User, catColor, catEmoji, firstName, money, shortDate } from "../ui";

export default function Dashboard({ me, go, openGroup }: { me?: User; go: (p: string) => void; openGroup: (id: string) => void }) {
  const [d, setD] = useState<any>();
  const [groups, setGroups] = useState<any[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/dashboard").then(setD).catch(e => setErr(e.message));
    api("/groups").then(setGroups).catch(() => setGroups([]));
  }, []);

  if (err) return <ErrorText text={err} />;
  if (!d) return <Loading text="Crunching your numbers…" />;

  const net = d.owedCents - d.oweCents;
  const cats = Object.entries(d.categoryBreakdown as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map(([, v]) => v));
  const month = new Date().toLocaleDateString("en-IN", { month: "long" });

  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">{month} at a glance</p>
          <h1>Hey {firstName(me?.name)} 👋</h1>
          <p className="hero-line">
            {net > 0 ? <>Your friends owe you <b>{money(net)}</b> overall. Nice!</>
              : net < 0 ? <>You owe <b>{money(-net)}</b> overall. Settle up soon 🙏</>
              : <>You're all settled up. Clean slate ✨</>}
          </p>
          <div className="hero-actions">
            <button className="btn light" onClick={() => go("add")}><Plus size={18} /> Add expense</button>
            <button className="btn ghost-light" onClick={() => go("groups")}>Settle up <ArrowRight size={16} /></button>
          </div>
        </div>
        <div className="hero-emoji" aria-hidden="true">💸</div>
      </section>

      <div className="stats">
        <Stat emoji="🧾" label="My spending" value={money(d.totalSpendingCents)} tone="violet" />
        <Stat emoji="🤑" label="I'm owed" value={money(d.owedCents)} tone="mint" />
        <Stat emoji="😬" label="I owe" value={money(d.oweCents)} tone="coral" />
        <Stat emoji="🎯" label="Budget left" value={money(d.remainingBudgetCents)} tone="sun"
          sub={d.remainingBudgetCents < 0 ? "Over budget!" : undefined} />
      </div>

      <div className="grid">
        <section className="card">
          <div className="card-head"><h2>Where it went</h2><small>your share, {month}</small></div>
          {cats.length ? (
            <ul className="cat-bars" aria-label="Spending by category">
              {cats.map(([name, v]) => (
                <li key={name} title={`${name}: ${money(v)}`}>
                  <span className="cat-name">{catEmoji(name)} {name}</span>
                  <b>{money(v)}</b>
                  <i style={{ width: `${(v / maxCat) * 100}%`, background: catColor(name) }} />
                </li>
              ))}
            </ul>
          ) : <Empty emoji="🌱" title="Nothing spent yet" text="Your categories will show up here." />}
        </section>

        <section className="card">
          <div className="card-head"><h2>Recent activity</h2><button className="link" onClick={() => go("expenses")}>See all</button></div>
          {d.recent.length ? (
            <ul className="list">
              {d.recent.map((e: any) => {
                const mine = e.participants?.[0]?.shareCents ?? 0;
                return (
                  <li key={e.id} className="item">
                    <CatBubble name={e.category.name} />
                    <div className="item-main">
                      <b>{e.description}</b>
                      <small>{e.payer.name === me?.name ? "You paid" : `${e.payer.name} paid`} · {shortDate(e.date)}</small>
                    </div>
                    <div className="item-amt">
                      <b>{money(e.amountCents)}</b>
                      <small>your share {money(mine)}</small>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <Empty emoji="🧾" title="No expenses yet" text="Add your first one. It takes 10 seconds."
              action={<button className="btn primary" onClick={() => go("add")}><Plus size={16} /> Add expense</button>} />}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>Your groups</h2><button className="link" onClick={() => go("groups")}>Manage</button></div>
        {groups.length ? (
          <div className="group-tiles">
            {groups.map(g => (
              <button key={g.id} className="group-tile" onClick={() => openGroup(g.id)}>
                <span className="group-emoji">🏠</span>
                <b>{g.name}</b>
                <small>{g.members.length} members · {g._count.expenses} expenses</small>
                <AvatarStack names={g.members.map((m: any) => m.user.name)} />
              </button>
            ))}
          </div>
        ) : <Empty emoji="👯" title="No groups yet" text="Make one for your room, trip or project team."
            action={<button className="btn primary" onClick={() => go("groups")}>Create a group</button>} />}
      </section>
    </>
  );
}

function Stat({ emoji, label, value, tone, sub }: { emoji: string; label: string; value: string; tone: string; sub?: string }) {
  return (
    <article className={`stat ${tone}`}>
      <span className="stat-emoji">{emoji}</span>
      <small>{label}</small>
      <strong>{value}</strong>
      {sub && <em>{sub}</em>}
    </article>
  );
}
