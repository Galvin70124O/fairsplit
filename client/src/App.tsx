import { useEffect, useRef, useState } from "react";
import { Bell, House, LogOut, Moon, PiggyBank, Plus, ReceiptText, ShieldCheck, Sun, UserRound, Users } from "lucide-react";
import { api, isDemoSession, mightBeSignedIn, newPageView, setDemoToken, signOut } from "./api";
import { Avatar, LogoMark, User, useDismiss, usePhone } from "./ui";
import AddExpense from "./AddExpense";
import Auth from "./pages/Auth";
import Landing from "./pages/Landing";
import { Features, HowItWorks } from "./pages/Marketing";
import Dashboard from "./pages/Dashboard";
import Groups from "./pages/Groups";
import GroupDetail from "./pages/GroupDetail";
import Expenses from "./pages/Expenses";
import Budgets from "./pages/Budgets";
import Notifications from "./pages/Notifications";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";
import JoinGroup from "./pages/Join";
import InstallHint from "./InstallHint";
import { useToast } from "./toast";
import { parseLink, pendingLink, rememberLink, takeLink } from "./links";

// Desktop top nav.
const NAV = [
  { id: "dashboard", label: "Overview" },
  { id: "groups", label: "Groups" },
  { id: "expenses", label: "Expenses" },
  { id: "budgets", label: "Budgets" },
];
// Phone tab bar; the raised "+" sits in the middle.
const TABS = [
  { id: "dashboard", icon: House, label: "Home" },
  { id: "groups", icon: Users, label: "Groups" },
  { id: "add", icon: Plus, label: "Add expense" },
  { id: "expenses", icon: ReceiptText, label: "Activity" },
  { id: "profile", icon: UserRound, label: "Profile" },
];
const isSheet = (p: string) => p === "add" || p === "edit";

// Light is the default; dark is opt-in from the avatar menu.
const THEME_KEY = "fairsplit_theme_v3";
const readTheme = () => { try { return localStorage.getItem(THEME_KEY) === "dark"; } catch { return false; } };

/** Public pages live at real paths so they can be linked to. Features and How it works stay visible when signed in. */
export type PublicPath = "/" | "/signin" | "/register" | "/features" | "/how-it-works";
const PATHS: PublicPath[] = ["/", "/signin", "/register", "/features", "/how-it-works"];
const isMarketing = (p: PublicPath) => p === "/features" || p === "/how-it-works";
// An invite (/join/<code>) or group (/groups/<id>) link is remembered for this tab and opened once signed in.
// Signed out, it leads to Create account (with a way to sign in instead); signed in, straight to the page.
const arrived = parseLink(window.location.pathname);
if (arrived) { rememberLink(arrived); window.history.replaceState(null, "", "/register"); }
const currentPath = (): PublicPath => {
  const p = window.location.pathname.replace(/\/+$/, "") || "/";
  return PATHS.includes(p as PublicPath) ? (p as PublicPath) : "/";
};
const APP_TITLE = "FairSplit · Shared expenses for rooms, trips and teams";
const TITLES: Record<PublicPath, string> = {
  "/": APP_TITLE, "/signin": "Sign in · FairSplit", "/register": "Create your account · FairSplit",
  "/features": "Features · FairSplit", "/how-it-works": "How it works · FairSplit",
};

/** "checking" until GET /api/auth/me answers; the httpOnly session cookie can't be read from the page. */
type Session = "checking" | "in" | "out";

