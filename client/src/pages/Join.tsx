import { useEffect, useState } from "react";
import { Link2Off } from "lucide-react";
import { api } from "../api";
import { Empty, LogoMark, Skeleton, Spinner } from "../ui";
import { useToast } from "../toast";

type Invite = { id: string; name: string; ownerName: string; memberCount: number; member: boolean };

/** /join/<code>: who invited you and to what, then one button. Opened from an invite link (see links.ts). */
export default function JoinGroup({ code, go, openGroup }: { code: string; go: (p: string) => void; openGroup: (id: string) => void }) {
  const [invite, setInvite] = useState<Invite>();
  const [err, setErr] = useState("");
  const [joining, setJoining] = useState(false);
  const toast = useToast();

  useEffect(() => { api(`/groups/invite/${encodeURIComponent(code)}`).then(setInvite).catch(e => setErr(e.message)); }, [code]);

  async function join() {
    setJoining(true);
    try {
      const g = await api("/groups/join", { method: "POST", body: JSON.stringify({ inviteCode: code }) });
      toast(`You joined ${g.name}`);
      openGroup(g.id);
    } catch (e: any) { toast(e.message, "error"); setJoining(false); }
  }

  if (err) {
    const text = err === "Invite code not found"
      ? "This invite link doesn't work any more. The group owner may have made a new one, so ask them to share it again."
      : err;
    return (
      <div className="panel join-card">
        <Empty icon={Link2Off} title="Can't open this invite" text={text} action={<button data-sound="click" className="btn sm" onClick={() => go("groups")}>Go to your groups</button>} />
      </div>
    );
  }

  return (
    <section className="panel join-card" aria-busy={!invite} aria-label="Group invite">
      <span className="join-mark" aria-hidden="true"><LogoMark size={40} /></span>
      {!invite ? (
        <div className="stack-8" style={{ alignItems: "center" }}><Skeleton w={200} h={26} /><Skeleton w={160} h={14} /></div>
      ) : (
        <>
          <p className="join-kicker">{invite.member ? "You're already in" : `${invite.ownerName} invited you to`}</p>
          <h1>{invite.name}</h1>
          <p className="muted">{invite.memberCount} member{invite.memberCount === 1 ? "" : "s"} · split bills, see who owes what, settle up by UPI.</p>
          <div className="join-actions">
            {invite.member
              ? <button data-sound="click" className="btn primary" onClick={() => openGroup(invite.id)}>Open group</button>
              : <>
                  <button data-sound="click" className="btn primary" onClick={join} disabled={joining} aria-busy={joining}>{joining && <Spinner />}{joining ? "Joining…" : "Join group"}</button>
                  <button data-sound="click" className="btn ghost" onClick={() => go("dashboard")}>Not now</button>
                </>}
          </div>
        </>
      )}
    </section>
  );
}
