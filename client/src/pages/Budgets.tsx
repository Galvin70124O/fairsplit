import { FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Empty, ErrorText, Modal, PageHead, SkeletonRows, money } from "../ui";
import { useToast } from "../toast";

const thisMonth = () => new Date().toISOString().slice(0, 7);
const STATUS: Record<string, { label: string; tone: string }> = {
  NORMAL: { label: "On track", tone: "" },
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
      <PageHead title="Budgets" sub={`Monthly limits per category for ${label}. You'll get a notification at 80%.`}>
        <input type="month" aria-label="Month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} />
        <button className="btn primary" onClick={() => setEditing({ categoryId: cats[0]?.id ?? "", limit: "" })} disabled={!cats.length}>Set budget</button>
      </PageHead>
      <ErrorText text={err} />
      <div className="panel">
        {!b ? <SkeletonRows rows={3} cols={5} /> : b.length ? (
          <table className="table">
            <thead><tr><th>Category</th><th className="right">Budget</th><th className="right hide-sm">Spent</th><th className="right">Remaining</th><th className="hide-sm" style={{ width: "28%" }}>Progress</th></tr></thead>
            <tbody>
              {b.map(x => {
                const pct = Math.min(100, (x.spentCents / x.limitCents) * 100);
                const left = x.limitCents - x.spentCents;
                const st = STATUS[x.status] ?? STATUS.NORMAL;
                return (
                  <tr key={x.id} className="clickable" onClick={() => setEditing({ categoryId: x.categoryId, limit: (x.limitCents / 100).toFixed(2) })}>
                    <td><span className="cell-main">{x.category.name}</span><span className="cell-sub">{money(x.spentCents)} spent · {st.label}</span></td>
                    <td className="num">{money(x.limitCents)}</td>
                    <td className="num hide-sm">{money(x.spentCents)}</td>
                    <td className={`num${left < 0 ? " neg" : ""}`}>{left < 0 ? `${money(-left)} over` : money(left)}</td>
                    <td className="hide-sm">
                      <div className="progress-cell">
                        <div className="bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${x.category.name} budget used`}>
                          <i className={st.tone} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="num text-2">{Math.round((x.spentCents / x.limitCents) * 100)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {b.length > 1 && (
              <tfoot><tr><td className="text-2">Total</td><td className="num"><b>{money(totals.limit)}</b></td><td className="num hide-sm">{money(totals.spent)}</td><td className="num">{money(totals.limit - totals.spent)}</td><td className="hide-sm" /></tr></tfoot>
            )}
          </table>
        ) : <Empty text={`No budgets for ${label}.`} action={<button className="link" onClick={() => setEditing({ categoryId: cats[0]?.id ?? "", limit: "" })}>Set a budget</button>} />}
      </div>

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
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="budget-form" className="btn primary" disabled={busy || !(Number(f.limit) > 0)}>Save budget</button>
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
