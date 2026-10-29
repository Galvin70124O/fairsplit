import { useEffect, useState } from "react";
import { ReceiptText } from "lucide-react";
import { apiImage } from "./api";
import { ErrorText, Loading, Modal } from "./ui";

/** The receipt photo of an expense, in the Modal. Loaded only when opened. */
export function ReceiptPhotoModal({ expenseId, title, onClose }: { expenseId: string; title: string; onClose: () => void }) {
  const [src, setSrc] = useState<string>();
  const [err, setErr] = useState("");
  useEffect(() => { apiImage(`/expenses/${expenseId}/receipt`).then(setSrc).catch(e => setErr(e.message)); }, [expenseId]);
  return (
    <Modal open wide title={`Receipt · ${title}`} onClose={onClose} footer={<button data-sound="click" className="btn" onClick={onClose}>Close</button>}>
      {err ? <ErrorText text={err} /> : src ? <img className="receipt-photo" src={src} alt={`Receipt photo for ${title}`} /> : <Loading text="Loading photo" />}
    </Modal>
  );
}

/** Small icon button shown on expenses that have a receipt photo. */
export function ReceiptPhotoButton({ expenseId, title }: { expenseId: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-btn receipt-photo-btn" onClick={() => setOpen(true)} aria-label={`View receipt photo for ${title}`} title="Receipt photo">
        <ReceiptText size={17} />
      </button>
      {open && <ReceiptPhotoModal expenseId={expenseId} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}
