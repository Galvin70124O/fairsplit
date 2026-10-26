import { useRef, useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { api } from "./api";
import { ErrorText, Modal, money, useDismiss, Spinner } from "./ui";
import { useToast } from "./toast";

type Props = {
  expense: { id: string; description: string; amountCents: number; payer: { id: string }; group?: { ownerId?: string } | null };
  meId?: string;
  /** Owner of the group the list belongs to, when the expense rows don't carry it (group page). */
  ownerId?: string;
  onEdit: (id: string) => void;
  onDeleted: () => void;
};

/** "⋯" menu on an expense row. Only the payer or the group owner sees it (the API enforces the same rule). */
export default function ExpenseMenu({ expense, meId, ownerId, onEdit, onDeleted }: Props) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const toast = useToast();
  useDismiss(open, () => setOpen(false), ref);

  const owner = ownerId ?? expense.group?.ownerId;
  if (!meId || (expense.payer.id !== meId && owner !== meId)) return null;

  async function remove() {
    setDeleting(true);
    setErr("");
    try { await api(`/expenses/${expense.id}`, { method: "DELETE" }); setConfirming(false); toast(`Deleted ${expense.description}`); onDeleted(); }
    catch (e: any) { setErr(e.message); }
    finally { setDeleting(false); }
  }

  return (
    <div className="menu" ref={ref} onClick={e => e.stopPropagation()}>
      <button className="icon-btn" aria-label={`Actions for ${expense.description}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          <button role="menuitem" onClick={() => { setOpen(false); onEdit(expense.id); }}><Pencil size={14} /> Edit</button>
          <button role="menuitem" className="danger" onClick={() => { setOpen(false); setConfirming(true); }}><Trash2 size={14} /> Delete</button>
        </div>
      )}
      <Modal open={confirming} title="Delete this expense?" onClose={() => setConfirming(false)}
        footer={<>
          <button data-sound="click" className="btn" onClick={() => setConfirming(false)} data-autofocus>Cancel</button>
          <button className="btn danger" disabled={deleting} onClick={remove} aria-busy={deleting}>{deleting && <Spinner />}{deleting ? "Deleting…" : "Delete expense"}</button>
        </>}>
        <p>{expense.description} ({money(expense.amountCents)}) will be removed for everyone in the split, and balances will be recalculated. This can't be undone.</p>
        <ErrorText text={err} />
      </Modal>
    </div>
  );
}
