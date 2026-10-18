import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { Avatar, CatIcon, Loading, PageHead } from "./ui";
import { useToast } from "./toast";
import { editValues, evenValues, participantValues, previewSplit, SplitMethod, toPaise } from "./split";

type Person = { id: string; name: string; email?: string };
type Props = { go: (page: string) => void; groupId: string; select?: (groupId: string) => void; expenseId?: string };
type Prefill = { groupId: string; payerId: string; included: Record<string, boolean>; values: Record<string, string> };

const money = (p = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(p / 100);

const MODE_HINT: Record<SplitMethod, string> = {
  EQUAL: "Everyone ticked pays the same.",
  EXACT: "Enter each person's amount in ₹. Must add up to the expense.",
  PERCENTAGE: "Enter a percentage for each person. Must add up to 100%.",
  SHARES: "Enter weights, e.g. 2 for someone who had a double portion.",
};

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
        }),
      });
      toast(expenseId ? "Changes saved" : `Added ${f.description}`);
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

  return (
    <>
      <PageHead title={expenseId ? "Edit expense" : "Add expense"} sub={expenseId ? "Changes update everyone's balances." : "Split it now, settle up later."} />
      <section className="card form">
        <form onSubmit={submit}>
          <label className="full">
            Description
            <input required value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
          </label>
          <label>
            Amount (₹)
            <input required type="number" min="0.01" step="0.01" value={f.amount}
              onChange={e => setF({ ...f, amount: e.target.value })} />
          </label>
          <label>
            Date
            <input type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} />
          </label>
          <div className="full field">
            <span className="field-label">Category</span>
            <div className="cat-chips" role="radiogroup" aria-label="Category">
              {cats.map(c => (
                <button type="button" role="radio" aria-checked={f.categoryId === c.id} key={c.id}
                  className={f.categoryId === c.id ? "cat-chip on" : "cat-chip"}
                  onClick={() => setF({ ...f, categoryId: c.id })}>
                  <CatIcon name={c.name} size={15} />{c.name}
                </button>
              ))}
            </div>
          </div>
          <label className={isGroup ? undefined : "full"}>
            Group
            <select value={f.groupId} onChange={e => setF({ ...f, groupId: e.target.value })}>
              <option value="">Personal expense</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          {isGroup && (
            <label>
              Paid by
              <select value={f.payerId} onChange={e => setF({ ...f, payerId: e.target.value })}>
                {members.map(m => (
                  <option key={m.id} value={m.id}>{m.name}{m.id === me?.id ? " (you)" : ""}</option>
                ))}
              </select>
            </label>
          )}

          {isGroup && (
            <div className="full participants">
              <div className="split-head">
                <b>Split between</b>
                <div className="segmented" role="tablist">
                  {(["EQUAL", "EXACT", "PERCENTAGE", "SHARES"] as SplitMethod[]).map(m => (
                    <button type="button" key={m} className={f.splitMethod === m ? "on" : ""} onClick={() => setMode(m)}>
                      {m === "EQUAL" ? "Equal" : m === "EXACT" ? "₹ Exact" : m === "PERCENTAGE" ? "%" : "Shares"}
                    </button>
                  ))}
                </div>
              </div>
              <small>{MODE_HINT[f.splitMethod]}</small>

              {members.map(m => {
                const on = !!included[m.id];
                return (
                  <div key={m.id} className={`participant split-row${f.splitMethod === "EQUAL" ? " equal" : ""}${on ? "" : " off"}`}>
                    <label className="who">
                      <input type="checkbox" checked={on}
                        onChange={e => setIncluded({ ...included, [m.id]: e.target.checked })} />
                      <Avatar name={m.name} size={30} />
                      <span>
                        {m.name}{m.id === me?.id ? " (you)" : ""}
                        {m.id === f.payerId && <em className="paid">paid</em>}
                      </span>
                    </label>
                    {f.splitMethod !== "EQUAL" && (
                      <input type="number" min="0" step={f.splitMethod === "SHARES" ? "any" : "0.01"}
                        disabled={!on} aria-label={`${m.name} value`}
                        placeholder={f.splitMethod === "PERCENTAGE" ? "%" : f.splitMethod === "EXACT" ? "₹" : "1"}
                        value={on ? values[m.id] ?? "" : ""}
                        onChange={e => setValues({ ...values, [m.id]: e.target.value })} />
                    )}
                    <b className="share">{on ? money(shareOf(m.id)) : "—"}</b>
                  </div>
                );
              })}

              <div className="split-foot">
                <span className={preview.error && totalPaise && !loadingMembers ? "error" : "ok"}>
                  {loadingMembers
                    ? "Loading group members…"
                    : !totalPaise
                      ? "Enter an amount to see each share."
                      : preview.error ?? `✓ ${preview.summary}`}
                </span>
                {f.splitMethod !== "EQUAL" && chosen.length > 0 && totalPaise > 0 && (
                  <button type="button" className="link" onClick={splitEvenly}>Split evenly</button>
                )}
              </div>
              {totalPaise > 0 && !preview.error && chosen.some(m => m.id !== f.payerId) && (
                <small>
                  {payerName} gets back {money(totalPaise - shareOf(f.payerId))} from the others
                  {payerShares ? "." : ` (${payerName} isn't ticked, so they're covering the others in full).`}
                </small>
              )}
            </div>
          )}

          <label className="full">
            Notes
            <textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
          </label>
          {err && <p className="error">{err}</p>}
          <button className="btn primary block full" disabled={saving || !!blocker} title={blocker ?? ""}>
            {saving ? "Saving…" : expenseId ? "Save changes" : "Save expense"}
          </button>
        </form>
        {afford && myShare > 0 && !expenseId && (
          <p className="hint budget-hint">
            Your share ({money(myShare)}) uses{" "}
            <b>{afford.remainingCents > 0 ? `${Math.round((myShare / afford.remainingCents) * 100)}%` : "more than 100%"}</b>{" "}
            of your remaining budget. Left after this: <b>{money(afford.remainingCents - myShare)}</b>.
          </p>
        )}
      </section>
    </>
  );
}
