import { useEffect, useState } from "react";
import { Bell, Home, LogOut, Moon, PiggyBank, Plus, ReceiptIndianRupee, Sun, Users } from "lucide-react";
import { api, getToken } from "./api";
import { Avatar, User } from "./ui";
import AddExpense from "./AddExpense";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Groups from "./pages/Groups";
import GroupDetail from "./pages/GroupDetail";
import Expenses from "./pages/Expenses";
import Budgets from "./pages/Budgets";
import Notifications from "./pages/Notifications";

const NAV = [
  { id: "dashboard", icon: Home, label: "Home" },
  { id: "groups", icon: Users, label: "Groups" },
  { id: "expenses", icon: ReceiptIndianRupee, label: "Expenses" },
  { id: "budgets", icon: PiggyBank, label: "Budgets" },
  { id: "notifications", icon: Bell, label: "Alerts" },
];

const readTheme = () => { try { return localStorage.getItem("fairsplit_theme") === "dark"; } catch { return false; } };

export default function App() {
  const [ready, setReady] = useState(!!getToken());
  const [me, setMe] = useState<User>();
  const [page, setPage] = useState("dashboard");
  const [groupId, setGroupId] = useState("");
  const [dark, setDark] = useState(readTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem("fairsplit_theme", dark ? "dark" : "light"); } catch { /* storage unavailable */ }
  }, [dark]);

  useEffect(() => {
    if (!ready) return;
    api("/auth/me").then(setMe).catch(() => { localStorage.removeItem("fairsplit_token"); setReady(false); });
  }, [ready]);

  const go = (p: string) => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const openGroup = (id: string) => { setGroupId(id); go("group"); };
  // Reset navigation too, so the next account doesn't land on the previous user's group.
  const logout = () => { localStorage.removeItem("fairsplit_token"); setMe(undefined); setPage("dashboard"); setGroupId(""); setReady(false); };

  if (!ready) return <Auth done={() => setReady(true)} />;

  const active = page === "group" ? "groups" : page;
  const content =
    page === "dashboard" ? <Dashboard me={me} go={go} openGroup={openGroup} /> :
    page === "groups" ? <Groups openGroup={openGroup} /> :
    page === "group" ? <GroupDetail id={groupId} me={me} go={go} /> :
    page === "expenses" ? <Expenses me={me} go={go} /> :
    page === "add" ? <AddExpense go={go} groupId={groupId} select={setGroupId} /> :
    page === "budgets" ? <Budgets /> :
    <Notifications />;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">Fair<span>Split</span></div>
        <small className="tagline">split bills, not friendships</small>
        <button className="btn primary add-side" onClick={() => go("add")}><Plus size={18} /> Add expense</button>
        <nav>
          {NAV.map(({ id, icon: Icon, label }) => (
            <button key={id} className={active === id ? "nav active" : "nav"} onClick={() => go(id)}>
              <Icon size={19} />{label}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {me && <div className="me"><Avatar name={me.name} /><span><b>{me.name}</b><small>{me.email}</small></span></div>}
          <div className="side-actions">
            <button className="icon-btn" onClick={() => setDark(!dark)} aria-label="Toggle dark mode">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button className="icon-btn" onClick={logout} aria-label="Sign out"><LogOut size={18} /></button>
          </div>
        </div>
      </aside>

      <header className="topbar">
        <div className="brand">Fair<span>Split</span></div>
        <div className="side-actions">
          <button className={page === "notifications" ? "icon-btn on" : "icon-btn"} onClick={() => go("notifications")} aria-label="Notifications"><Bell size={18} /></button>
          <button className="icon-btn" onClick={() => setDark(!dark)} aria-label="Toggle dark mode">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className="icon-btn" onClick={logout} aria-label="Sign out"><LogOut size={18} /></button>
        </div>
      </header>

      <main className="content" key={page}>{content}</main>

      <nav className="bottom-nav" aria-label="Main">
        {NAV.slice(0, 2).map(({ id, icon: Icon, label }) => (
          <button key={id} className={active === id ? "active" : ""} onClick={() => go(id)}><Icon size={21} /><span>{label}</span></button>
        ))}
        <button className="fab" onClick={() => go("add")} aria-label="Add expense"><Plus size={26} /></button>
        {NAV.slice(2, 4).map(({ id, icon: Icon, label }) => (
          <button key={id} className={active === id ? "active" : ""} onClick={() => go(id)}><Icon size={21} /><span>{label}</span></button>
        ))}
      </nav>
    </div>
  );
}
