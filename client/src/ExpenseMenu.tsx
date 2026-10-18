import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { api } from "./api";
import { ErrorText, Modal, money } from "./ui";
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

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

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
    <div className="menu" ref={ref}>
      <button className="icon-btn ghost" aria-label={`Actions for ${expense.description}`} aria-haspopup="menu" aria-expanded={open}
        onClick={e => { e.stopPropagation(); setOpen(!open); }}>
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          <button role="menuitem" onClick={() => { setOpen(false); onEdit(expense.id); }}><Pencil size={14} /> Edit</button>
          <button role="menuitem" className="danger" onClick={() => { setOpen(false); setConfirming(true); }}><Trash2 size={14} /> Delete</button>
        </div>
      )}
      <Modal open={confirming} title="Delete expense?" onClose={() => setConfirming(false)}
        footer={<>
          <button className="btn" onClick={() => setConfirming(false)} data-autofocus>Cancel</button>
          <button className="btn danger" disabled={deleting} onClick={remove}>{deleting ? "Deleting…" : "Delete"}</button>
        </>}>
        <p><b>{expense.description}</b> ({money(expense.amountCents)}) will be removed for everyone in the split, and balances will be recalculated.</p>
        <ErrorText text={err} />
      </Modal>
    </div>
  );
}
