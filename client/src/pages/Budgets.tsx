import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { PiggyBank } from "lucide-react";
import { CategoryIcon, Empty, ErrorText, Modal, PageHead, RingWithLegend, SkeletonCards, memberColor, money } from "../ui";
import { useToast } from "../toast";

const thisMonth = () => new Date().toISOString().slice(0, 7);
const STATUS: Record<string, { label: string; tone: string }> = {
  NORMAL: { label: "On track", tone: "" }, // green bar
  WARNING: { label: "Over 80%", tone: "warn" },
  CRITICAL: { label: "Over budget", tone: "neg" },
};

export default function Budgets() {
  const [month, setMonth] = useState(thisMonth);
  const [b, setB] = useState<any[]>();
  const [cats, setCats] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<{ categoryId: string; limit: string }>();
  const toast = useToast();

  const load = () => api(`/budgets?month=${month}-01`).then(setB).catch(e => setErr(e.message));
  useEffect(() => { setB(undefined); load(); }, [month]);
  useEffect(() => { api("/categories").then(setCats).catch(e => setErr(e.message)); }, []);

  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  const totals = (b ?? []).reduce((a, x) => ({ limit: a.limit + x.limitCents, spent: a.spent + x.spentCents }), { limit: 0, spent: 0 });

  return (
    <>
      <PageHead title="Budgets" sub={`Monthly limits for ${label}. We'll nudge you at 80%.`}>
        <input type="month" aria-label="Month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} />
        <button data-sound="click" className="btn primary" onClick={() => setEditing({ categoryId: cats[0]?.id ?? "", limit: "" })} disabled={!cats.length}>Set budget</button>
      </PageHead>
      <ErrorText text={err} />
      {!b ? <SkeletonCards count={3} /> : b.length ? (
        <div className="budget-layout">
          <div className="panel">
            <ul className="rows budget-list">
              {b.map(x => {
                const used = Math.round((x.spentCents / x.limitCents) * 100);
                const left = x.limitCents - x.spentCents;
                const st = STATUS[x.status] ?? STATUS.NORMAL;
                const open = () => setEditing({ categoryId: x.categoryId, limit: (x.limitCents / 100).toFixed(2) });
                return (
                  <li key={x.id} onClick={open}>
                    <CategoryIcon name={x.category.name} />
                    <span className="b-name">
                      <button className="link-reset" onClick={e => { e.stopPropagation(); open(); }} aria-label={`Edit ${x.category.name} budget`}><b>{x.category.name}</b></button>
                      <small className="num">{money(x.spentCents)} of {money(x.limitCents)} · {used}%</small>
                    </span>
                    <span className="b-left">
                      <b className={`num${left < 0 ? " neg" : ""}`}>{left < 0 ? `${money(-left)} over` : `${money(left)} left`}</b>
                      <small className={st.tone === "warn" ? "warn-text" : st.tone === "neg" ? "neg" : "pos"}>{st.label}</small>
                    </span>
                    <div className="bar" role="progressbar" aria-valuenow={Math.min(100, used)} aria-valuemin={0} aria-valuemax={100} aria-label={`${x.category.name} budget used`}>
                      <i className={st.tone} style={{ width: `${Math.min(100, used)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
            {b.length > 1 && (
              <div className="budget-total">
                <span>Total spent <b className="num">{money(totals.spent)}</b> of <b className="num">{money(totals.limit)}</b></span>
                <span className={totals.limit - totals.spent < 0 ? "neg" : ""}><b className="num">{money(Math.abs(totals.limit - totals.spent))}</b> {totals.limit - totals.spent < 0 ? "over" : "left"}</span>
              </div>
            )}
          </div>
          <aside className="panel donut-card">
            <h2>Where it went</h2>
            {totals.spent > 0
              ? <RingWithLegend size={168} label={`Spending by budgeted category, ${label}`}
                  center={<span className="stack-8" style={{ gap: 0 }}><b className="num" style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>{money(totals.spent).replace(/\.00$/, "")}</b><small className="muted">spent</small></span>}
                  slices={[...b].sort((p, q) => q.spentCents - p.spentCents).map(x => ({ key: x.categoryId, name: x.category.name, value: x.spentCents,
                    color: memberColor(Math.max(0, cats.findIndex(c => c.id === x.categoryId))) }))} />
              : <p className="muted">Nothing spent in these categories yet.</p>}
          </aside>
        </div>
      ) : (
        <div className="panel"><Empty icon={PiggyBank} title={`No budgets for ${label}`} text="Set a limit or two so month-end isn't a surprise."
          action={<button data-sound="click" className="btn primary sm" onClick={() => setEditing({ categoryId: cats[0]?.id ?? "", limit: "" })}>Set a budget</button>} /></div>
      )}

      {editing && (
        <BudgetDialog initial={editing} month={month} cats={cats} onClose={() => setEditing(undefined)}
          onSaved={() => { toast("Budget saved"); setEditing(undefined); load(); }} />
      )}
    </>
  );
}

function BudgetDialog({ initial, month, cats, onClose, onSaved }: {
  initial: { categoryId: string; limit: string }; month: string; cats: any[]; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState({ ...initial, month });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try { await api("/budgets", { method: "POST", body: JSON.stringify({ categoryId: f.categoryId, limit: f.limit, month: `${f.month}-01` }) }); onSaved(); }
    catch (x: any) { setErr(x.message); setBusy(false); }
  }

  return (
    <Modal open title="Set a monthly budget" onClose={onClose}
      footer={<>
        <button type="button" data-sound="click" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="budget-form" data-sound="click" className="btn primary" disabled={busy || !(Number(f.limit) > 0)}>Save budget</button>
      </>}>
      <form id="budget-form" className="modal-form" onSubmit={save}>
        <label className="field">Category
          <select value={f.categoryId} onChange={e => setF({ ...f, categoryId: e.target.value })}>
            {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="field">Monthly limit (₹)
          <input type="number" min="0.01" step="0.01" required value={f.limit} onChange={e => setF({ ...f, limit: e.target.value })} />
        </label>
        <label className="field">Month
          <input type="month" required value={f.month} onChange={e => setF({ ...f, month: e.target.value })} />
          <span className="hint">Saving again for the same category and month replaces the limit.</span>
        </label>
        <ErrorText text={err} />
      </form>
    </Modal>
  );
}
