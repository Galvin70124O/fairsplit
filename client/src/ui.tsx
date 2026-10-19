/** Shared building blocks for the FairSplit UI. */
import { ReactNode, RefObject, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type User = { id: string; name: string; email: string; isAdmin?: boolean; isDemo?: boolean; demoExpiresAt?: string | null; upiId?: string | null };

export const money = (paise = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

export const firstName = (name = "") => name.split(" ")[0] || name;

export const shortDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** Splits a newest-first list into ["October 2026", rows] sections, keeping the order. */
export function byMonth<T extends { date: string }>(rows: T[]): [string, T[]][] {
  const out: [string, T[]][] = [];
  for (const r of rows) {
    const label = new Date(r.date).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
    if (out.length && out[out.length - 1][0] === label) out[out.length - 1][1].push(r);
    else out.push([label, [r]]);
  }
  return out;
}

/** A month heading row inside a table. */
export const MonthRow = ({ label, cols }: { label: string; cols: number }) => (
  <tr className="month-row"><th colSpan={cols} scope="colgroup">{label}</th></tr>
);

/** FairSplit mark: one circle split into two halves with a gap. Uses the brand token, so it follows the theme. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M11 2a10 10 0 0 0 0 20z" fill="var(--brand)" />
      <path d="M13 2a10 10 0 0 1 0 20z" fill="var(--brand)" fillOpacity=".45" />
    </svg>
  );
}
export const Logo = ({ size }: { size?: number }) => <span className="logo"><LogoMark size={size} />FairSplit</span>;

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name.split(" ").filter(w => /^[\p{L}\p{N}]/u.test(w)).map(w => w[0]).join("").slice(0, 2).toUpperCase(); // "Galvin (Demo)" -> "G"
  return <span className="avatar" title={name} style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>{initials}</span>;
}

export function AvatarRow({ names, max = 5 }: { names: string[]; max?: number }) {
  return (
    <span className="avatar-row">
      {names.slice(0, max).map(n => <Avatar key={n} name={n} size={24} />)}
      {names.length > max && <span className="avatar" style={{ width: 24, height: 24, fontSize: 10 }}>+{names.length - max}</span>}
    </span>
  );
}

export const ErrorText = ({ text }: { text: string }) => (text ? <p className="error" role="alert">{text}</p> : null);

/** Empty state: one line of grey text and, optionally, the action that fixes it. */
export const Empty = ({ text, action }: { text: string; action?: ReactNode }) => (
  <div className="empty-line"><span>{text}</span>{action}</div>
);

export const Skeleton = ({ w = "100%", h = 12 }: { w?: number | string; h?: number }) => (
  <span className="skel" style={{ width: w, height: h }} />
);

/** Placeholder rows shaped like a table while data loads. */
export function SkeletonRows({ rows = 4, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <table className="table static" aria-hidden="true">
      <tbody>
        {Array.from({ length: rows }, (_, r) => (
          <tr key={r}>{Array.from({ length: cols }, (_, c) => (
            <td key={c} className={c === cols - 1 ? "num" : ""}><Skeleton w={c === 0 ? 56 : c === cols - 1 ? 64 : `${70 - r * 8}%`} /></td>
          ))}</tr>
        ))}
      </tbody>
    </table>
  );
}

/** Whole-page placeholder: title, then a panel of rows. */
export function Loading({ text }: { text: string }) {
  return (
    <div role="status" aria-label={text} aria-busy="true">
      <div className="page-head"><div className="stack-16" style={{ gap: 8 }}><Skeleton w={160} h={24} /><Skeleton w={120} h={12} /></div></div>
      <div className="panel"><SkeletonRows rows={5} /></div>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

/** Closes a dropdown on an outside click or Esc. */
export function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible dialog: Esc or a backdrop click closes it, Tab is trapped inside, focus returns to
 * whatever opened it, and the page behind can't scroll. Renders as a bottom sheet on phones (CSS).
 */
export function Modal({ open, title, onClose, children, footer }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    if (!open || !ref.current) return;
    const el = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    const items = () => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
    (el.querySelector<HTMLElement>("[data-autofocus], input, select, textarea") ?? items()[0] ?? el).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close.current(); return; }
      if (e.key !== "Tab") return;
      const f = items();
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; opener?.focus?.(); };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
