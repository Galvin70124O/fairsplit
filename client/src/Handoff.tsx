import { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Avatar, Stamp, money } from "./ui";

type Side = { name: string; label: string; color?: string };

/** Settle-up card: two avatars joined by an arrow, "Rahul → Priya", the amount in large type, then actions. */
export default function HandoffCard({ from, to, amountCents, tone, status, meta, mine, children }: {
  from: Side; to: Side; amountCents: number; tone?: "pos" | "neg"; status?: "PENDING" | "CONFIRMED" | "REJECTED";
  meta?: ReactNode; mine?: boolean; children?: ReactNode;
}) {
  return (
    <article className={`panel handoff${mine ? " mine" : ""}`} aria-label={`${from.label} to ${to.label}, ${money(amountCents)}${status ? `, ${status.toLowerCase()}` : ""}`}>
      <div>
        <div className="handoff-people" aria-hidden="true">
          <Avatar name={from.name} size={40} color={from.color} />
          <span className="arrow"><ArrowRight size={16} /></span>
          <Avatar name={to.name} size={40} color={to.color} />
        </div>
        <div className="handoff-names" style={{ marginTop: 8 }}>
          <span><b>{from.label}</b></span>
          <span><b>{to.label}</b></span>
        </div>
      </div>
      <div className="handoff-amount">
        <strong className={tone ?? ""}>{money(amountCents)}</strong>
        {status && <Stamp status={status} />}
      </div>
      {meta && <div className="meta">{meta}</div>}
      {children && <div className="actions">{children}</div>}
    </article>
  );
}
