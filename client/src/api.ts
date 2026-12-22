// Same-origin "/api" everywhere: in dev Vite proxies it to the API server (vite.config.ts), so the session cookie
// behaves exactly as in production. VITE_API_URL can still point elsewhere (CORS then allows CLIENT_URL with credentials).
const API=import.meta.env.VITE_API_URL||"/api";
const DEMO_KEY="fairsplit_demo_token";  // a demo workspace, this tab only (sessionStorage)
const safe=<T,>(f:()=>T,fallback:T)=>{try{return f();}catch{return fallback;}};

// The normal sign-in is an httpOnly cookie set by the server, so page scripts never see it. Older versions kept the
// token in localStorage; remove any leftover once on startup. (Theme, sounds and last category stay in localStorage.)
safe(()=>localStorage.removeItem("fairsplit_token"),undefined);

/**
 * The token in a "#demo=<token>" link, accepted only in a tab this site opened (the Admin page does). Anyone can
 * make a demo, so a link sent to somebody else must not sign them in to it.
 */
export function demoFromHash(hash:string,opener:{location:{origin:string}}|null,origin:string){
  const m=hash.match(/^#demo=([^&]+)$/);
  return m&&safe(()=>opener?.location.origin===origin,false)?decodeURIComponent(m[1]):null;
}
const demoToken=()=>safe(()=>sessionStorage.getItem(DEMO_KEY),null);
/**
 * Whether GET /api/auth/me is worth asking: this tab has a demo token, or the server's readable "fs_signed_in" hint
 * cookie is present (it holds no secret; the session itself is httpOnly). Without either, the visitor is signed out
 * and the page skips the check, so there's no 401 in the console and no wait before the landing page.
 */
export const mightBeSignedIn=()=>!!demoToken()||safe(()=>document.cookie.split("; ").includes("fs_signed_in=1"),false);
/** True when this tab is signed in to a demo workspace (it sends its own Bearer token instead of using the cookie). */
export const isDemoSession=()=>!!demoToken();
/** Enters (or after a reset, re-enters) a demo workspace in this tab. */
export const setDemoToken=(t:string)=>{safe(()=>sessionStorage.setItem(DEMO_KEY,t),undefined);cache.clear();};

async function request(path:string,options:RequestInit={}){
  const t=demoToken();
  // X-Requested-With is the server's CSRF check for cookie requests; the Bearer token is for demo tabs only.
  const r=await fetch(API+path,{...options,credentials:"include",headers:{"Content-Type":"application/json","X-Requested-With":"fairsplit",...(t?{Authorization:`Bearer ${t}`}:{}),...options.headers}});
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||"Request failed");
  return r.status===204?null:r.json();
}

/**
 * An image from the API (a receipt photo) as a data: URL, signed in like api(). Not an <img src>, because a demo tab
 * signs in with a Bearer header an <img> can't send; and data: (not blob:) because that's what the CSP allows.
 */
export async function apiImage(path:string){
  const t=demoToken();
  const r=await fetch(API+path,{credentials:"include",headers:{"X-Requested-With":"fairsplit",...(t?{Authorization:`Bearer ${t}`}:{})}});
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||"Couldn't load the photo");
  return blobToDataUrl(await r.blob());
}
export const blobToDataUrl=(b:Blob)=>new Promise<string>((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result as string);f.onerror=()=>reject(new Error("Couldn't read the photo"));f.readAsDataURL(b);});

// GETs are shared for one page view: the page and anything on top of it (e.g. the Add expense sheet on phones)
// asking for the same path get one request. The cache is cleared on navigation (newPageView), after every write,
// and on every sign-in, sign-out and demo change, so data is never older than the page or from another account.
const cache=new Map<string,Promise<any>>();
export const newPageView=()=>cache.clear();
// Counts finished writes. A GET that was still waiting when a write finished may have been answered before that
// write was saved (e.g. the page loading while the server wakes up), so it is asked again, at most twice.
let writes=0;
async function freshGet(path:string,options:RequestInit){
  for(let i=0;;i++){const seen=writes;const r=await request(path,options);if(seen===writes||i===2)return r;}
}
export function api(path:string,options:RequestInit={}){
  const method=(options.method??"GET").toUpperCase();
  if(method!=="GET")return request(path,options).finally(()=>{writes++;cache.clear();});
  const key=`${demoToken()??"session"} ${path}`;
  let p=cache.get(key);
  if(!p){p=freshGet(path,options);cache.set(key,p);p.catch(()=>cache.delete(key));}
  return p;
}

// Pages that show totals (Overview, groups, Expenses, Budgets) reload them whenever an expense is added or edited,
// whether from the Add expense page or the phone sheet (see useOnExpenseSaved in ui.tsx).
const saved=new Set<()=>void>();
/** Runs `fn` after every saved expense until the returned function is called. */
export const onExpenseSaved=(fn:()=>void)=>{saved.add(fn);return ()=>{saved.delete(fn);};};
/** Tells every open page that an expense was added or edited, after the server has saved it. */
export const expenseSaved=()=>{cache.clear();saved.forEach(fn=>fn());};

let starting:Promise<{token:string;groupId:string}>|undefined;
/** "Try a demo". While one request is running, more clicks share it, so a double click can't make two demos. */
export const startDemo=()=>starting??=request("/demo",{method:"POST"}).finally(()=>{starting=undefined;});

/** Signs out of whichever session this tab uses; leaving a demo never signs the admin out of other tabs. */
export async function signOut(){
  cache.clear();
  if(isDemoSession()){safe(()=>sessionStorage.removeItem(DEMO_KEY),undefined);return;}
  await request("/auth/logout",{method:"POST"}).catch(()=>{}); // the cookie is cleared by the server
  cache.clear();
}
