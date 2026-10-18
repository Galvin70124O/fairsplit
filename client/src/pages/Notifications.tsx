import { useEffect, useState } from "react";
import { api } from "../api";
import { Empty, ErrorText, PageHead, SkeletonRows, shortDate } from "../ui";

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
      <PageHead title="Notifications" sub="Budget warnings and payment updates from your groups." />
      <ErrorText text={err} />
      <div className="panel">
        {!n ? <SkeletonRows rows={3} cols={3} /> : n.length ? (
          <table className="table">
            <thead><tr><th>Date</th><th className="hide-sm">Type</th><th>Message</th></tr></thead>
            <tbody>
              {n.map(x => (
                <tr key={x.id}>
                  <td className="col-date">{shortDate(x.createdAt)}</td>
                  <td className="hide-sm"><span className={`badge${x.type === "BUDGET_WARNING" ? " warn" : ""}`}>{KIND[x.type] ?? "Update"}</span></td>
                  <td className="wrap-cell">{x.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text="No notifications. Budget warnings and payment updates will appear here." />}
      </div>
    </>
  );
}
