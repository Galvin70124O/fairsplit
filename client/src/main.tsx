import {createRoot} from "react-dom/client";import "@fontsource-variable/inter";import "@fontsource-variable/bricolage-grotesque";import "./styles.css";import App from "./App";import {ToastProvider} from "./toast";import {demoFromHash,setDemoToken} from "./api";import {initFeedback} from "./feedback";import {initInstall} from "./install";
// The Admin page opens demos as /#demo=<token>. The token moves into this tab's sessionStorage and leaves the URL
// (a fragment is never sent to the server), so the admin's own tab stays signed in.
const demo=demoFromHash(window.location.hash,window.opener,window.location.origin);if(demo)setDemoToken(demo);
if(window.location.hash.startsWith("#demo="))window.history.replaceState(null,"","/");
// Earlier versions stored the theme under these keys; it now lives in fairsplit_theme_v3. Sounds and the last
// category stay too. (The old login token is removed in api.ts.)
try{for(const key of ["fairsplit_theme","fairsplit_theme_v2"])localStorage.removeItem(key);}catch{/* storage unavailable */}
initFeedback();initInstall();
createRoot(document.getElementById("root")!).render(<ToastProvider><App/></ToastProvider>);
