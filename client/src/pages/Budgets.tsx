import { FormEvent, useEffect, useState } from "react";
import { Target } from "lucide-react";
import { api } from "../api";
import { CatBubble, Empty, ErrorText, PageHead, SkeletonRows, money } from "../ui";
import { useToast } from "../toast";

export default function Budgets() {
  const [b, setB] = useState<any[]>();
  const toast = useToast();
  const [cats, setCats] = useState<any[]>([]);
  const [f, setF] = useState({ categoryId: "", limit: "", month: new Date().toISOString().slice(0, 10) });
  const [err, setErr] = useState("");
  const load = () => api("/budgets").then(setB).catch(e => setErr(e.message));
  useEffect(() => {
    load();
    api("/categories").then(c => { setCats(c); setF(v => ({ ...v, categoryId: c[0]?.id || "" })); }).catch(e => setErr(e.message));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    try { await api("/budgets", { method: "POST", body: JSON.stringify(f) }); toast("Budget saved"); setF({ ...f, limit: "" }); load(); }
    catch (x: any) { setErr(x.message); }
  }

  return (
    <>
      <PageHead title="Budgets" sub="Monthly limits per category. You'll get a warning at 80%." />
      <section className="card">
        <form className="budget-form" onSubmit={save}>
          <select value={f.categoryId} onChange={e => setF({ ...f, categoryId: e.target.value })}>
            {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input required type="number" min="0.01" step="0.01" placeholder="Monthly limit ₹" value={f.limit} onChange={e => setF({ ...f, limit: e.target.value })} />
          <input required type="month" value={f.month.slice(0, 7)} onChange={e => setF({ ...f, month: `${e.target.value}-01` })} />
          <button className="btn primary">Save budget</button>
        </form>
        <ErrorText text={err} />
        {!b ? <SkeletonRows rows={2} /> : b.length ? (
          <ul className="budgets">
            {b.map(x => {
              const pct = Math.min(100, (x.spentCents / x.limitCents) * 100);
              const label = x.status === "NORMAL" ? "On track" : x.status === "WARNING" ? "Approaching limit" : "Over budget";
              return (
                <li key={x.id}>
                  <CatBubble name={x.category.name} />
                  <div className="budget-main">
                    <div className="budget-top"><b>{x.category.name}</b><span>{money(x.spentCents)} / {money(x.limitCents)}</span></div>
                    <div className="track"><i className={x.status.toLowerCase()} style={{ width: `${pct}%` }} /></div>
                    <small className={`status ${x.status.toLowerCase()}`}>{label}</small>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={<Target size={20} />} title="No budgets yet" text="Add one above to keep spending in check." />}
      </section>
    </>
  );
}
