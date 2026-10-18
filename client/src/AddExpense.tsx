import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { ErrorText, Loading, PageHead } from "./ui";
import { useToast } from "./toast";
import { editValues, evenValues, participantValues, previewSplit, SplitMethod, toPaise } from "./split";

type Person = { id: string; name: string; email?: string };
type Props = { go: (page: string) => void; groupId: string; select?: (groupId: string) => void; expenseId?: string };
type Prefill = { groupId: string; payerId: string; included: Record<string, boolean>; values: Record<string, string> };

const money = (p = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(p / 100);

const MODE_HINT: Record<SplitMethod, string> = {
  EQUAL: "Everyone selected pays the same amount.",
  EXACT: "Enter each person's amount in rupees. The amounts must add up to the total.",
  PERCENTAGE: "Enter a percentage for each person. The percentages must add up to 100.",
  SHARES: "Enter a weight for each person, for example 2 for someone who had a double portion.",
};
const MODE_LABEL: Record<SplitMethod, [string, string]> = { EQUAL: ["Equal", "Equal"], EXACT: ["Exact amounts", "Exact"], PERCENTAGE: ["Percentages", "Percent"], SHARES: ["Shares", "Shares"] };

export default function AddExpense({ go, groupId, select, expenseId }: Props) {
  const [cats, setCats] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [me, setMe] = useState<Person>();
  const [members, setMembers] = useState<Person[]>([]);
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [f, setF] = useState({
    description: "",
    amount: "",
    categoryId: "",
    groupId: groupId || "",
    payerId: "",
    date: new Date().toISOString().slice(0, 10),
    splitMethod: "EQUAL" as SplitMethod,
    notes: "",
  });
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [afford, setAfford] = useState<any>();
  // Monthly repeat (new expenses only): null = off, otherwise the day of month (1-28).
  const [repeatDay, setRepeatDay] = useState<number | null>(null);
  // The budget hint only makes sense for people who have set a budget this month.
  const [hasBudget, setHasBudget] = useState(false);
  useEffect(() => { api(`/budgets?month=${new Date().toISOString().slice(0, 7)}-01`).then(b => setHasBudget(b.length > 0)).catch(() => setHasBudget(false)); }, []);
  const [loaded, setLoaded] = useState(!expenseId);
  const toast = useToast();
  // When editing, the saved payer/participants/values are applied once that group's members have loaded.
  const prefill = useRef<Prefill | null>(null);

  // Initial data: categories, my groups, me, and the expense being edited (if any).
  useEffect(() => {
    Promise.all([api("/categories"), api("/groups"), api("/auth/me"), expenseId ? api(`/expenses/${expenseId}`) : null])
      .then(([c, g, u, e]) => {
        setCats(c);
        setGroups(g);
        setMe(u);
        if (!e) return setF(v => ({ ...v, categoryId: c[0]?.id || "", payerId: u.id }));
        const method: SplitMethod = e.splitMethod === "CUSTOM" ? "EXACT" : e.splitMethod;
        const vals = editValues(e.splitMethod, e.participants);
        prefill.current = {
          groupId: e.groupId ?? "",
          payerId: e.payerId,
          included: Object.fromEntries(e.participants.map((p: any) => [p.userId, true])),
          values: Object.fromEntries(e.participants.map((p: any, i: number) => [p.userId, vals[i]])),
        };
        setF({
          description: e.description, amount: (e.amountCents / 100).toFixed(2), categoryId: e.categoryId, groupId: e.groupId ?? "",
          payerId: e.payerId, date: String(e.date).slice(0, 10), splitMethod: method, notes: e.notes ?? "",
        });
        setLoaded(true);
      })
      .catch(e => setErr(e.message));
  }, [expenseId]);

  // Load members whenever the group changes; everyone is included by default.
  // Old members are cleared straight away and a late response for a previous group is ignored,
  // so the form can never show or submit people from the wrong group.
  useEffect(() => {
    if (!me) return;
    let current = true;
    const apply = (people: Person[]) => {
      if (!current) return;
      setMembers(people);
      const saved = people.length && prefill.current?.groupId === f.groupId ? prefill.current : null;
      if (saved) prefill.current = null;
      setIncluded(saved ? Object.fromEntries(people.map(p => [p.id, !!saved.included[p.id]])) : Object.fromEntries(people.map(p => [p.id, true])));
      setValues(saved ? saved.values : {});
      setF(v => ({ ...v, payerId: saved ? saved.payerId : me.id }));
    };
    setErr("");
    if (!f.groupId) {
      apply([me]);
    } else {
      apply([]);
      api(`/groups/${f.groupId}`)
        .then(g => apply(g.members.map((m: any) => m.user)))
        .catch(e => current && setErr(e.message));
    }
    return () => { current = false; };
  }, [f.groupId, me]);

  // Budget affordability hint for the amount entered.
  useEffect(() => {
    if (Number(f.amount) > 0)
      api(`/budgets/affordability?amount=${f.amount}`).then(setAfford).catch(() => setAfford(undefined));
    else setAfford(undefined);
  }, [f.amount]);

  const isGroup = !!f.groupId;
  // Personal expenses are always yours in full; a mode picked earlier for a group must not leak in.
  const method: SplitMethod = isGroup ? f.splitMethod : "EQUAL";
  const loadingMembers = isGroup && !members.length && !err;
  const totalPaise = Number(f.amount) > 0 ? toPaise(f.amount) : 0;
  const chosen = members.filter(m => included[m.id]);
  const rawValues = chosen.map(m => values[m.id] ?? "");
  const preview = useMemo(
    () => previewSplit(totalPaise, method, rawValues),
    [totalPaise, method, chosen.map(m => m.id).join(), values]
  );
  const shareOf = (id: string) => {
    const i = chosen.findIndex(m => m.id === id);
    return i < 0 ? 0 : preview.shares[i] ?? 0;
  };
  // Budgets track your own share, so the hint uses that, not the whole bill.
  const myShare = !me ? 0 : isGroup ? (preview.error ? 0 : shareOf(me.id)) : totalPaise;
  const payerName = members.find(m => m.id === f.payerId)?.name ?? "you";
  const payerShares = !!included[f.payerId];
  const blocker = !me || loadingMembers ? "Loading group members…" : !totalPaise ? "Enter an amount." : preview.error;

  function setMode(splitMethod: SplitMethod) {
    setF({ ...f, splitMethod });
    setValues({});
  }

  function splitEvenly() {
    const even = evenValues(totalPaise, f.splitMethod, chosen.length);
    setValues(Object.fromEntries(chosen.map((m, i) => [m.id, even[i]])));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!me || blocker) return;
    setSaving(true);
    setErr("");
    try {
      const sent = participantValues(method, rawValues);
      const participants = chosen.map((m, i) => ({ userId: m.id, value: sent[i] }));
      await api(expenseId ? `/expenses/${expenseId}` : "/expenses", {
        method: expenseId ? "PUT" : "POST",
        body: JSON.stringify({
          ...f,
          splitMethod: method,
          groupId: f.groupId || null,
          payerId: isGroup ? f.payerId : me.id,
          participants,
          ...(!expenseId && repeatDay && { repeatMonthly: { dayOfMonth: repeatDay } }),
        }),
      });
      toast(expenseId ? "Changes saved" : repeatDay ? `Added ${f.description}. It repeats on day ${repeatDay} each month.` : `Added ${f.description}`);
      // Open the group this expense was saved to, which may differ from the one App last selected.
      if (isGroup) select?.(f.groupId);
      go(isGroup ? "group" : "expenses");
    } catch (x: any) {
      setErr(x.message);
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return err ? <p className="error">{err}</p> : <Loading text="Loading expense…" />;

  const nameFor = (m: Person) => `${m.name}${m.id === me?.id ? " (you)" : ""}`;
  const status = loadingMembers ? "Loading group members…" : !totalPaise ? "Enter an amount to see each share." : preview.error ?? preview.summary;

  return (
    <>
      <PageHead title={expenseId ? "Edit expense" : "Add expense"} sub={expenseId ? "Saving updates everyone's balances in this group." : "Record a bill and choose how to split it."} />
      <form className="form-layout" onSubmit={submit}>
        <div className="panel">
          <div className="form-body">
            <label className="field full">Description
              <input required maxLength={160} placeholder="Groceries from D-Mart" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
            </label>
            <label className="field">Amount (₹)
              <input required type="number" min="0.01" step="0.01" inputMode="decimal" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
            </label>
            <label className="field">Date
              <input type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} />
            </label>
            <label className="field">Category
              <select value={f.categoryId} onChange={e => setF({ ...f, categoryId: e.target.value })}>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field">Group
              <select value={f.groupId} onChange={e => setF({ ...f, groupId: e.target.value })}>
                <option value="">Personal (just me)</option>
                {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            {isGroup && (
              <label className="field">Paid by
                <select value={f.payerId} onChange={e => setF({ ...f, payerId: e.target.value })}>
                  {members.map(m => <option key={m.id} value={m.id}>{nameFor(m)}</option>)}
                </select>
              </label>
            )}

            {isGroup && (
              <div className="form-split full">
                <div className="split-head">
                  <h3>Split</h3>
                  <div className="segmented" role="radiogroup" aria-label="Split type">
                    {(["EQUAL", "EXACT", "PERCENTAGE", "SHARES"] as SplitMethod[]).map(m => (
                      <button type="button" key={m} role="radio" aria-checked={f.splitMethod === m} className={f.splitMethod === m ? "on" : ""} onClick={() => setMode(m)}>
                        <span className="lbl-long">{MODE_LABEL[m][0]}</span><span className="lbl-short">{MODE_LABEL[m][1]}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <p className="hint">{MODE_HINT[f.splitMethod]}</p>
                <div className="people">
                  {members.map(m => {
                    const on = !!included[m.id];
                    return (
                      <div key={m.id} className={`person${f.splitMethod === "EQUAL" ? " equal" : ""}${on ? "" : " off"}`}>
                        <label>
                          <input type="checkbox" checked={on} onChange={e => setIncluded({ ...included, [m.id]: e.target.checked })} />
                          <span>{nameFor(m)}{m.id === f.payerId && <span className="badge paid-tag">Paid</span>}</span>
                        </label>
                        {f.splitMethod !== "EQUAL" && (
                          <input type="number" min="0" step={f.splitMethod === "SHARES" ? "any" : "0.01"} inputMode="decimal"
                            disabled={!on} aria-label={`${m.name} ${f.splitMethod === "PERCENTAGE" ? "percentage" : f.splitMethod === "EXACT" ? "amount" : "shares"}`}
                            placeholder={f.splitMethod === "PERCENTAGE" ? "%" : f.splitMethod === "EXACT" ? "0.00" : "1"}
                            value={on ? values[m.id] ?? "" : ""} onChange={e => setValues({ ...values, [m.id]: e.target.value })} />
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="split-head">
                  <span className={`split-status ${preview.error && totalPaise && !loadingMembers ? "error" : "ok"}`}>{status}</span>
                  {f.splitMethod !== "EQUAL" && chosen.length > 0 && totalPaise > 0 && (
                    <button type="button" className="link" onClick={splitEvenly}>Split evenly</button>
                  )}
                </div>
              </div>
            )}

            {!expenseId && (
              <div className="field full repeat">
                <label className="check">
                  <input type="checkbox" checked={repeatDay !== null}
                    onChange={e => setRepeatDay(e.target.checked ? Math.min(28, Number(f.date.slice(8, 10)) || 1) : null)} />
                  <span>Repeats monthly</span>
                </label>
                {repeatDay !== null && (
                  <label className="inline-field">on day
                    <select value={repeatDay} onChange={e => setRepeatDay(Number(e.target.value))} aria-label="Day of month">
                      {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                    of each month
                  </label>
                )}
                {repeatDay !== null && <span className="hint">This is the first bill. FairSplit adds the next one on day {repeatDay} of each month, split the same way, until you pause or delete it from the group page.</span>}
              </div>
            )}
            <label className="field full"><span>Notes <span className="hint">(optional)</span></span>
              <textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
            </label>
          </div>
        </div>

        <aside className="panel summary-panel" aria-label="Summary">
          <h2>Summary</h2>
          <dl>
            {(isGroup ? chosen : me ? [me] : []).map(m => (
              <div key={m.id} style={{ display: "contents" }}>
                <dt>{nameFor(m)}</dt>
                <dd>{totalPaise && !preview.error ? money(isGroup ? shareOf(m.id) : totalPaise) : "—"}</dd>
              </div>
            ))}
            <dt className="total">Total</dt><dd className="total">{money(totalPaise)}</dd>
          </dl>
          {isGroup && totalPaise > 0 && !preview.error && chosen.some(m => m.id !== f.payerId) && (
            <p className="note">
              {payerName} gets back {money(totalPaise - shareOf(f.payerId))} from the others
              {payerShares ? "." : `. ${payerName} isn't included in the split, so they cover the others in full.`}
            </p>
          )}
          {afford && hasBudget && myShare > 0 && !expenseId && (
            <p className="note">
              Your share is {afford.remainingCents > 0 ? `${Math.round((myShare / afford.remainingCents) * 100)}%` : "more than all"} of your remaining
              budget this month. {money(afford.remainingCents - myShare)} left after this.
            </p>
          )}
          <div className="actions">
            <ErrorText text={err} />
            <button className="btn primary block" disabled={saving || !!blocker} title={blocker ?? ""}>
              {saving ? "Saving…" : expenseId ? "Save changes" : "Save expense"}
            </button>
            <button type="button" className="btn block" onClick={() => go(expenseId ? "expenses" : "dashboard")}>Cancel</button>
          </div>
        </aside>
      </form>
    </>
  );
}
