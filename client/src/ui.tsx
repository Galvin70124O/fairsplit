/** Shared building blocks for the playful FairSplit UI. */
import { ReactNode } from "react";

export type User = { id: string; name: string; email: string };

export const money = (paise = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

export const firstName = (name = "") => name.split(" ")[0] || name;

/** Each category keeps one emoji and one colour slot everywhere in the app. */
const CATEGORY: Record<string, { emoji: string; slot: number }> = {
  Entertainment: { emoji: "🎬", slot: 1 },
  Food: { emoji: "🍕", slot: 2 },
  Projects: { emoji: "📚", slot: 3 },
  Rent: { emoji: "🏠", slot: 4 },
  Transport: { emoji: "🛺", slot: 5 },
  Utilities: { emoji: "💡", slot: 6 },
};
export const catEmoji = (name?: string) => CATEGORY[name ?? ""]?.emoji ?? "💸";
export const catColor = (name?: string) => `var(--series-${CATEGORY[name ?? ""]?.slot ?? 7})`;

const AVATAR_COLORS = ["#ff8a65", "#7c5cff", "#26c6a6", "#ffb300", "#ef5da8", "#42a5f5", "#9ccc65"];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const initials = name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span className="avatar" title={name}
      style={{ width: size, height: size, fontSize: size * 0.4, background: AVATAR_COLORS[hash(name) % AVATAR_COLORS.length] }}>
      {initials}
    </span>
  );
}

export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  return (
    <span className="avatar-stack">
      {names.slice(0, max).map(n => <Avatar key={n} name={n} size={28} />)}
      {names.length > max && <span className="avatar more">+{names.length - max}</span>}
    </span>
  );
}

export function CatBubble({ name }: { name?: string }) {
  return <span className="cat-bubble" style={{ ["--c" as any]: catColor(name) }}>{catEmoji(name)}</span>;
}

export const ErrorText = ({ text }: { text: string }) => (text ? <p className="error">⚠️ {text}</p> : null);

export function Empty({ emoji, title, text, action }: { emoji: string; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-emoji">{emoji}</span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export const Loading = ({ text }: { text: string }) => (
  <div className="loading"><span className="spinner" />{text}</div>
);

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

export const shortDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
