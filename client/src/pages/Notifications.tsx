import { useEffect, useState } from "react";
import { Bell, BellOff, ScanLine, TriangleAlert } from "lucide-react";
import { api } from "../api";
import { Empty, ErrorText, PageHead, shortDate } from "../ui";

export default function Notifications() {
  const [n, setN] = useState<any[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { api("/notifications").then(setN).catch(e => setErr(e.message)); }, []);
  return (
    <>
      <PageHead title="Notifications" sub="Budget warnings and group updates." />
      <ErrorText text={err} />
      <section className="card">
        {n.length ? (
          <ul className="list">
            {n.map(x => (
              <li key={x.id} className="item">
                <span className="cat-bubble" style={{ ["--c" as any]: "var(--warn)" }}>{x.type === "BUDGET_WARNING" ? <TriangleAlert size={18} /> : <Bell size={18} />}</span>
                <div className="item-main"><b>{x.message}</b><small>{shortDate(x.createdAt)}</small></div>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<BellOff size={20} />} title="You're all caught up" text="Budget warnings show up here." />}
      </section>
      <section className="card soft">
        <h2><ScanLine size={16} /> Receipt scanning</h2>
        <p className="muted">Coming soon: photograph a bill and FairSplit fills in the expense.</p>
      </section>
    </>
  );
}
