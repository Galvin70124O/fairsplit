/** Shared building blocks for the FairSplit UI ("Shared Table" identity). */
import { KeyboardEvent, ReactNode, RefObject, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BedDouble, Bus, Clapperboard, FolderKanban, Receipt, UtensilsCrossed, X, Zap } from "lucide-react";
import { onExpenseSaved } from "./api";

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

/** A month heading above a run of receipt cards. */
export const MonthLabel = ({ label }: { label: string }) => <h3 className="month-label">{label}</h3>;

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

/** Member colour by position in the group's member list (fixed order, never by rank). Slot 9+ is "others" stone. */
export const memberColor = (i: number) => (i >= 0 && i < 8 ? `var(--m${i + 1})` : "var(--settled)");

type MemberRow = { id: string; userId: string; role?: string; user: { name: string } };
/** Members in a stable order (owner first, then join order; cuid ids sort by creation), so colours match on every page. */
export const orderMembers = <M extends MemberRow>(members: M[]): M[] =>
  [...members].sort((a, b) => (a.role === "OWNER" ? -1 : b.role === "OWNER" ? 1 : a.id < b.id ? -1 : 1));
/** userId -> member colour for one group. */
export function memberColors(members: MemberRow[]): (userId: string) => string {
  const order = orderMembers(members).map(m => m.userId);
  return (userId: string) => memberColor(order.indexOf(userId));
}

export const initials = (name: string) =>
  name.split(" ").filter(w => /^[\p{L}\p{N}]/u.test(w)).map(w => w[0]).join("").slice(0, 2).toUpperCase(); // "Galvin (Demo)" -> "G"

/** `single` shows one initial, for overlapping stacks where two letters would be clipped. */
export function Avatar({ name, size = 28, color, single }: { name: string; size?: number; color?: string; single?: boolean }) {
  return (
    <span className="avatar" title={name} aria-hidden="true"
      style={{ width: size, height: size, fontSize: single ? Math.round(size * 0.48) : Math.max(9, Math.round(size * 0.38)), ...(color ? { ["--av" as any]: color } : {}) }}>
      {single ? initials(name).slice(0, 1) : initials(name)}
    </span>
  );
}

export function AvatarRow({ people, max = 5, size = 28 }: { people: { name: string; color?: string }[]; max?: number; size?: number }) {
  return (
    <span className="avatar-row" aria-label={people.map(p => p.name).join(", ")} role="img">
      {people.slice(0, max).map((p, i) => <Avatar key={`${p.name}-${i}`} name={p.name} color={p.color} size={size} single />)}
      {people.length > max && <span className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: 11 }}>+{people.length - max}</span>}
    </span>
  );
}

export type Slice = { key: string; name: string; value: number; color: string };

/** Keeps at most 8 coloured slices; anything past the seventh folds into a stone "Others" slice. */
function fold(slices: Slice[]): Slice[] {
  const live = slices.filter(s => s.value > 0);
  if (live.length <= 8) return live;
  const rest = live.slice(7).reduce((a, s) => a + s.value, 0);
  return [...live.slice(0, 7), { key: "others", name: "Others", value: rest, color: "var(--settled)" }];
}

/**
 * The split ring: FairSplit's split-circle mark grown into a donut, one segment per member.
 * Segments are separated by a small surface gap; the ring is decorative for screen readers when a legend is shown.
 */
export function SplitRing({ slices, size = 120, thickness, label, children }: {
  slices: Slice[]; size?: number; thickness?: number; label?: string; children?: ReactNode;
}) {
  const data = fold(slices);
  const total = data.reduce((a, s) => a + s.value, 0);
  const t = thickness ?? Math.max(4, Math.round(size * 0.14));
  const r = (size - t) / 2;
  const c = 2 * Math.PI * r;
  const gap = data.length > 1 ? Math.min(3, c / data.length / 4) : 0;
  // Draws itself in on mount (segments grow from zero), and CSS transitions animate later data changes.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { const f = requestAnimationFrame(() => setDrawn(true)); return () => cancelAnimationFrame(f); }, []);
  let offset = 0;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={t} />
      {total > 0 && data.map(s => {
        const len = (s.value / total) * c;
        const dash = Math.max(0.5, len - gap);
        const el = (
          <circle key={s.key} data-seg cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={t}
            style={{ strokeDasharray: drawn ? `${dash} ${c - dash}` : `0 ${c}`, strokeDashoffset: drawn ? -offset - gap / 2 : 0 }}
            transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        );
        offset += len;
        return el;
      })}
      {children}
    </svg>
  );
}