export default function App() {
  const [session, setSession] = useState<Session>(() => (mightBeSignedIn() ? "checking" : "out"));
  const ready = session === "in";
  const [me, setMe] = useState<User>();
  const [page, setPage] = useState("dashboard");
  const [groupId, setGroupId] = useState("");
  const [editId, setEditId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [dark, setDark] = useState(readTheme);
  const [path, setPath] = useState<PublicPath>(currentPath);
  const phone = usePhone();
  // On phones Add/Edit opens as a bottom sheet over the page you were on.
  const under = useRef("dashboard");
  if (!isSheet(page)) under.current = page;

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch { /* storage unavailable */ }
  }, [dark]);

  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Each public page gets its own <title>; the signed-in app keeps the main one.
  useEffect(() => { document.title = ready && !isMarketing(path) ? APP_TITLE : TITLES[path]; }, [path, ready]);

  /** Asks the server who is signed in (cookie, or this tab's demo token). Always starts from an empty request cache. */
  const checkSession = (demoGroup?: string) => {
    newPageView();
    if (!mightBeSignedIn()) { setMe(undefined); setSession("out"); return Promise.resolve(); }
    return api("/auth/me").then((u: User) => {
      setMe(u); setSession("in");
      // A demo can't join groups, so it leaves a pending invite link for the visitor's real account.
      const link = u.isDemo ? undefined : takeLink();
      if (demoGroup) openGroup(demoGroup);
      else if (link?.kind === "join") { setJoinCode(link.code); go("join"); }
      else if (link?.kind === "group") openGroup(link.id);
      // Signed in: /signin and /register lead to the app; /features and /how-it-works stay.
      if (!isMarketing(currentPath()) && window.location.pathname !== "/") { window.history.replaceState(null, "", "/"); setPath("/"); }
    }).catch(() => {
      // An expired demo leaves this tab; the admin's own tabs keep their cookie.
      if (isDemoSession()) signOut();
      setMe(undefined); setSession("out");
    });
  };
  useEffect(() => { checkSession(); }, []);
  /** "Try a demo": sign this tab in to the new workspace and open its sample group. */
  const enterDemo = (token: string, group: string) => { setDemoToken(token); return checkSession(group); };

  const navigate = (p: PublicPath) => { window.history.pushState(null, "", p); setPath(p); window.scrollTo(0, 0); };
  // Leaving the sheet after a save remounts the page underneath, so it shows the new expense.
  const [version, setVersion] = useState(0);
  const go = (p: string) => {
    if (isSheet(page) && !isSheet(p)) setVersion(v => v + 1);
    // A new page gets fresh data; a sheet opening over the current page (phones) shares the page's requests.
    if (!(phone && isSheet(p))) newPageView();
    setPage(p);
    if (!(phone && isSheet(p))) window.scrollTo(0, 0);
  };
  const openGroup = (id: string) => { setGroupId(id); go("group"); };
  const editExpense = (id: string) => { setEditId(id); go("edit"); };
  // Reset navigation too, so the next account doesn't land on the previous user's group or see its cached data.
  const logout = async () => {
    const demo = isDemoSession();
    await signOut();
    setMe(undefined); setPage("dashboard"); setGroupId(""); setEditId(""); setSession("out");
    // A demo tab was opened by the Admin page: close it; if the browser won't, show the landing page.
    if (demo && window.opener) window.close();
    navigate("/");
  };

  // /features and /how-it-works render straight away; only their Sign in / Go to app buttons wait for the check.
  if (isMarketing(path)) {
    const Page = path === "/features" ? Features : HowItWorks;
    return <Page path={path} navigate={navigate} signedIn={session === "checking" ? undefined : ready} />;
  }
  // Neutral screen while checking, so a signed-in user never sees the landing or sign-in page flash.
  if (session === "checking") return <div className="boot" role="status" aria-label="Loading FairSplit"><LogoMark size={44} /></div>;
  if (!ready) {
    return path === "/"
      ? <Landing path={path} navigate={navigate} signedIn={false} onDemo={enterDemo} />
      : <Auth mode={path === "/register" ? "register" : "signin"} navigate={navigate} done={() => checkSession()} next={pendingLink()} />;
  }

  const sheet = phone && isSheet(page);
  const shown = sheet ? under.current : page;
  const active = shown === "group" || shown === "join" ? "groups" : shown === "edit" ? "expenses" : shown;
  const closeSheet = () => setPage(under.current);
  const content =
    shown === "dashboard" ? <Dashboard me={me} go={go} openGroup={openGroup} onEdit={editExpense} /> :
    shown === "groups" ? <Groups me={me} openGroup={openGroup} /> :
    shown === "join" ? <JoinGroup code={joinCode} go={go} openGroup={openGroup} /> :
    shown === "group" ? <GroupDetail id={groupId} me={me} go={go} onEdit={editExpense} /> :
    shown === "expenses" ? <Expenses me={me} go={go} onEdit={editExpense} /> :
    shown === "add" ? <AddExpense go={go} groupId={groupId} select={setGroupId} /> :
    shown === "edit" ? <AddExpense key={editId} go={go} groupId="" select={setGroupId} expenseId={editId} /> :
    shown === "budgets" ? <Budgets /> :
    shown === "profile" ? <Profile onSaved={u => setMe(u)} go={go} dark={dark} toggleTheme={() => setDark(!dark)} logout={logout} /> :
    shown === "admin" && me?.isAdmin ? <Admin /> :
    <Notifications />;

  return (
    <>
      {me?.isDemo && <DemoBanner expiresAt={me.demoExpiresAt} onExit={logout} />}
      <header className="header">
        <div className="header-inner">
          <button className="logo link-reset" onClick={() => go("dashboard")} aria-label="FairSplit overview"><LogoMark size={26} /><span>FairSplit</span></button>
          <nav className="main-nav" aria-label="Main">
            {NAV.map(n => (
              <button key={n.id} className={active === n.id ? "active" : ""} aria-current={active === n.id ? "page" : undefined} onClick={() => go(n.id)}>{n.label}</button>
            ))}
          </nav>
          <div className="header-actions">
            <button data-sound="click" className="btn primary sm add-btn" onClick={() => go("add")}><Plus size={16} /> Add expense</button>
            <button className={`icon-btn${shown === "notifications" ? " on" : ""}`} onClick={() => go("notifications")} aria-label="Notifications" aria-current={shown === "notifications" ? "page" : undefined}><Bell size={19} /></button>
            <UserMenu me={me} dark={dark} toggleTheme={() => setDark(!dark)} logout={logout} openProfile={() => go("profile")} openAdmin={() => go("admin")} openBudgets={() => go("budgets")} />
          </div>
        </div>
      </header>

      {phone && <InstallHint />}
      <main className="content" key={`${shown}-${version}`}>{content}</main>
      {sheet && (page === "edit"
        ? <AddExpense key={editId} go={go} groupId="" select={setGroupId} expenseId={editId} sheet onClose={closeSheet} />
        : <AddExpense go={go} groupId={groupId} select={setGroupId} sheet onClose={closeSheet} />)}

      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ id, icon: Icon, label }) => id === "add" ? (
          <button key={id} className="tab-add" data-sound="click" aria-label={label} onClick={() => go("add")}><span className="plus"><Icon size={26} strokeWidth={2.25} /></span></button>
        ) : (
          <button key={id} data-sound="click" className={active === id ? "active" : ""} aria-current={active === id ? "page" : undefined} onClick={() => go(id)}>
            <Icon size={22} strokeWidth={active === id ? 2.25 : 1.75} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

function UserMenu({ me, dark, toggleTheme, logout, openProfile, openAdmin, openBudgets }: { me?: User; dark: boolean; toggleTheme: () => void; logout: () => void; openProfile: () => void; openAdmin: () => void; openBudgets: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return (
    <div className="menu" ref={ref}>
      <button className="avatar-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar name={me?.name ?? "?"} size={34} color="var(--brand)" />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {me && <div className="menu-meta"><b>{me.name}</b><small>{me.email}</small></div>}
          <button role="menuitem" onClick={() => { openProfile(); setOpen(false); }}><UserRound size={16} /> Profile</button>
          <button role="menuitem" className="phone-only" onClick={() => { openBudgets(); setOpen(false); }}><PiggyBank size={16} /> Budgets</button>
          {me?.isAdmin && <button role="menuitem" onClick={() => { openAdmin(); setOpen(false); }}><ShieldCheck size={16} /> Admin</button>}
          <button role="menuitem" onClick={() => { toggleTheme(); setOpen(false); }}>
            {dark ? <Sun size={16} /> : <Moon size={16} />} {dark ? "Light theme" : "Dark theme"}
          </button>
          <button role="menuitem" onClick={logout}><LogOut size={16} /> {me?.isDemo ? "Exit demo" : "Sign out"}</button>
        </div>
      )}
    </div>
  );
}

/** Slim bar across the top of a demo workspace. */
function DemoBanner({ expiresAt, onExit }: { expiresAt?: string | null; onExit: () => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const hours = expiresAt ? Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 3600e3)) : 24;
  async function reset() {
    setBusy(true);
    try { const r = await api("/demo/reset", { method: "POST" }); setDemoToken(r.token); window.location.reload(); }
    catch (e: any) { toast(e.message, "error"); setBusy(false); }
  }
  return (
    <div className="demo-banner" role="status">
      <span><b>Demo workspace</b> · resets in {hours}h</span>
      <span className="demo-actions">
        <button className="link" onClick={reset} disabled={busy}>{busy ? "Resetting…" : "Reset demo"}</button>
        <button className="link" onClick={onExit}>Exit demo</button>
      </span>
    </div>
  );
}
