import { useEffect, useRef, useState } from "react";
import { Bell, Home, LogOut, Moon, PiggyBank, Plus, ReceiptIndianRupee, Sun, UserRound, Users } from "lucide-react";
import { api, getToken } from "./api";
import { Avatar, LogoMark, User, useDismiss } from "./ui";
import AddExpense from "./AddExpense";
import Auth from "./pages/Auth";
import Landing from "./pages/Landing";
import Dashboard from "./pages/Dashboard";
import Groups from "./pages/Groups";
import GroupDetail from "./pages/GroupDetail";
import Expenses from "./pages/Expenses";
import Budgets from "./pages/Budgets";
import Notifications from "./pages/Notifications";
import Profile from "./pages/Profile";

const NAV = [
  { id: "dashboard", icon: Home, label: "Overview" },
  { id: "groups", icon: Users, label: "Groups" },
  { id: "expenses", icon: ReceiptIndianRupee, label: "Expenses" },
  { id: "budgets", icon: PiggyBank, label: "Budgets" },
];

// Light is the default; dark is opt-in from the avatar menu.
const THEME_KEY = "fairsplit_theme_v3";
const readTheme = () => { try { return localStorage.getItem(THEME_KEY) === "dark"; } catch { return false; } };

/** Signed-out pages live at real paths so the landing page can be linked to. */
export type PublicPath = "/" | "/signin" | "/register";
const currentPath = (): PublicPath => {
  const p = window.location.pathname;
  return p === "/signin" || p === "/register" ? p : "/";
};

export default function App() {
  const [ready, setReady] = useState(!!getToken());
  const [me, setMe] = useState<User>();
  const [page, setPage] = useState("dashboard");
  const [groupId, setGroupId] = useState("");
  const [editId, setEditId] = useState("");
  const [dark, setDark] = useState(readTheme);
  const [path, setPath] = useState<PublicPath>(currentPath);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch { /* storage unavailable */ }
  }, [dark]);

  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (window.location.pathname !== "/") window.history.replaceState(null, "", "/");
    api("/auth/me").then(setMe).catch(() => { localStorage.removeItem("fairsplit_token"); setReady(false); });
  }, [ready]);

  const navigate = (p: PublicPath) => { window.history.pushState(null, "", p); setPath(p); window.scrollTo(0, 0); };
  const go = (p: string) => { setPage(p); window.scrollTo(0, 0); };
  const openGroup = (id: string) => { setGroupId(id); go("group"); };
  const editExpense = (id: string) => { setEditId(id); go("edit"); };
  // Reset navigation too, so the next account doesn't land on the previous user's group.
  const logout = () => { localStorage.removeItem("fairsplit_token"); setMe(undefined); setPage("dashboard"); setGroupId(""); setReady(false); navigate("/"); };

  if (!ready) {
    return path === "/"
      ? <Landing navigate={navigate} />
      : <Auth mode={path === "/register" ? "register" : "signin"} navigate={navigate} done={() => setReady(true)} />;
  }

  const active = page === "group" ? "groups" : page === "edit" ? "expenses" : page;
  const content =
    page === "dashboard" ? <Dashboard me={me} go={go} openGroup={openGroup} onEdit={editExpense} /> :
    page === "groups" ? <Groups me={me} openGroup={openGroup} /> :
    page === "group" ? <GroupDetail id={groupId} me={me} go={go} onEdit={editExpense} /> :
    page === "expenses" ? <Expenses me={me} go={go} onEdit={editExpense} /> :
    page === "add" ? <AddExpense go={go} groupId={groupId} select={setGroupId} /> :
    page === "edit" ? <AddExpense key={editId} go={go} groupId="" select={setGroupId} expenseId={editId} /> :
    page === "budgets" ? <Budgets /> :
    page === "profile" ? <Profile onSaved={u => setMe(u)} /> :
    <Notifications />;

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <button className="logo link-reset" onClick={() => go("dashboard")} aria-label="FairSplit overview"><LogoMark /><span>FairSplit</span></button>
          <nav className="main-nav" aria-label="Main">
            {NAV.map(n => (
              <button key={n.id} className={active === n.id ? "active" : ""} aria-current={active === n.id ? "page" : undefined} onClick={() => go(n.id)}>{n.label}</button>
            ))}
          </nav>
          <div className="header-actions">
            <button className="btn primary sm" onClick={() => go("add")}><Plus size={16} /> Add expense</button>
            <button className={`icon-btn${page === "notifications" ? " on" : ""}`} onClick={() => go("notifications")} aria-label="Notifications"><Bell size={18} /></button>
            <UserMenu me={me} dark={dark} toggleTheme={() => setDark(!dark)} logout={logout} openProfile={() => go("profile")} />
          </div>
        </div>
      </header>

      <main className="content">{content}</main>

      <nav className="tabbar" aria-label="Main">
        {NAV.map(({ id, icon: Icon, label }) => (
          <button key={id} className={active === id ? "active" : ""} aria-current={active === id ? "page" : undefined} onClick={() => go(id)}>
            <Icon size={20} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

function UserMenu({ me, dark, toggleTheme, logout, openProfile }: { me?: User; dark: boolean; toggleTheme: () => void; logout: () => void; openProfile: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return (
    <div className="menu" ref={ref}>
      <button className="avatar-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar name={me?.name ?? "?"} size={32} />
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {me && <div className="menu-meta"><b>{me.name}</b><small>{me.email}</small></div>}
          <button role="menuitem" onClick={() => { openProfile(); setOpen(false); }}><UserRound size={16} /> Profile</button>
          <button role="menuitem" onClick={() => { toggleTheme(); setOpen(false); }}>
            {dark ? <Sun size={16} /> : <Moon size={16} />} {dark ? "Light theme" : "Dark theme"}
          </button>
          <button role="menuitem" onClick={logout}><LogOut size={16} /> Sign out</button>
        </div>
      )}
    </div>
  );
}
