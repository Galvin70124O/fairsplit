/** Shared building blocks for the FairSplit UI. */
import { ReactNode } from "react";
import { BookOpen, Bus, Clapperboard, House, Lightbulb, LucideIcon, UtensilsCrossed, Wallet } from "lucide-react";

export type User = { id: string; name: string; email: string };

export const money = (paise = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

export const firstName = (name = "") => name.split(" ")[0] || name;

/** Each category keeps one icon and one colour slot everywhere in the app. */
const CATEGORY: Record<string, { icon: LucideIcon; slot: number }> = {
  Entertainment: { icon: Clapperboard, slot: 1 },
  Food: { icon: UtensilsCrossed, slot: 2 },
  Projects: { icon: BookOpen, slot: 3 },
  Rent: { icon: House, slot: 4 },
  Transport: { icon: Bus, slot: 5 },
  Utilities: { icon: Lightbulb, slot: 6 },
};
export const catColor = (name?: string) => `var(--series-${CATEGORY[name ?? ""]?.slot ?? 7})`;
export function CatIcon({ name, size = 16 }: { name?: string; size?: number }) {
  const Icon = CATEGORY[name ?? ""]?.icon ?? Wallet;
  return <Icon size={size} strokeWidth={2} />;
}

const AVATAR_COLORS = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#64748b"];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span className="avatar" title={name}
      style={{ width: size, height: size, fontSize: size * 0.38, ["--a" as any]: AVATAR_COLORS[hash(name) % AVATAR_COLORS.length] }}>
      {initials}
    </span>
  );
}

export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  return (
    <span className="avatar-stack">
      {names.slice(0, max).map(n => <Avatar key={n} name={n} size={26} />)}
      {names.length > max && <span className="avatar more">+{names.length - max}</span>}
    </span>
  );
}

export function CatBubble({ name }: { name?: string }) {
  return <span className="cat-bubble" style={{ ["--c" as any]: catColor(name) }}><CatIcon name={name} size={18} /></span>;
}

export const ErrorText = ({ text }: { text: string }) => (text ? <p className="error">{text}</p> : null);

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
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
