import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { api, apiImage, blobToDataUrl, expenseSaved, isDemoSession } from "./api";
import { Camera, Check, ImagePlus, X } from "lucide-react";
import { Avatar, ErrorText, Loading, Modal, PageHead, Segmented, WakeNote, memberColor, Spinner, usePhone, useSlow } from "./ui";
import { compressReceipt } from "./receiptImage";
import { useToast } from "./toast";
import { editValues, evenValues, participantValues, previewSplit, SplitMethod, toPaise } from "./split";

type Person = { id: string; name: string; email?: string };
type Props = { go: (page: string) => void; groupId: string; select?: (groupId: string) => void; expenseId?: string; sheet?: boolean; onClose?: () => void };
type Prefill = { groupId: string; payerId: string; included: Record<string, boolean>; values: Record<string, string> };

const money = (p = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(p / 100);

const MODE_HINT: Record<SplitMethod, string> = {
  EQUAL: "Everyone selected pays the same amount.",
  EXACT: "Enter each person's amount in rupees. The amounts must add up to the total.",
  PERCENTAGE: "Enter a percentage for each person. The percentages must add up to 100.",
  SHARES: "Enter a weight for each person, for example 2 for someone who had a double portion.",
};
const MODES: { value: SplitMethod; label: string; aria: string }[] = [
  { value: "EQUAL", label: "Equal", aria: "Equal" }, { value: "PERCENTAGE", label: "%", aria: "Percentages" },
  { value: "SHARES", label: "Shares", aria: "Shares" }, { value: "EXACT", label: "Exact", aria: "Exact amounts" },
];

// New expenses start in the category you used last, else Food (the list is alphabetical, so the first item was Entertainment).
const LAST_CATEGORY = "fairsplit_last_category";
function defaultCategory(cats: { id: string; name: string }[]) {
  let last: string | null = null;
  try { last = localStorage.getItem(LAST_CATEGORY); } catch { /* storage unavailable */ }
  return cats.find(c => c.id === last)?.id ?? cats.find(c => c.name === "Food")?.id ?? cats[0]?.id ?? "";
}
type Budget = { categoryId: string; limitCents: number; spentCents: number; category: { name: string } };
/**
 * Budget hint for your share, against this category's budget for the month: the same numbers as the Budgets
 * page. Nothing when the category has no budget. Never shows a negative "left" amount.
 */
function budgetNote(b: Budget, share: number) {
  const remaining = b.limitCents - b.spentCents, name = b.category.name;
  if (remaining <= 0) return `You're already ${money(-remaining)} over your ${name} budget this month. This adds ${money(share)}.`;
  if (share > remaining) return `This takes you ${money(share - remaining)} over your ${name} budget.`;
  return `Your share is ${Math.round((share / remaining) * 100)}% of what's left in your ${name} budget. ${money(remaining - share)} left after this.`;
}
const rememberCategory =(id: string) => { try { localStorage.setItem(LAST_CATEGORY, id); } catch { /* storage unavailable */ } };

export default function AddExpense({ go, groupId, select, expenseId, sheet, onClose }: Props) {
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
  const slow = useSlow(saving);
  // Monthly repeat (new expenses only): null = off, otherwise the day of month (1-28).
  const [repeatDay, setRepeatDay] = useState<number | null>(null);
  // This month's budgets (same data as the Budgets page); the hint uses the selected category's one.
  const [budgets, setBudgets] = useState<Budget[]>([]);
  useEffect(() => { api(`/budgets?month=${new Date().toISOString().slice(0, 7)}-01`).then(setBudgets).catch(() => setBudgets([])); }, []);
  const [loaded, setLoaded] = useState(!expenseId);
  const toast = useToast();
  // Receipt photo (one per expense): `photo` is a new one picked here (already shrunk), uploaded after the expense
  // saves; `hadPhoto` is the saved one when editing; `dropPhoto` removes it on save.
  const [photo, setPhoto] = useState<{ blob: Blob; url: string }>();
  const [hadPhoto, setHadPhoto] = useState(false);
  const [dropPhoto, setDropPhoto] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState("");
  const [savedUrl, setSavedUrl] = useState<string>(); // the saved photo as a thumbnail, when editing
  const phone = usePhone();
  async function pickPhoto(file?: File) {
    if (!file) return;
    setPhotoBusy(true); setPhotoErr("");
    try { const blob = await compressReceipt(file); setPhoto({ blob, url: await blobToDataUrl(blob) }); setDropPhoto(false); }
    catch (x: any) { setPhotoErr(x.message); }
    finally { setPhotoBusy(false); }
  }
  // When editing, the saved payer/participants/values are applied once that group's members have loaded.
  const prefill = useRef<Prefill | null>(null);
  // False once the user has left this page or closed the sheet; a save that finishes later then doesn't move them.
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  // Initial data: categories, my groups, me, and the expense being edited (if any).
  useEffect(() => {
    Promise.all([api("/categories"), api("/groups"), api("/auth/me"), expenseId ? api(`/expenses/${expenseId}`) : null])
      .then(([c, g, u, e]) => {
        setCats(c);
        setGroups(g);
        setMe(u);
        if (!e) return setF(v => ({ ...v, categoryId: defaultCategory(c), payerId: u.id }));
        setHadPhoto(!!e.receipt);
        if (e.receipt) apiImage(`/expenses/${e.id}/receipt`).then(setSavedUrl).catch(() => {});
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
  // Budgets are monthly, so the hint only applies to expenses dated in the current (UTC) month.
  const budget = f.date.slice(0, 7) === new Date().toISOString().slice(0, 7) ? budgets.find(b => b.categoryId === f.categoryId) : undefined;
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
      const saved = await api(expenseId ? `/expenses/${expenseId}` : "/expenses", {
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
      rememberCategory(f.categoryId);
      // The photo goes up once the expense exists. A failed upload doesn't undo the save; it says so instead.
      let photoNote = "";
      if (canPhoto && (photo || (dropPhoto && hadPhoto))) {
        try {
          if (photo) await api(`/expenses/${saved.id}/receipt`, { method: "PUT", body: photo.blob, headers: { "Content-Type": photo.blob.type } });
          else await api(`/expenses/${saved.id}/receipt`, { method: "DELETE" });
        } catch (x: any) { photoNote = ` The receipt photo didn't ${photo ? "upload" : "go"}: ${x.message}`; }
      }
      // Every open page with totals (Overview, the group, Expenses, Budgets) reloads them now that the server has it.
      expenseSaved();
      const message = expenseId ? "Changes saved" : repeatDay ? `Added ${f.description}. It repeats on day ${repeatDay} each month.` : `Added ${f.description}`;
      // Open the group this expense was saved to, which may differ from the one App last selected.
      const groupId = f.groupId;
      const open = () => { if (isGroup) select?.(groupId); go(isGroup ? "group" : "expenses"); };
      if (photoNote) toast(message + "." + photoNote, "error", { label: "View", onClick: open });
      else if (here.current) { toast(message); open(); }
      else toast(message, "success", { label: "View", onClick: open });
    } catch (x: any) {
      // Nobody sees the form's error once they've left it.
      if (here.current) setErr(x.message); else toast(`Couldn't save ${f.description}: ${x.message}`, "error");
    } finally {
      setSaving(false);
    }
  }


  const title = expenseId ? "Edit expense" : "Add expense";
  const cancel = () => (onClose ? onClose() : go(expenseId ? "expenses" : "dashboard"));
  if (!loaded) {
    const wait = err ? <p className="error">{err}</p> : <Loading text="Loading expense…" />;
    return sheet ? <Modal open title={title} onClose={cancel}>{wait}</Modal> : wait;
  }

  // Only the payer or the group owner can attach or change a receipt (the server checks the same rule).
  const ownerId = groups.find(g => g.id === f.groupId)?.ownerId;
  const canPhoto = !!me && (!isGroup || f.payerId === me.id || ownerId === me.id);
  const nameFor = (m: Person) => `${m.name}${m.id === me?.id ? " (you)" : ""}`;
  const status = loadingMembers ? "Loading group members…" : !totalPaise ? "Enter an amount to see each share." : preview.error ?? preview.summary;
  const colorOf = (id: string) => (isGroup ? memberColor(members.findIndex(m => m.id === id)) : "var(--brand)");
  const groupName = groups.find(g => g.id === f.groupId)?.name ?? "Personal";
  const saveLabel = saving ? "Saving…" : expenseId ? "Save changes" : "Save expense";
  const dateLabel = f.date ? new Date(`${f.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

  const fields = (
    <div className="form-body">
      <label className="field full amount-field"><span>Amount</span>
        <span className="amount-input">
          <span className="rupee" aria-hidden="true">₹</span>
          <input required type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0" aria-label="Amount in rupees"
            value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        </span>
      </label>
      <label className="field full">What was it for?
        <input required maxLength={160} placeholder="Chai and samosas" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
      </label>
      <label className="field">Date
        <input type="date" required value={f.date} onChange={e => setF({ ...f, date: e.target.value })} />
      </label>
      <label className="field">Category
        <select value={f.categoryId} onChange={e => setF({ ...f, categoryId: e.target.value })}>
          {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className={`field${isGroup ? "" : " full"}`}>Group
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
            <h3>Split between</h3>
            <Segmented label="Split type" options={MODES} value={f.splitMethod} onChange={setMode} sound />
          </div>
          <p className="hint">{MODE_HINT[f.splitMethod]}</p>
          <div className="chips" role="group" aria-label="People in this split">
            {members.map(m => {
              const on = !!included[m.id];
              return (
                <button type="button" key={m.id} className="chip" aria-pressed={on} onClick={() => setIncluded({ ...included, [m.id]: !on })}>
                  <Avatar name={m.name} size={28} color={colorOf(m.id)} />
                  <span>{m.id === me?.id ? "You" : m.name.split(" ")[0]}</span>
                  <span className="tick" aria-hidden="true">{on && <Check size={11} strokeWidth={3} />}</span>
                </button>
              );
            })}
          </div>
          {f.splitMethod !== "EQUAL" && chosen.length > 0 && (
            <div className="people">
              {chosen.map(m => (
                <div key={m.id} className="person">
                  <span className="who">
                    <Avatar name={m.name} size={28} color={colorOf(m.id)} /><span>{nameFor(m)}</span>
                    {m.id === f.payerId && <span className="badge paid-tag">Paid</span>}
                  </span>
                  <input type="number" min="0" step={f.splitMethod === "SHARES" ? "any" : "0.01"} inputMode="decimal"
                    aria-label={`${m.name} ${f.splitMethod === "PERCENTAGE" ? "percentage" : f.splitMethod === "EXACT" ? "amount" : "shares"}`}
                    placeholder={f.splitMethod === "PERCENTAGE" ? "%" : f.splitMethod === "EXACT" ? "0.00" : "1"}
                    value={values[m.id] ?? ""} onChange={e => setValues({ ...values, [m.id]: e.target.value })} />
                </div>
              ))}
            </div>
          )}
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
      <div className="field full receipt-attach">
        <span>Receipt photo <span className="hint">(optional)</span></span>
        {isDemoSession() ? <span className="hint">Photo uploads are turned off in demo workspaces.</span> : !canPhoto ? <span className="hint">Only {payerName === "you" ? "the payer" : payerName} or the group owner can attach a receipt.</span> : (
          <div className="attach-row">
            {photo ? <img className="attach-thumb" src={photo.url} alt="New receipt photo" />
              : hadPhoto && !dropPhoto ? (savedUrl ? <img className="attach-thumb" src={savedUrl} alt="Saved receipt photo" /> : <span className="hint">Saved photo</span>) : null}
            {phone ? <>
              <label className="btn sm"><Camera size={15} /> {photo || (hadPhoto && !dropPhoto) ? "Retake" : "Take photo"}
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} /></label>
              <label className="btn sm ghost"><ImagePlus size={15} /> Choose photo
                <input type="file" accept="image/*" className="sr-only" onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} /></label>
            </> : (
              <label className="btn sm"><ImagePlus size={15} /> {photo || (hadPhoto && !dropPhoto) ? "Replace receipt" : "Attach receipt"}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/*" className="sr-only" onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} /></label>
            )}
            {(photo || (hadPhoto && !dropPhoto)) && (
              <button type="button" className="btn sm ghost" onClick={() => { setPhoto(undefined); setDropPhoto(true); }}><X size={15} /> Remove</button>
            )}
            {photoBusy && <span className="hint"><Spinner /> Shrinking photo…</span>}
            {photo && <span className="hint">{Math.round(photo.blob.size / 1024)} KB, uploads when you save</span>}
            {dropPhoto && hadPhoto && !photo && <span className="hint">The saved photo will be removed when you save.</span>}
          </div>
        )}
        <ErrorText text={photoErr} />
      </div>
      <label className="field full"><span>Notes <span className="hint">(optional)</span></span>
        <textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
      </label>
    </div>
  );

  // The live per-person preview, styled as the receipt this expense will become.
  const receipt = (
    <aside className={`panel receipt-preview${sheet ? " in-sheet" : ""}`} aria-label="Receipt preview">
      <div className="rp-head">
        <small>Receipt preview</small>
        <b>{f.description.trim() || (expenseId ? "Expense" : "New expense")}</b>
        <span className="muted small">{groupName}{dateLabel && ` · ${dateLabel}`}</span>
      </div>
      <div className="perf" aria-hidden="true" />
      <dl>
        {(isGroup ? chosen : me ? [me] : []).map(m => (
          <div key={m.id} style={{ display: "contents" }}>
            <dt><Avatar name={m.name} size={20} color={colorOf(m.id)} />{nameFor(m)}</dt>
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
      {budget && myShare > 0 && !expenseId && <p className="note">{budgetNote(budget, myShare)}</p>}
      {!sheet && (
        <div className="actions">
          <ErrorText text={err} />
          <button data-sound="click" className="btn primary block" disabled={saving || !!blocker} title={blocker ?? ""} aria-busy={saving}>{saving && <Spinner />}{saveLabel}</button>
          <WakeNote show={slow} />
          <button type="button" data-sound="click" className="btn block" onClick={cancel}>Cancel</button>
        </div>
      )}
    </aside>
  );

  if (sheet) {
    return (
      <Modal open wide title={title} onClose={cancel}
        footer={<>
          <button type="button" data-sound="click" className="btn" onClick={cancel}>Cancel</button>
          <button type="submit" form="expense-form" data-sound="click" className="btn primary" disabled={saving || !!blocker} title={blocker ?? ""} aria-busy={saving}>{saving && <Spinner />}{saveLabel}</button>
          <WakeNote show={slow} />
        </>}>
        <form id="expense-form" className="sheet-form" onSubmit={submit}>
          {fields}
          {receipt}
          <ErrorText text={err} />
        </form>
      </Modal>
    );
  }

  return (
    <>
      <PageHead title={title} sub={expenseId ? "Saving updates everyone's balances in this group." : "Who paid, how much, and who was in on it."} />
      <form id="expense-form" className="form-layout" onSubmit={submit}>
        <div className="panel">{fields}</div>
        {receipt}
      </form>
    </>
  );
}
