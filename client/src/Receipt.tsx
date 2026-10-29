import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import ExpenseMenu from "./ExpenseMenu";
import { ReceiptPhotoButton } from "./ReceiptPhoto";
import { Avatar, CategoryIcon, RingWithLegend, firstName, memberColor, money, shortDate } from "./ui";

export type ReceiptExpense = {
  id: string; description: string; amountCents: number; date: string; notes?: string | null; splitMethod?: string;
  category?: { name: string } | null; payer: { id: string; name: string }; group?: { id?: string; name?: string; ownerId?: string } | null;
  participants: { userId: string; shareCents: number; user?: { id: string; name: string } }[];
  receipt?: { size: number } | null; // set when it has a receipt photo
};

const METHOD: Record<string, string> = { EQUAL: "Split equally", EXACT: "Exact amounts", CUSTOM: "Exact amounts", PERCENTAGE: "Split by percentage", SHARES: "Split by shares" };
const SHOWN = 4;

/**
 * An expense as a small receipt: category icon, description and payer on top, a perforated tear line,
 * then who owes what. "View split" swaps the lines for the split ring of this expense.
 * `collapsible` (group page): starts as one compact row with your share; tapping it (or Enter/Space)
 * unfolds the tear line and split lines with a height animation.
 */
export default function ReceiptCard({ expense: e, meId, ownerId, colorOf, showGroup, collapsible, onEdit, onDeleted }: {
  expense: ReceiptExpense; meId?: string; ownerId?: string; colorOf?: (userId: string) => string | undefined;
  showGroup?: boolean; collapsible?: boolean; onEdit: (id: string) => void; onDeleted: () => void;
}) {
  const [all, setAll] = useState(false);
  const [ring, setRing] = useState(false);
  const [open, setOpen] = useState(!collapsible);
  const bodyId = useId();
  const paidByMe = e.payer.id === meId;
  const named = e.participants.filter(p => p.user);
  // Lists that only carry my own participant row (Overview) show just "Your share".
  const full = named.length === e.participants.length && named.length > 1;
  const color = (uid: string, i: number) => colorOf?.(uid) ?? memberColor(i);
  const mine = e.participants.find(p => p.userId === meId);
  const lines = full ? [...e.participants].sort((a, b) => (a.userId === meId ? -1 : b.userId === meId ? 1 : 0)) : [];
  const visible = all ? lines : lines.slice(0, SHOWN);
  const nameOf = (p: ReceiptExpense["participants"][number]) => (p.userId === meId ? "You" : p.user?.name ?? "Someone");
  const index = (uid: string) => e.participants.findIndex(p => p.userId === uid);

  const title = (
    <>
      <CategoryIcon name={e.category?.name} />
      <span className="receipt-title">
        <b>{e.description}</b>
        <small>
          <Avatar name={e.payer.name} size={20} single color={colorOf?.(e.payer.id) ?? (full ? color(e.payer.id, index(e.payer.id)) : undefined)} />
          <span>{paidByMe ? "You paid" : `${firstName(e.payer.name)} paid`} · {shortDate(e.date)}{showGroup ? ` · ${e.group?.name ?? "Personal"}` : ""}</span>
        </small>
      </span>
    </>
  );

  const body = (
    <>
      <div className="perf" aria-hidden="true" />
      {full && ring ? (
        <div className="receipt-detail">
          <RingWithLegend size={96} label={`How ${e.description} was split`}
            slices={e.participants.map((p, i) => ({ key: p.userId, name: nameOf(p), value: p.shareCents, color: color(p.userId, i) }))} />
          {e.notes && <p className="notes">{e.notes}</p>}
        </div>
      ) : full ? (
        <ul className="receipt-lines">
          {visible.map(p => (
            <li key={p.userId} className={p.userId === meId ? "me" : ""}>
              <Avatar name={p.user?.name ?? "?"} size={20} color={color(p.userId, index(p.userId))} />
              <span className="who">{nameOf(p)} {p.userId === e.payer.id ? <span className="muted">· paid</span> : null}</span>
              <span className="num">{money(p.shareCents)}</span>
            </li>
          ))}
          {lines.length > SHOWN && (
            <li className="more"><button type="button" className="link small" onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? "Show fewer" : `+${lines.length - SHOWN} more`}
            </button></li>
          )}
        </ul>
      ) : (
        <ul className="receipt-lines">
          <li className="me">
            <span aria-hidden="true" />
            <span className="who">{mine ? "Your share" : "You're not in this split"}</span>
            <span className="num">{mine ? money(mine.shareCents) : ""}</span>
          </li>
        </ul>
      )}
      {full && (
        <div className="receipt-foot">
          <span>{METHOD[e.splitMethod ?? ""] ?? "Split"}{!mine ? " · you're not in this one" : ""}{showGroup && e.category ? ` · ${e.category.name}` : ""}</span>
          <button type="button" className="link small" aria-expanded={ring} onClick={() => setRing(!ring)}>{ring ? "Show lines" : "View split"}</button>
        </div>
      )}
    </>
  );

  if (collapsible) {
    return (
      <article className={`receipt collapsible${open ? " open" : ""}`} aria-label={`${e.description}, ${money(e.amountCents)}`}>
        <div className="receipt-top">
          {/* The whole compact row is one button; the ⋯ menu sits beside it, not inside it. */}
          <button type="button" className="receipt-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            {title}
            <span className="receipt-sum">
              <strong>{money(e.amountCents)}</strong>
              <small>{mine ? <><span className="lbl-long">Your share</span><span className="lbl-short">Yours</span> <b className="num">{money(mine.shareCents)}</b></> : "Not in split"}</small>
            </span>
            <ChevronDown className="chev" size={16} aria-hidden="true" />
          </button>
          {e.receipt && <ReceiptPhotoButton expenseId={e.id} title={e.description} />}
          <ExpenseMenu expense={e} meId={meId} ownerId={ownerId} onEdit={onEdit} onDeleted={onDeleted} />
        </div>
        <div className="receipt-body" id={bodyId} {...(open ? {} : { inert: "" })}>
          <div>{body}</div>
        </div>
      </article>
    );
  }

  return (
    <article className="receipt" aria-label={`${e.description}, ${money(e.amountCents)}`}>
      <div className="receipt-top">
        {title}
        <div className="receipt-amount">
          <strong>{money(e.amountCents)}</strong>
          {e.receipt && <ReceiptPhotoButton expenseId={e.id} title={e.description} />}
          <ExpenseMenu expense={e} meId={meId} ownerId={ownerId} onEdit={onEdit} onDeleted={onDeleted} />
        </div>
      </div>
      {body}
    </article>
  );
}
