import { useEffect, useState } from "react";
import { Lightbulb, RefreshCw, Sparkles } from "lucide-react";
import { api } from "./api";
import { Skeleton, Spinner } from "./ui";
import { useToast } from "./toast";

type Insights = { tips: string[]; source: "ai" | "rules"; label: string; generatedAt: string; refreshesLeft: number };

/** Overview card: 3 tips from your own numbers (cached 6 h on the server), with Refresh (5 a day). */
export default function InsightsCard() {
  const [data, setData] = useState<Insights>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { api("/insights").then(setData).catch(() => setFailed(true)); }, []);

  async function refresh() {
    setBusy(true);
    try { setData(await api("/insights/refresh", { method: "POST" })); }
    catch (e: any) { toast(e.message, "error"); }
    finally { setBusy(false); }
  }

  return (
    <section className="section" aria-labelledby="insights-h">
      <div className="section-head">
        <h2 id="insights-h">Insights</h2>
        {data && (
          <button className="link small" onClick={refresh} disabled={busy || data.refreshesLeft === 0} aria-busy={busy}
            title={data.refreshesLeft ? `${data.refreshesLeft} refresh${data.refreshesLeft === 1 ? "" : "es"} left today` : "No refreshes left today"}>
            {busy ? <Spinner /> : <RefreshCw size={13} style={{ verticalAlign: -2 }} />} Refresh
          </button>
        )}
      </div>
      <div className="panel insights">
        {failed ? <p className="muted small panel-pad">Tips aren't available right now. Try again later.</p> : !data ? (
          <div className="panel-pad stack-12"><Skeleton h={14} /><Skeleton h={14} w="85%" /><Skeleton h={14} w="70%" /></div>
        ) : (
          <>
            <ul className="insight-list">
              {data.tips.map((t, i) => <li key={i}><Lightbulb size={16} aria-hidden="true" /><span>{t}</span></li>)}
            </ul>
            <p className="insight-source">
              {data.source === "ai" ? <Sparkles size={13} aria-hidden="true" /> : null}
              {data.label}
              {data.refreshesLeft === 0 ? " · no refreshes left today" : ""}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
