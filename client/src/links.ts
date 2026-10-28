/**
 * Links people send each other: /join/<inviteCode> (an invite) and /groups/<id> (a group, e.g. in a reminder).
 * Signed out, the link is remembered in this tab's sessionStorage while they register or sign in, then opened.
 */
export type DeepLink = { kind: "join"; code: string } | { kind: "group"; id: string };

export function parseLink(path: string): DeepLink | undefined {
  const join = path.match(/^\/join\/([A-Za-z0-9-]{4,40})\/?$/); // e.g. K7QX-M2PA9R; older groups have cuid codes
  if (join) return { kind: "join", code: join[1] };
  const group = path.match(/^\/groups\/([A-Za-z0-9_-]{8,40})\/?$/);
  if (group) return { kind: "group", id: group[1] };
  return undefined;
}
export const linkPath = (l: DeepLink) => (l.kind === "join" ? `/join/${l.code}` : `/groups/${l.id}`);

const NEXT_KEY = "fairsplit_next";
const NEXT_FOR = 60 * 60 * 1000; // an abandoned sign-in shouldn't open an old invite much later
const store = () => { try { return sessionStorage; } catch { return undefined; } };

export function rememberLink(l: DeepLink) {
  try { store()?.setItem(NEXT_KEY, JSON.stringify({ path: linkPath(l), at: Date.now() })); } catch { /* storage unavailable */ }
}
/** The remembered link, if any (still fresh), without forgetting it. */
export function pendingLink(): DeepLink | undefined {
  try {
    const v = JSON.parse(store()?.getItem(NEXT_KEY) ?? "null");
    return v && Date.now() - v.at < NEXT_FOR ? parseLink(v.path) : undefined;
  } catch { return undefined; }
}
/** The remembered link, forgotten once read. */
export function takeLink(): DeepLink | undefined {
  const l = pendingLink();
  try { store()?.removeItem(NEXT_KEY); } catch { /* storage unavailable */ }
  return l;
}

export const appUrl = (path: string, origin = window.location.origin) => origin + path;
export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

export const inviteMessage = (groupName: string, link: string) => `Join our FairSplit group '${groupName}': ${link}`;

/** The WhatsApp nudge to someone who owes me. The UPI part is left out when I have no (real) UPI ID. */
export function reminderMessage({ name, amount, group, upiId, link }: { name: string; amount: string; group: string; upiId?: string | null; link: string }) {
  const first = name.split(" ")[0] || name;
  const pay = upiId ? `Pay via UPI to ${upiId} or open ${link}.` : `Open ${link} to settle up.`;
  return `Hey ${first}, gentle nudge from FairSplit: you owe me ${amount} for ${group}. ${pay}`;
}
