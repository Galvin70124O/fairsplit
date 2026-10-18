import { useEffect, useState } from "react";
import { Banknote, Bell, BellOff, ScanLine, TriangleAlert } from "lucide-react";
import { api } from "../api";
import { Empty, ErrorText, PageHead, SkeletonRows, shortDate } from "../ui";

export default function Notifications() {
  const [n, setN] = useState<any[]>();
  const [err, setErr] = useState("");
  useEffect(() => { api("/notifications").then(setN).catch(e => setErr(e.message)); }, []);
  return (
    <>
      <PageHead title="Notifications" sub="Budget warnings and group updates." />
      <ErrorText text={err} />
      <section className="card">
        {!n ? <SkeletonRows rows={3} /> : n.length ? (
          <ul className="list">
            {n.map(x => (
              <li key={x.id} className="item">
                <span className="cat-bubble" style={{ ["--c" as any]: x.type === "SETTLEMENT_REMINDER" ? "var(--accent)" : "var(--warn)" }}>
                  {x.type === "BUDGET_WARNING" ? <TriangleAlert size={18} /> : x.type === "SETTLEMENT_REMINDER" ? <Banknote size={18} /> : <Bell size={18} />}
                </span>
                <div className="item-main wrap"><b>{x.message}</b><small>{shortDate(x.createdAt)}</small></div>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<BellOff size={20} />} title="You're all caught up" text="Budget warnings and payment updates show up here." />}
      </section>
      <section className="card soft">
        <h2><ScanLine size={16} /> Receipt scanning</h2>
        <p className="muted">Coming soon: photograph a bill and FairSplit fills in the expense.</p>
      </section>
    </>
  );
}