/** Ring plus a legend: initials swatch in the member colour, name, amount and percent. Text never relies on colour. */
export function RingWithLegend({ slices, size = 120, label, center }: { slices: Slice[]; size?: number; label: string; center?: ReactNode }) {
  const data = fold(slices);
  const total = data.reduce((a, s) => a + s.value, 0);
  return (
    <figure className="ring-figure">
      <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
        <SplitRing slices={data} size={size} />
        {center && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>{center}</div>}
      </div>
      <figcaption style={{ minWidth: 0, flex: 1 }}>
        <span className="sr-only">{label}</span>
        <ul className="ring-legend">
          {data.map(s => (
            <li key={s.key}>
              <span className="swatch" style={{ background: s.color }} aria-hidden="true">{s.key === "others" ? "+" : initials(s.name)}</span>
              <span className="who">{s.name}</span>
              <span className="num">{money(s.value)}<span className="pct">{total ? Math.round((s.value / total) * 100) : 0}%</span></span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

const STAMP: Record<string, string> = { PENDING: "pending", CONFIRMED: "confirmed", REJECTED: "rejected" };
/** Rubber-stamp status label for payments. */
export const Stamp = ({ status }: { status: "PENDING" | "CONFIRMED" | "REJECTED" }) => <span className={`stamp ${STAMP[status]}`}>{status.toLowerCase()}</span>;

const CATEGORY_ICON: Record<string, typeof Receipt> = {
  food: UtensilsCrossed, transport: Bus, entertainment: Clapperboard, rent: BedDouble, projects: FolderKanban, utilities: Zap,
};
export function CategoryIcon({ name, size = 18 }: { name?: string; size?: number }) {
  const Icon = CATEGORY_ICON[(name ?? "").toLowerCase()] ?? Receipt;
  return <span className="cat-icon" aria-hidden="true"><Icon size={size} strokeWidth={1.75} /></span>;
}

/** Balance pill: "+₹x" owed to you (green), "−₹x" you owe (clay), or "Settled" (stone). */
export function BalancePill({ cents, lg, them }: { cents: number; lg?: boolean; them?: boolean }) {
  const cls = `pill${lg ? " lg" : ""}`;
  if (cents > 0) return <span className={`${cls} pos`}>{them ? "Gets back" : "You get"} {money(cents)}</span>;
  if (cents < 0) return <span className={`${cls} neg`}>{them ? "Owes" : "You owe"} {money(-cents)}</span>;
  return <span className={cls}>Settled</span>;
}

export const ErrorText = ({ text }: { text?: string }) => (text ? <p className="error" role="alert">{text}</p> : null);

/* Small original line illustrations for empty states. Ink lines in --text-3, one warm accent each. */
const ART = {
  // A cutting-chai glass: tapered, ridged, half full, with steam.
  chai: (
    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 26h28l-3.4 34a3 3 0 0 1-3 2.7H28.4a3 3 0 0 1-3-2.7L22 26Z" stroke="currentColor" strokeWidth="2" />
      <path d="M23.6 41h24.8l-1.9 19a2 2 0 0 1-2 1.8H27.5a2 2 0 0 1-2-1.8L23.6 41Z" fill="var(--warn)" fillOpacity=".28" />
      <path d="M23.6 41h24.8" stroke="var(--warn)" strokeWidth="2" />
      <path d="M30 29v28M36 29v29M42 29v28" stroke="currentColor" strokeWidth="1.2" strokeOpacity=".45" />
      <path d="M30 20c-2-3 2-5 0-8M37 20c-2-3 2-5 0-8M44 20c-2-3 2-5 0-8" stroke="currentColor" strokeWidth="1.6" strokeOpacity=".6" />
    </svg>
  ),
  // A spiral notebook with a pencil resting on it.
  notebook: (
    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <rect x="16" y="12" width="36" height="48" rx="4" stroke="currentColor" strokeWidth="2" />
      <path d="M16 20h-3M16 28h-3M16 36h-3M16 44h-3M16 52h-3" stroke="currentColor" strokeWidth="2" />
      <path d="M24 24h20M24 32h20M24 40h12" stroke="currentColor" strokeWidth="1.5" strokeOpacity=".45" />
      <path d="M41 58 58 41l4 4-17 17-5.5 1.5L41 58Z" fill="var(--warn)" fillOpacity=".28" stroke="var(--warn)" strokeWidth="1.8" />
      <path d="M55 44l4 4" stroke="var(--warn)" strokeWidth="1.8" />
    </svg>
  ),
  // A piggy bank with a coin dropping in.
  piggy: (
    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="38" cy="12" r="6" fill="var(--warn)" fillOpacity=".3" stroke="var(--warn)" strokeWidth="1.8" />
      <path d="M38 9.5v5" stroke="var(--warn)" strokeWidth="1.5" />
      <path d="M18 40c0-10 9-17 21-17 9 0 15 3 18 8h4a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-4c-1 3-3 5-6 7v6a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-3h-9v3a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-7c-5-3-8-7-8-12Z" stroke="currentColor" strokeWidth="2" />
      <path d="M32 27h10" stroke="currentColor" strokeWidth="2" />
      <circle cx="51" cy="35" r="1.4" fill="currentColor" />
      <path d="M18 38c-3 0-5-2-4-5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M26 31l-2-5 6 2" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  ),
};
export type Art = keyof typeof ART;

/** Empty state: a small illustration (or line icon), one short kind sentence and, optionally, the action that fixes it. */
export function Empty({ icon: Icon, art, title, text, action }: { icon?: typeof Receipt; art?: Art; title?: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {art ? <span className="empty-art" aria-hidden="true">{ART[art]}</span>
        : Icon && <span className="empty-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.5} /></span>}
      {title && <b>{title}</b>}
      <p>{text}</p>
      {action}
    </div>
  );
}

/** Spinner for buttons in a loading state: put it before the label and set aria-busy on the button. */
export const Spinner = () => <span className="spinner" aria-hidden="true" />;

export const Skeleton = ({ w = "100%", h = 12, r }: { w?: number | string; h?: number; r?: number }) => (
  <span className="skel" style={{ width: w, height: h, borderRadius: r }} />
);

/** Placeholder rows shaped like a table while data loads. */
export function SkeletonRows({ rows = 4, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <table className="table" aria-hidden="true">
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

/** Placeholder receipt cards. */
export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <div className="receipts" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="panel skel-card">
          <Skeleton w={40} h={40} r={12} />
          <span className="stack-8"><Skeleton w={`${70 - i * 12}%`} h={14} /><Skeleton w="40%" h={10} /></span>
          <Skeleton w={72} h={18} />
        </div>
      ))}
    </div>
  );
}

/** Whole-page placeholder: title, then a few cards. */
export function Loading({ text }: { text: string }) {
  return (
    <div role="status" aria-label={text} aria-busy="true">
      <div className="page-head"><div className="stack-8"><Skeleton w={200} h={30} /><Skeleton w={140} h={12} /></div></div>
      <SkeletonCards count={4} />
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

/**
 * Dropdown menu behaviour: closes on an outside click, Esc or Tab; focuses the first item when it opens;
 * Arrow keys, Home and End move between items; Esc returns focus to the button that opened it.
 */
export function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    items()[0]?.focus();
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const keys = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") { close(); ref.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus(); return; }
      if (e.key === "Tab") { close(); return; }
      const list = items();
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (i < 0 && !["ArrowDown", "ArrowUp"].includes(e.key)) return;
      const next = e.key === "ArrowDown" ? (i + 1) % list.length : e.key === "ArrowUp" ? (i - 1 + list.length) % list.length
        : e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : -1;
      if (next >= 0 && list.length) { e.preventDefault(); list[next].focus(); }
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", keys);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", keys); };
  }, [open]);
}

