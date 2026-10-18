import { useEffect, useState } from "react";
import { api } from "../api";
import { Empty, ErrorText, PageHead, shortDate } from "../ui";

export default function Notifications() {
  const [n, setN] = useState<any[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { api("/notifications").then(setN).catch(e => setErr(e.message)); }, []);
  return (
    <>
      <PageHead title="Notifications 🔔" sub="Budget nudges and group updates." />
      <ErrorText text={err} />
      <section className="card">
        {n.length ? (
          <ul className="list">
            {n.map(x => (
              <li key={x.id} className="item">
                <span className="cat-bubble" style={{ ["--c" as any]: "var(--sun)" }}>{x.type === "BUDGET_WARNING" ? "⚠️" : "🔔"}</span>
                <div className="item-main"><b>{x.message}</b><small>{shortDate(x.createdAt)}</small></div>
              </li>
            ))}
          </ul>
        ) : <Empty emoji="😌" title="You're all caught up" text="Budget reminders show up here." />}
      </section>
      <section className="card soft">
        <h2>📸 Receipt scanning</h2>
        <p className="muted">Coming soon. Snap a bill and FairSplit fills in the expense for you.</p>
      </section>
    </>
  );
}
