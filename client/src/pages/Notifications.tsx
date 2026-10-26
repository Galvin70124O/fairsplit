import { useEffect, useState } from "react";
import { api } from "../api";
import { Bell, BellOff, HandCoins, PiggyBank, Repeat } from "lucide-react";
import { Empty, ErrorText, PageHead, SkeletonCards, shortDate } from "../ui";

const ICON: Record<string, typeof Bell> = { BUDGET_WARNING: PiggyBank, SETTLEMENT_REMINDER: HandCoins, PAYMENT_REMINDER: HandCoins, RECURRING_EXPENSE: Repeat };
const KIND: Record<string, string> = {
  BUDGET_WARNING: "Budget",
  SETTLEMENT_REMINDER: "Payment",
  PAYMENT_REMINDER: "Reminder",
  RECURRING_EXPENSE: "Recurring",
};

export default function Notifications() {
  const [n, setN] = useState<any[]>();
  const [err, setErr] = useState("");
  useEffect(() => { api("/notifications").then(setN).catch(e => setErr(e.message)); }, []);
  return (
    <>
      <PageHead title="Notifications" sub="Budget nudges and payment updates from your groups." />
      <ErrorText text={err} />
      <div className="panel">
        {!n ? <div className="panel-pad"><SkeletonCards count={3} /></div> : n.length ? (
          <ul className="rows note-list">
            {n.map(x => {
              const Icon = ICON[x.type] ?? Bell;
              return (
                <li key={x.id}>
                  <span className={`note-icon${x.type === "BUDGET_WARNING" ? " warn" : x.type === "SETTLEMENT_REMINDER" ? " pay" : ""}`} aria-hidden="true"><Icon size={16} /></span>
                  <span className="grow"><span>{x.message}</span><small>{KIND[x.type] ?? "Update"} · {shortDate(x.createdAt)}</small></span>
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={BellOff} title="All quiet" text="Budget nudges and payment updates from your groups will show up here." />}
      </div>
    </>
  );
}