/** Roving focus for a row of radio/tab buttons: Left/Right (and Up/Down), Home and End select and focus. */
function roving<T extends string>(e: KeyboardEvent, values: T[], value: T, pick: (v: T) => void) {
  const i = values.indexOf(value);
  const next = ["ArrowRight", "ArrowDown"].includes(e.key) ? (i + 1) % values.length : ["ArrowLeft", "ArrowUp"].includes(e.key) ? (i - 1 + values.length) % values.length
    : e.key === "Home" ? 0 : e.key === "End" ? values.length - 1 : -1;
  if (next < 0) return;
  e.preventDefault();
  pick(values[next]);
  const btns = (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-value]");
  btns[next]?.focus();
}

/** Accessible tabs (automatic activation). Panels use id `${id}-panel-${tab}` and aria-labelledby `${id}-tab-${tab}`. */
export function Tabs<T extends string>({ id, tabs, value, onChange, label, sound }: {
  id: string; tabs: { id: T; label: string; count?: number; tone?: "warn" }[]; value: T; onChange: (v: T) => void; label: string; sound?: boolean;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={e => roving(e, tabs.map(t => t.id), value, onChange)}>
      {tabs.map(t => (
        <button key={t.id} type="button" role="tab" id={`${id}-tab-${t.id}`} data-value={t.id} data-sound={sound ? "click" : undefined} aria-selected={value === t.id} aria-controls={`${id}-panel-${t.id}`}
          tabIndex={value === t.id ? 0 : -1} onClick={() => onChange(t.id)}>
          {t.label}{t.count !== undefined && t.count > 0 && <span className={`count${t.tone ? ` ${t.tone}` : ""}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
export const TabPanel = ({ id, tab, children }: { id: string; tab: string; children: ReactNode }) => (
  <div role="tabpanel" id={`${id}-panel-${tab}`} aria-labelledby={`${id}-tab-${tab}`} tabIndex={0} style={{ outline: "none" }}>{children}</div>
);

/** Pill-shaped radio group (Equal / % / Shares / Exact, UPI / Cash) with arrow-key navigation. */
export function Segmented<T extends string>({ options, value, onChange, label, wide, sound }: {
  options: { value: T; label: ReactNode; aria?: string }[]; value: T; onChange: (v: T) => void; label: string; wide?: boolean; sound?: boolean;
}) {
  return (
    <div className={`segmented${wide ? " wide" : ""}`} role="radiogroup" aria-label={label} onKeyDown={e => roving(e, options.map(o => o.value), value, onChange)}>
      {options.map(o => (
        <button type="button" key={o.value} role="radio" data-value={o.value} data-sound={sound ? "click" : undefined} aria-checked={value === o.value} aria-label={o.aria}
          tabIndex={value === o.value ? 0 : -1} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

const reducedMotion = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; } };

/** Counts up to `target` once over ~700ms (ease-out). Jumps straight there when the user prefers reduced motion. */
export function useCountUp(target: number, ms = 700) {
  const [v, setV] = useState(() => (reducedMotion() ? target : 0));
  const from = useRef(0);
  useEffect(() => {
    if (reducedMotion()) { setV(target); return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const val = Math.round(a + (target - a) * (1 - Math.pow(1 - t, 3)));
      setV(val);
      if (t < 1) raf = requestAnimationFrame(step); else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

/** Calls the latest `reload` after every added or edited expense, from the Add expense page or the phone sheet. */
export function useOnExpenseSaved(reload: () => unknown) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => onExpenseSaved(() => { latest.current(); }), []);
}

/** True once `busy` has lasted `ms`; the free Render server can take up to a minute to wake up. */
export function useSlow(busy: boolean, ms = 3000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [busy, ms]);
  return busy && slow;
}

/** Shown under a busy button once a request has taken more than ~3 seconds. */
export const WakeNote = ({ show }: { show: boolean }) =>
  show ? <p className="wake-note" role="status">Waking up the server, this can take up to a minute…</p> : null;

/** True on phone-width screens (matches the CSS breakpoint). */
export function usePhone() {
  const q = "(max-width: 760px)";
  const [phone, setPhone] = useState(() => { try { return matchMedia(q).matches; } catch { return false; } });
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible dialog: Esc or a backdrop click closes it, Tab is trapped inside, focus returns to
 * whatever opened it, and the page behind can't scroll. Renders as a bottom sheet on phones (CSS).
 */
export function Modal({ open, title, onClose, children, footer, wide }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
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
    const onKey = (e: globalThis.KeyboardEvent) => {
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
      <div ref={ref} className={`modal${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="grabber" aria-hidden="true" />
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
